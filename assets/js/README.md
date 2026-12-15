# Boot admin pages — loader note

The plugin's admin screens are `@wordpress/boot` Script-Module SPAs. They are built by the
plugin's Vite build as **Script Modules** (`vp build` builds the classic scripts, then the
Script Modules, into the same `dist/`), through `wp()`'s `adminPagesDir` option in
`vite.config.ts`. The plugin's only classic entries are stylesheets.

## Source layout

```
assets/js/
├── admin-shared/             # imported by pages; NOT a page itself
│   ├── AdminPageLayout.jsx   # header / scroll region / save footer shell
│   ├── boot-layout.css       # the shell's chrome, shared by every boot page
│   ├── use-notices.js        # core/notices snackbars (boot renders the region)
│   ├── slots.js              # createPageSlots() — a per-screen HeaderActions/PageExtras pair
│   ├── layout-registry.js    # createLayoutRegistry() — filtered layouts + defaultLayouts
│   ├── view-url.js           # createViewCodec() — view <-> router search params
│   ├── use-persisted-view.js # per-user layout/columns/sort, on core's preferences store
│   ├── media-tile.jsx        # image, or a deterministically tinted initials tile
│   ├── confirm-modal.jsx     # confirm-then-write, with partial-failure reporting
│   ├── record-drawer.jsx     # @wordpress/ui Drawer a record is edited in, list + term screens
│   ├── entity-config.js      # core's registered fields + actions for an entity (WP 7.2)
│   ├── edit-panel.css        # the drawer layering + the form shell inside it
│   ├── dataviews-screen.css  # chrome shared by the post list and the term screens
│   ├── meta-fields.jsx       # registered meta as cells + inline editors (+ .css)
│   ├── meta-form.jsx         # which control a meta entry edits through
│   ├── media-control.jsx     # wp.media picker for an attachment-ID meta field
│   ├── entity-screen.css     # CSS shared by the plugins and themes screens
│   └── directory/            # shared by Add Plugins and Add Themes
│       ├── use-directory.js  # a directory's lists and details, kept per REST path
│       ├── lists.jsx         # the directory's lists as the header's views row
│       ├── favorites-form.jsx # whose WordPress.org favorites to show
│       ├── rating.jsx        # a rating out of five
│       ├── upload-modal.jsx  # core's upload form, with a drop area
│       └── directory.css     # the page column, search row, action, facts, upload dialog
├── admin-pages/              # `adminPagesDir` — one subdirectory per boot page
│   ├── list/                 # boot page "list" — ONE bundle, N screens
│   │   ├── content.jsx       # exports `stage`
│   │   ├── route.js          # exports `route` — title read from the config global
│   │   ├── admin.css         # page CSS, folded into content.css
│   │   ├── config.js         # window.adminRedesignList reader + derived constants
│   │   ├── fields.jsx        # core's registered fields + this list's own and overrides
│   │   ├── actions.jsx       # core's registered actions + quick edit, edit, copy link, duplicate
│   │   ├── slots.jsx         # this screen's SlotFills (unprefixed names — shipped first)
│   │   ├── commands.jsx      # "switch to classic table" command palette entry
│   │   ├── use-posts.js      # one page of core records via core-data (view -> query)
│   │   ├── save-row.js       # every list write, through core-data
│   │   ├── use-update-field.js   # the inline title and meta edits
│   │   ├── view-url.js       # view <-> router search params, plus per-layout field sets
│   │   └── saved-filters/    # the saved-set shelf, its list, and its delete modal
│   ├── terms/                # boot page "terms" — ONE bundle, N screens
│   │   ├── content.jsx       # exports `stage` — opens split: list + form pane (term editor on term.php)
│   │   ├── route.js          # exports `route` — title read from the config global
│   │   ├── admin.css         # only what a term has and a post does not
│   │   ├── config.js         # window.adminRedesignTerms reader
│   │   ├── fields.jsx        # name (inline editable) / description / slug / count / parent
│   │   ├── actions.jsx       # edit, open term editor, view archive, copy link, delete
│   │   ├── layouts.js        # list (split, default) + table
│   │   ├── view-url.js       # this screen's codec — its one filter is an `is` over a parent
│   │   ├── use-terms.js      # server-backed page query (view -> request args)
│   │   ├── use-update-term.js # the inline name/meta write + core-term -> row mapping
│   │   ├── term-form.jsx     # ONE DataForm serving both add-new and edit
│   │   ├── form-pane.jsx     # the split layout's right pane, hosting the form
│   │   ├── term-panel.jsx    # the table layout's drawer, hosting the same form
│   │   ├── term-editor.jsx   # term.php: the same form as a page, plugin sections below it
│   │   ├── use-core-fields.js # core's hidden #name/#slug/#description, kept in step with the form
│   │   └── slots.js          # this screen's SlotFills
│   ├── plugins/              # boot page "plugins" (replaces plugins.php)
│   │   ├── content.jsx       # exports `stage` — client-side filterSortAndPaginate
│   │   ├── route.js          # exports `route`
│   │   ├── config.js         # window.adminRedesignPlugins reader
│   │   ├── fields.jsx        # icon / name / description / author / version / status
│   │   ├── actions.jsx       # activate, deactivate, update, delete + plugin_action_links
│   │   ├── layouts.js        # table (only built-in layout)
│   │   ├── view-url.js       # this screen's codec, built on the shared factory
│   │   ├── use-plugins.js    # core-data root/plugin read + resolution invalidation
│   │   └── slots.js          # this screen's SlotFills
│   ├── admin-redesign-plugin-install/ # Plugins → Add Plugin, in place on plugin-install.php
│   │   ├── content.jsx       # exports `stage` — tabs, search, the card grid, pagination, URL state
│   │   ├── route.js          # exports `route`
│   │   ├── admin.css         # the cards and the details drawer
│   │   ├── config.js         # window.adminRedesignPluginInstall reader
│   │   ├── use-plugin-actions.js # install, activate, update, and what changed since the list was read
│   │   ├── plugin-card.jsx   # a plugin as a card, and its skeleton
│   │   ├── plugin-action.jsx # the one button that applies, or "Active"
│   │   └── details-drawer.jsx # banner, facts, the directory's sections as tabs, tags
│   ├── admin-redesign-theme-install/ # Appearance → Add Theme, in place on theme-install.php
│   │   ├── content.jsx       # exports `stage` — tabs, search, the screenshot grid, pagination, URL state
│   │   ├── route.js          # exports `route`
│   │   ├── admin.css         # the cards, the Feature Filter, the details drawer
│   │   ├── config.js         # window.adminRedesignThemeInstall reader
│   │   ├── use-theme-actions.js # install, activate, and what changed since the list was read
│   │   ├── theme-card.jsx    # a theme as a card, and its skeleton
│   │   ├── theme-action.jsx  # the one button that applies, or "Active"
│   │   ├── feature-filter.jsx # core's Feature Filter as a menu
│   │   └── details-drawer.jsx # screenshot, facts, description, features
│   ├── admin-redesign-import/ # Tools → Import, in place on import.php
│   │   ├── content.jsx       # exports `stage` — the importer cards, install and run in place
│   │   ├── route.js          # exports `route`
│   │   ├── admin.css         # the cards
│   │   └── importer-card.jsx # an importer, where it stands, and the one thing to do next
│   ├── media/                # boot page "media" (replaces upload.php)
│   │   ├── content.jsx       # exports `stage` — the library beside the details panel
│   │   ├── route.js          # exports `route`
│   │   ├── admin.css         # the two panels, the upload tiles, the details form
│   │   ├── config.js         # window.adminRedesignMedia reader
│   │   ├── fields.jsx        # core's registered attachment fields + kind, attached, taxonomies, meta
│   │   ├── actions.jsx       # copy URL, download, edit, delete + core's registered actions
│   │   ├── layouts.js        # grid (default, dense) + table
│   │   ├── view-url.js       # this screen's codec: view <-> router search params
│   │   ├── use-media.js      # /wp/v2/media in batches via core-data (view -> query)
│   │   ├── use-uploads.jsx   # the upload queue, on @wordpress/upload-media
│   │   ├── upload-status.jsx # the header's "Uploading 3 files…" button and its list
│   │   ├── use-scroll-memory.js # batches loaded + scroll offset, restored on a return visit
│   │   ├── quick-views.jsx   # All media / Mine / Unattached, as the header's views row
│   │   ├── bulk-modals.jsx   # attach to a post, add to a taxonomy
│   │   ├── open-file.js      # which file the panel shows, outside the DataViews tree
│   │   ├── details-panel.jsx # the open file: preview, URL, autosaving DataForm
│   │   └── slots.js          # HeaderActions, PageExtras and DetailsExtras
│   ├── admin-redesign-media-new/ # Media → Add Media File, in place on media-new.php
│   │   ├── content.jsx       # exports `stage` — the drop area and the list of uploads (the library's queue)
│   │   ├── route.js          # exports `route`
│   │   └── admin.css
│   ├── admin-redesign-attachment/ # one file's edit screen, in place on post.php
│   │   ├── content.jsx       # exports `stage` — the file beside the library's details form and plugin boxes
│   │   ├── image-editor.jsx  # crop, rotate, flip, scale, saved in place through core's image-editor handler
│   │   ├── route.js          # exports `route`
│   │   └── admin.css
│   ├── themes/               # boot page "themes" (replaces themes.php)
│   │   └── …                 # the same shape as plugins/, with use-themes.js
│   ├── admin-redesign-core-pages/ # core screens whose file still renders (AbstractAdoptedScreen)
│   │   ├── content.jsx       # exports `stage` — picks the screen from the config's `screen`
│   │   ├── route.js          # exports `route`
│   │   ├── admin.css         # About sections on the design system, the policy panels, the options table
│   │   ├── adopt.js          # read and move in the markup core printed for the screen
│   │   ├── about.jsx         # What's New, Credits, Freedoms, Privacy, Get Involved
│   │   ├── authorize.jsx     # Authorize Application: approve / reject, as auth-app.js does
│   │   ├── policy-guide.jsx  # the Privacy Policy Guide, a copy button per policy text
│   │   └── all-settings.jsx  # options.php: core's form with a search and the save bar
│   ├── settings/             # boot page "settings" (Settings → Admin DataViews)
│   │   ├── content.jsx       # exports `stage` — DataForm toggles over /wp/v2/settings
│   │   ├── route.js          # exports `route`
│   │   └── admin.css
│   └── admin-redesign-shell/ # the app shell: not a screen, the one route every screen renders in
│       ├── content.jsx       # exports `stage` (the current screen's) and `start()` (the bootstrap)
│       ├── navigate.js       # fetch a screen's document, prepare it, commit it; links, back and forward
│       ├── document.js       # what is taken from a fetched document, and when
│       ├── menu.jsx          # the admin menu, rendered from the server's markup
│       ├── overlay.js        # a screen's last frame, painted the moment a navigation starts
│       ├── urls.js           # which URLs are boot screens; what makes two URLs the same screen
│       ├── store.js          # the shell's state, shared by the menu and the stage
│       └── shell.css         # the busy hairline and the veil
```

`admin-shared/` is deliberately OUTSIDE `admin-pages/`: `adminPagesDir` treats every
subdirectory it finds as a candidate boot page, so a shared directory in there would be
discovered as one. Files imported from two pages are emitted as a shared chunk under
`dist/assets/` and imported from each page's `content.js` by relative path, which script
modules resolve without any registration of their own.

Only each page's `content.*`/`route.*` pair is a bundler entry point; every other file is
reached through a relative import from one of them (which is also why the page CSS is
imported from `content.jsx` rather than enqueued separately). Any file containing JSX must
use a `.jsx`/`.tsx` extension — Rolldown does not compile JSX in `.js` files the way the old
esbuild pipeline did.

Add a page by creating a directory under `admin-pages/` with a `content.*`/`route.*` pair and a
`page.json` — discovery is automatic, there is no page list to maintain. The build's
`dist/build.php` registers it as `<directory>-wp-admin`; the screen's PHP adds the menu entry and
claims its `?page=` slug for that page through the page's `<handle>_is_current_page` filter, so
name the directory after the slug (or, for a shared page, after what it serves).

## One bundle, N screens

`admin-redesign-list/` and `admin-redesign-terms/` are each built once,
registered once as a generated page, and serve every registered post type / taxonomy.
`ListScreen` — instantiated once per registered list — adds its own menu entry and claims its own
page slug for the shared page, and only the requested list prints its config on the page's
`_init` action.

The consequence for the JavaScript: nothing in the list page may be hardcoded to a post type, and
nothing in the terms page to a taxonomy. The fields, the filters, the labels, the REST paths and the URLs all come
from `window.adminRedesignList` / `…Terms`, which `ListScreen::get_app_config()` and
`TermsScreen::get_app_config()` print for whichever screen is showing.

`TermsScreen` additionally registers itself under SEVERAL menu parents at once — core puts a
taxonomy's term item under every post type it is attached to — so one page slug can have several
admin hook suffixes. The page slug is the same under every parent, so it alone picks the screen; see
the class docblock.

## The app shell

`admin-redesign-shell/` is built like a page but never shown as one. `AdminRedesign\Admin\Shell`
swaps each screen's generated bootstrap for a call to its `start()`, which mounts core's boot app
with a single route whose content module is the shell's own. The shell's `stage` renders the
current screen's `stage`, imported from the URL the screen's document names.

Two rules follow for every screen:

- **Read the config in the entry chunk.** A screen module reads `window.adminRedesign…` once, as
  it is evaluated, and the shell evaluates a shared module (list, terms, core settings, privacy
  requests) once per config, under `content.js?instance=N`. Chunks under `dist/assets/` are
  shared by every instance, so a `config.js` that a lazy chunk imports would be hoisted into one
  and read once for all of them. Hand a lazy chunk what it needs as props, as
  `card-preview.jsx` hands `preview-editor.jsx` the post type. After a build,
  `grep -o "window.adminRedesign[A-Za-z]*" dist/assets/*.js` should list only the colour scheme,
  the list's preview settings and the shell's own `adminRedesignShellLoose`.
- **Nothing direct in `#wpbody-content` may be a `div`.** The generated page hides every `div`
  there but its mount, which is why the shell's hairline and veil, like the snapshot's host, are
  custom elements.

## Build output

```
dist/modules/<page>/
├── loader.js                 # empty anchor module; declares the boot dep graph
├── content.js                # + content.asset.php, content.css
└── route.js                  # + route.asset.php
```

**`loader.js` is generated, not authored.** It is a deliberately empty module whose only job
is to be the thing `wp_register_script_module()` hangs the dependency graph off:
`@wordpress/boot` statically, the route module statically, the content module dynamically.
`@10up/wp-vite-plugins`' `wpAdminPages` emits it on every build and on every watch rebuild.
Do not create a `loader.js` in `assets/` — it would be bundled as an entry and shadow the
generated one.

`content.asset.php`'s version hash covers the folded `content.css` as well as the JS, so a
CSS-only change still busts the stylesheet's cache.

## Why the imports look the way they do

- `@wordpress/route` stays a **bare ESM import**: WordPress resolves it through its runtime
  import map, and bundling it would produce a second copy of the router. (`@wordpress/boot`
  is never imported from JavaScript at all — the generated page dynamic-imports it from an
  inline script.) The module pass keeps it external because it is the only import here whose
  package declares `wpScriptModuleExports`.
- Every other `@wordpress/*` import is rewritten to its `window.wp.*` global, and the
  corresponding classic script handle is recorded in the emitted `*.asset.php` so the PHP
  page class can enqueue it as a dependency of the synthetic `-prerequisites` carrier script.
  `@wordpress/commands` rides this path, which is what guarantees `wp.commands` exists before
  `commands.jsx` evaluates — it still capability-checks, because a hard dependency on an
  optional global is a page that goes blank on the build where the global moves.
- `@wordpress/dataviews` and `@wordpress/icons` are exceptions: they are bundled from
  `node_modules`, because they carry no WP script metadata and are not available as classic
  globals. DataViews' stylesheet is bundled with it, which is why `ListScreen` denies the core
  stylesheets that ship a different copy of it.

Because these entries live under `adminPagesDir`, their `*.asset.php` sidecars use the
`@wordpress/build` shape — classic handles in `dependencies`, module specifiers in
`module_dependencies`. The generated page reads `dependencies` to build the prerequisites
handle's dependency list, which is why the PHP side never hard-codes script handles.
