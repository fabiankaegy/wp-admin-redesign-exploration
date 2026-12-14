# The Dashboard as a boot page

Can the plugin replace the Dashboard (`index.php`) with a `@wordpress/boot` page, the way it replaces the Settings screens: core's widgets rewritten in React, and every other widget kept working through a compatibility mode, with no per-plugin work?

**Verdict: doable.** The dashboard turned out to be one of the easier screens to replace. Its extension point is one API (`wp_add_dashboard_widget()`, which is a meta box), each widget's output stands on its own, and nothing is saved through the screen itself. The spike is on this branch. It ran against WPForms, Elementor, Yoast SEO and Wordfence with no changes to any of them. One gap is real: dark colour schemes, covered in the last section.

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
| `dashboard_glance_items` entries | WooCommerce, several CPT plugins | Listed as the plugin prints them. Their dashicon `::before` icons are scoped to `#dashboard_right_now`, which the rewrite doesn't use, so they show without the icon |

## 3. The approach

### Rendered in place

`DashboardScreen` is an `AbstractInPlaceScreen`, like Settings and Site Health. It takes over `load-index.php`, so the URL, `$pagenow`, the screen id, `admin_enqueue_scripts( 'index.php' )` and `admin_notices` are what a plugin written for the classic dashboard expects. `load-index.php` fires before `index.php` loads the dashboard API, so the screen loads `dashboard.php` and runs `wp_dashboard_setup()` itself. It also enqueues what `index.php` enqueues for widgets: thickbox, `plugin-install`, `updates` and `media-upload`.

`?classic=1`, a widget's Configure step (`?edit=`) and `?welcome=` fall through to the classic screen.

### Who draws each box

The screen walks `$wp_meta_boxes['dashboard']` in the order `do_meta_boxes()` uses: boxes the user moved go to their saved column and position, the rest follow by priority, and boxes removed with `remove_meta_box()` are left out. For each box:

- **A core widget whose callback is still core's** (`wp_dashboard_right_now` and the others) is drawn by React. PHP sends its data, gathered through the same queries and the same filters core's callback applies. A plugin that swaps the callback on a core id gets its own output, like any other widget.
- **Every other widget** prints into a hidden holder exactly as the classic screen prints it, inside `<div id="{widget_id}" class="postbox"><div class="inside">`. The app moves that node into a card. The card grid has the id `dashboard-widgets`, so plugin CSS scoped to `#dashboard-widgets` and `#{widget_id} .inside` still matches. After a move, and whenever a card is shown or expanded again, the app sends a `resize` event, so charts drawn while the box was `display: none` lay themselves out again.
- **`rightnow_end` and `activity_box_end` output** is printed by PHP and moved in under the rewritten At a Glance.
- **The welcome panel:** core's own (only `wp_welcome_panel` hooked) is rewritten as three next steps that fit the theme. If a plugin hooks into `welcome_panel`, its output prints and is moved in instead.

### The rewritten widgets

| Widget | Data | Actions |
| --- | --- | --- |
| At a Glance | Post, page and comment counts as figures, comments awaiting moderation, version and theme, an available core update, "Search engines discouraged" | Links only |
| Activity | Publishing soon (5), recently published (5), recent comments (5), picked as core picks them | Approve, Unapprove, Spam and Trash over `/wp/v2/comments`, with snackbars and live pending counts |
| Quick Draft | The user's three latest drafts | Saves over `/wp/v2/posts` as **paragraph blocks**, so the draft opens as blocks rather than one Classic block. ⌘/Ctrl+Enter saves |
| Site Health Status | The counts the last full run stored | The same ring and score formula as the Site Health screen |
| WordPress Events and News | Cached events from `WP_Community_Events`, refreshed through core's `get-community-events` action, with a location search. News from `GET admin-redesign/v1/dashboard-news`, which reads core's two feeds through `fetch_feed()` and its 12-hour cache | Change location |

### Layout and user settings

There is one column per meta box context that has boxes, which matches the classic screen's arrangement. The columns wrap below about 360px each, down to one column. The gear menu ("Show on dashboard") lists Welcome and every widget as checkboxes. Toggling one, or collapsing a card, writes `metaboxhidden_dashboard`/`closedpostboxes_dashboard` through core's `closed-postboxes` action, so the classic screen's Screen Options agree. Hidden boxes still print, so turning one on needs no reload.

## 4. Verified

On the tests site (WordPress 7.2, block theme), with WPForms, Elementor, Yoast SEO and Wordfence active:

1. Every plugin widget rendered and stayed interactive inside its card. Yoast's script-filled widget had its data.
2. Quick Draft saved a two-paragraph draft as two `core/paragraph` blocks, and it showed in "Your recent drafts" without a reload.
3. Approving a pending comment updated the row, the pending count and the snackbar, and the database.
4. Collapsing At a Glance and hiding WPForms from the gear menu both survived a reload, and were stored in the user options core's own screen reads.
5. `?classic=1` showed the classic dashboard with the same columns and order.
6. No console errors on any of these.

## 5. Gaps and open questions

- **Dark schemes and plugin colours.** Night and Slate darken our own widgets fully. A plugin widget that sets its own dark text colour (WPForms' heading, for example) ends up dark on dark, because the classic-markup dark layer (now applied to the dashboard's classic widgets too) only reaches core's classes. Two options: give compatibility-mode cards a light surface in dark schemes, so they always read but look inconsistent, or keep the dark layer and accept a few illegible plugin details. This is the main decision to make before taking this further.
- **Fixed plugin banners** (Wordfence onboarding) cover the boot page header on every boot screen. This needs a shared fix in the boot layout, not a dashboard one.
- **No drag-and-drop reordering.** The saved order is respected but can only be changed on the classic screen. `meta-box-order` ajax is there to write to if we want it.
- **Configure** opens the classic screen for that widget, then returns to the boot dashboard after saving.
- **Glance item icons** from plugins don't show (see section 2).
- **Not rewritten:** the PHP and browser nags. They appear rarely and render through compatibility mode.
- **Network and user dashboards** (`wp_network_dashboard_setup`, `wp_user_dashboard_setup`) are left alone, as the network admin is everywhere else in this plugin.
