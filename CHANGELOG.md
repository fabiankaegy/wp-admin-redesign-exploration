# admin-redesign

## 0.3.0

### Minor Changes

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - The built plugin is no longer committed to `main`. A GitHub Action builds every push to `main` onto the `built` branch, which Playground and the zip download install from.

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Quick edit opens in a drawer from the right, with the open post in the URL (`?edit=<id>`): it can be linked to, survives a reload, and the Back button closes it. Escape now closes the quick edit and term panels, which it didn't before. Edits stay in the drawer until Save, and leaving the page with unsaved edits asks first.

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Releases are managed with Changesets: every release is tagged `vX.Y.Z`, gets a `CHANGELOG.md` entry and a GitHub Release with an installable zip.

### Patch Changes

- [#12](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/12) [`916592b`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/916592babd301d548cc6b6d883a2c85712c0f899) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - WP-CLI commands no longer trip the redirects from the classic Posts, Terms, Plugins and Themes screens to their DataViews versions.

- [#10](https://github.com/fabiankaegy/wp-admin-redesign-exploration/pull/10) [`c504985`](https://github.com/fabiankaegy/wp-admin-redesign-exploration/commit/c504985848f75a1b1ede7bc921dbe687bff3fdd0) Thanks [@fabiankaegy](https://github.com/fabiankaegy)! - Update `@wordpress/dataviews` to 22.2, `@wordpress/ui` to 0.28 and `@wordpress/icons` to 21, so the plugin ships one copy of the icons.
