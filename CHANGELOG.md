# admin-redesign

## 0.4.2

### Patch Changes

- [#18](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/18) [`4e3b5e2`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/4e3b5e2746788cffe086031467288742dfdfcec4) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - The split view's panels now sit on the admin frame itself (no extra inset, an 8px gap like the frame's own margin), and switching into or out of the list layout animates: the list panel morphs to and from the full screen and the preview slides in.

## 0.4.1

### Patch Changes

- [#16](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/16) [`97a32b2`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/97a32b2f311d96d8e6e58713a5a850f05abaebf7) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - The split view drops its column of views: the list and the preview are two panels beside the admin menu.

## 0.4.0

### Minor Changes

- [#14](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/14) [`c09269b`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c09269b77c35813b8e37be1b982de73f56e0880f) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Post lists are built on WordPress 7.2's entity config. Rows are core records from `/wp/v2/<rest_base>`, and the fields and actions come from core's entity fields and actions registries: core's own author, status, date and featured image cells, and core's view, revisions, rename, trash, restore and delete actions. A field or action another plugin registers for the post type appears on the list with no code. The list's own filters, sorts, hierarchy and Enterprise Search routing still apply, through an `admin_redesign` param on core's route.
  
  Removed: the `admin-redesign/v1/admin-dataviews/list` and `…/field` routes, the `admin_redesign_update_field` filter, and the `restPath` list option. Writes go through core's REST route. Totals are now core's exact count rather than a lower bound on large filtered lists.

- [#14](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/14) [`c72cd77`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c72cd771492f1e21cdc12576dad9c86c1d99ab49) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - The list layout is now the Site Editor's Pages screen: the screen's views (All, Published, Scheduled, Drafts, Pending, Private, Trash) in a dark column, the list in a panel with its own header, and the preview in a second panel. The views are core's `view_list` where the post type has one, otherwise derived from the registered statuses; picking one sets the status filter, so it lives in the URL. Rows show the thumbnail, the title, and the author and status under it. A layout no longer inherits another layout's columns from the configured or remembered view.

### Patch Changes

- [#14](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/14) [`9eb5faf`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/9eb5faf8c83604f12298ed4323307b40e0d78f21) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - The Author column is left-aligned like the other text columns, and the split view no longer shows the author twice when the table's columns carry over to it.

- [#14](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/14) [`80ed99d`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/80ed99ddc25292feb7cec04777a706bb2f54e04a) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - A visual pass on the post lists:
  
  - Lists open as the table, including Pages, whose core configuration asks for the split view.
  - The table shows Categories and the date (without core's "Published:" prefix), and a long title truncates instead of pushing columns under Actions.
  - Rows show two buttons (Quick edit, Edit); View and Trash are in the row menu.
  - Saved filters is a text button beside "Classic view", and DataViews' disabled filter toggle no longer shows as a grey square.
  - An empty author reads "—".
  - The preview no longer shows an editor notice for an empty Page List.
  - A list's view is remembered only once you change it, so a better default reaches everyone; views stored by earlier builds start fresh once.

## 0.3.0

### Minor Changes

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - The built plugin is no longer committed to `main`. A GitHub Action builds every push to `main` onto the `built` branch, which Playground and the zip download install from.

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Quick edit opens in a drawer from the right, with the open post in the URL (`?edit=<id>`): it can be linked to, survives a reload, and the Back button closes it. Escape now closes the quick edit and term panels, which it didn't before. Edits stay in the drawer until Save, and leaving the page with unsaved edits asks first.

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Releases are managed with Changesets: every release is tagged `vX.Y.Z`, gets a `CHANGELOG.md` entry and a GitHub Release with an installable zip.

### Patch Changes

- [#12](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/12) [`916592b`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/916592babd301d548cc6b6d883a2c85712c0f899) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - WP-CLI commands no longer trip the redirects from the classic Posts, Terms, Plugins and Themes screens to their DataViews versions.

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Update `@wordpress/dataviews` to 22.2, `@wordpress/ui` to 0.28 and `@wordpress/icons` to 21, so the plugin ships one copy of the icons.
