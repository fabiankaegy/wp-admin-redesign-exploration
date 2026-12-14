# The Dashboard as a boot page

Can the plugin replace the Dashboard (`index.php`) with a `@wordpress/boot` page, the way it replaces the Settings screens: core's widgets rewritten in React, and every other widget kept working through a compatibility mode, with no per-plugin work?

**Verdict: doable, and it can do more than the classic screen.** The dashboard turned out to be one of the easier screens to replace. Its extension point is one API (`wp_add_dashboard_widget()`, which is a meta box), each widget's output stands on its own, and nothing is saved through the screen itself. The spike is on this branch. It does everything the classic screen does (drag-and-drop, Configure, Screen Options, comment moderation with reply, plugin row actions and glance items) through core's own ajax actions and user options, so the two screens always agree. It ran against WPForms, Elementor, Yoast SEO, Wordfence and a fixture plugin that uses every extension point, with no changes to any of them.

Where it goes past core: widgets keep their state while they move, moves work from the keyboard, the grid uses up to four columns as the screen allows, Configure opens inside the card, spam and trash can be undone, and plugin widgets that can't be read in a dark scheme get a light surface automatically.

## 1. What core has

- **No boot dashboard.** WordPress 7.2's boot pages are Fonts and Connectors. There is no dashboard route, no widget registry in JavaScript, and no REST endpoint for dashboard widgets.
- **Widgets are meta boxes.** `wp_dashboard_setup()` registers core's widgets with `wp_add_dashboard_widget()`, then fires `wp_dashboard_setup`, where plugins add theirs. Each widget is an entry in `$wp_meta_boxes['dashboard'][ $context ][ $priority ]` with a PHP callback that echoes HTML. The contexts are `normal`, `side`, `column3` and `column4`, one per column.
- **Per-user layout lives in user options:** `meta-box-order_dashboard` (column and order), `metaboxhidden_dashboard` (Screen Options), `closedpostboxes_dashboard` (collapsed boxes), and `show_welcome_panel`. Core's `closed-postboxes` and `update-welcome-panel` ajax actions write them.
- **Core's widgets:** Welcome (an action, `welcome_panel`, not a meta box), Site Health Status, At a Glance, Activity, Quick Draft, WordPress Events and News, plus the PHP and browser nags, which only appear when needed. Their extension hooks are `dashboard_glance_items`, `rightnow_end`, `activity_box_end`, `dashboard_recent_posts_query_args`, `dashboard_recent_drafts_query_args`, the `dashboard_primary_*`/`dashboard_secondary_*` feed filters, and `privacy_on_link_text`.
- **Configure:** a widget registered with a control callback gets a "Configure" link to `index.php?edit=<widget>`. The classic screen then draws the control form in place of the widget and saves it with a POST to `index.php`.

## 2. How plugins extend it

From the four plugins tested, and from what the 20-plugin set on the tests site registers:

| Pattern | Examples | Works in compatibility mode |
| --- | --- | --- |
| Server-rendered widget: HTML, buttons, links | WPForms, Elementor Overview, Wordfence activity report | Yes, unchanged |
| Widget filled by its own script on DOM ready (React or jQuery) | Yoast SEO Posts Overview, Yoast/Wincher keyphrases | Yes: the script runs before the app mounts, and its nodes are moved, not copied |
| Admin notices on the dashboard (`$pagenow === 'index.php'` checks) | Elementor, Yoast first-time configuration | Yes: `$pagenow` and the screen id stay the same, and the notices are adopted into the page |
| A fixed banner positioned against core's layout | Wordfence onboarding | **No.** It covers the page header and its buttons. The same thing happens on every boot screen today, not only this one |
| `dashboard_glance_items` entries | WooCommerce, several CPT plugins | Yes: listed as the plugin prints them, inside a `#dashboard_right_now` wrapper so their dashicon `::before` icons still match |
| `comment_row_actions` links on Activity comments | Akismet history, moderation plugins | Yes: core's keys are filled in first, and any key a plugin adds is shown after core's actions |
| A control callback (Configure) | Feed widgets, the fixture | Yes: core's form prints, and the card opens it in place |

## 3. The approach

### Rendered in place

`DashboardScreen` is an `AbstractInPlaceScreen`, like Settings and Site Health. It takes over `load-index.php`, so the URL, `$pagenow`, the screen id, `admin_enqueue_scripts( 'index.php' )` and `admin_notices` are what a plugin written for the classic dashboard expects. `load-index.php` fires before `index.php` loads the dashboard API, so the screen loads `dashboard.php` and runs `wp_dashboard_setup()` itself. It also enqueues what `index.php` enqueues for widgets: thickbox, `plugin-install`, `updates` and `media-upload`.

`?classic=1`, any POST, `?edit=` (Configure without JavaScript) and `?welcome=` fall through to the classic screen.

### Who draws each box

The screen walks `$wp_meta_boxes['dashboard']` in the order `do_meta_boxes()` uses: boxes the user moved go to their saved column and position, the rest follow by priority, and boxes removed with `remove_meta_box()` are left out. For each box:

- **A core widget whose callback is still core's** (`wp_dashboard_right_now` and the others) is drawn by React. PHP sends its data, gathered through the same queries and the same filters core's callback applies. A plugin that swaps the callback on a core id gets its own output, like any other widget.
- **Every other widget** prints into a hidden holder exactly as the classic screen prints it, inside `<div id="{widget_id}" class="postbox"><div class="inside">`. The app moves that node into a card. The card grid has the id `dashboard-widgets`, so plugin CSS scoped to `#dashboard-widgets` and `#{widget_id} .inside` still matches. After a move, and whenever a card is shown or expanded again, the app sends a `resize` event, so charts drawn while the box was `display: none` lay themselves out again.
- **`rightnow_end` and `activity_box_end` output** is printed by PHP and moved in under the rewritten At a Glance.
- **Control forms**, for widgets registered with a control callback, print through core's `_wp_dashboard_control_callback()` into the holder. Configure moves the form into the card in place of the widget's content. It POSTs to `index.php` as before; core's `wp_dashboard_setup()` saves it and redirects back to the boot dashboard.
- **Each card renders once, through a portal**, into its own host element. Moving a card moves the host with `insertBefore`, so nothing remounts: typed Quick Draft text, plugin event handlers and iframes survive every move.
- **The admin email check** (core's "Is this still your email?" remind-later notice) prints as core prints it.
- **The welcome panel:** core's own (only `wp_welcome_panel` hooked) is rewritten as three next steps that fit the theme. If a plugin hooks into `welcome_panel`, its output prints and is moved in instead.

### The rewritten widgets

| Widget | Data | Actions |
| --- | --- | --- |
| At a Glance | Post, page and comment counts as figures, comments awaiting moderation, version and theme, an available core update, "Search engines discouraged" | Links only |
| Activity | Publishing soon (5), recently published (5), recent comments (5), picked as core picks them | Approve, Unapprove, Reply (Approve and Reply on pending comments), Edit, Spam, Trash and View, plus plugin row actions. Moderation goes through core's `dim-comment` and `delete-comment` actions, so core's hooks and nonces apply. Spam and Trash offer Undo. The All, Mine, Pending, Approved, Spam and Trash counts update as you go |
| Quick Draft | The user's three latest drafts | Saves over `/wp/v2/posts` as **paragraph blocks**, so the draft opens as blocks rather than one Classic block. ⌘/Ctrl+Enter saves |
| Site Health Status | The counts the last full run stored | The same ring and score formula as the Site Health screen |
| WordPress Events and News | Cached events from `WP_Community_Events`, refreshed through core's `get-community-events` action, with a location search. News from `GET admin-redesign/v1/dashboard-news`, which reads core's two feeds through `fetch_feed()` and its 12-hour cache | Change location |

### Layout and user settings

The four meta box contexts are four columns. The grid shows as many as fit: one under 680px, two under 1440px, three under 1800px, four above. When fewer fit, the extra contexts fold into the visible columns (context `j` shows in column `j % count`), so no widget is ever off screen. An empty column shows a "Drag widgets here" drop area.

- **Drag-and-drop** from the handle on each card's header. The card follows the pointer, a placeholder marks where it will land, and the page scrolls when the pointer nears the top or bottom edge. Escape cancels.
- **Keyboard moves** from each card's menu: Move up, Move down, Move to the previous column, Move to the next column. Each move is announced to screen readers.
- **Saving** writes `meta-box-order_dashboard` through core's `meta-box-order` action, so the classic screen shows the same arrangement.
- **The gear menu** ("Show on dashboard") lists Welcome and every widget as checkboxes. Toggling one, collapsing a card, or "Hide from dashboard" in a card's menu writes `metaboxhidden_dashboard`/`closedpostboxes_dashboard` through core's `closed-postboxes` action, so the classic screen's Screen Options agree. Hidden boxes still print, so turning one on needs no reload.

### Dark schemes

Night and Slate darken our own widgets fully, and the classic-markup dark layer covers core's classes inside plugin widgets. A plugin widget that sets its own dark text colour would end up dark on dark, so each compatibility card is checked when it mounts and again when the scheme changes: if text it draws itself has under 3:1 contrast against its background, that card's body turns light. Plugin admin notices get the same check. On the tests site WPForms, Elementor, Yoast's overview and their notices turn light; the Wincher widget and widgets built from core markup stay dark.

## 4. Verified

On the tests site (WordPress 7.2, block theme), with WPForms, Elementor, Yoast SEO and the fixture plugin (`tests/fixtures/classic-dashboard-fixture.php`) active:

1. Every plugin widget rendered and stayed interactive inside its card. Yoast's script-filled widget had its data, and the fixture's jQuery click handler still worked after moves and a reload.
2. Text typed into Quick Draft survived moving the card to another column.
3. Dragging Activity into an empty part of column 2 placed it at the end of column 2. Dragging a widget from the bottom of column 1 to the top scrolled the page on its own. The order survived a reload and matched `?classic=1`.
4. Configure opened the fixture's form inside its card. Saving it stored the option and came back to the boot dashboard.
5. Quick Draft saved a two-paragraph draft as two `core/paragraph` blocks, and it showed in "Your recent drafts" without a reload.
6. Approve and Reply on a pending comment approved it and posted the reply as its child. Spam, then Undo, put the comment back in its place. The counts followed both.
7. The fixture's `comment_row_actions` link and its glance item, with its dashicon, showed.
8. In the Night scheme, WPForms, Elementor and Yoast's overview got a light body, and the Elementor and Yoast notices a light surface. The fixture's widgets stayed dark.
9. Collapsing and hiding widgets survived a reload, and were stored in the user options core's own screen reads.
10. No console errors on any of these.

## 5. Gaps and open questions

- **Fixed plugin banners** (Wordfence onboarding) cover the boot page header on every boot screen. This needs a shared fix in the boot layout, not a dashboard one.
- **The contrast check is a heuristic.** It reads the first 300 text elements of a widget and flags anything under 3:1. Text drawn on images or canvas isn't seen. It has been right for every widget tried so far.
- **Not rewritten:** the PHP and browser nags. They appear rarely and render through compatibility mode.
- **No Help tab.** The classic screen's Help tab links to documentation and isn't carried over; none of the boot pages have one yet.
- **Network and user dashboards** (`wp_network_dashboard_setup`, `wp_user_dashboard_setup`) are left alone, as the network admin is everywhere else in this plugin.
