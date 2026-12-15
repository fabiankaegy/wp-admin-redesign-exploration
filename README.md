<img src="assets/icon.svg" alt="" width="64" height="64">

# Admin Redesign Exploration

An exploration of what wp-admin could feel like on the WordPress design system. It replaces the classic list screens for posts, pages, terms, media, plugins and themes with DataViews screens you can search and filter, and gives the classic screens, the toolbar and the admin menu a matching skin, so the whole admin reads as one surface.

> [!WARNING]
> This is an exploration, not a production plugin. The goal is to see what the redesign feels like in a real WordPress install. Its PHP filters and JavaScript hook names can change at any time.

[![Playground Demo Link](https://img.shields.io/wordpress/plugin/v/safe-svg?logo=wordpress&logoColor=%23fff&label=Playground%20Demo&labelColor=%233858e9&color=%233858e9)](https://playground.wordpress.net/?blueprint-url=https://raw.githubusercontent.com/fabiankaegy/wp-admin-redesign-exploration/main/_playground/blueprint.json)

## Installation

Install from the `built` branch, which has the compiled assets. A GitHub Action builds `main` on every push and commits the result there.

Download [built.zip](https://github.com/fabiankaegy/wp-admin-redesign-exploration/archive/refs/heads/built.zip) and upload it under Plugins → Add Plugin, or clone the branch into `wp-content/plugins/`:

```bash
cd wp-content/plugins
git clone --branch built --single-branch https://github.com/fabiankaegy/wp-admin-redesign-exploration.git admin-redesign-exploration
```

Or download a tagged version's zip from [Releases](https://github.com/fabiankaegy/wp-admin-redesign-exploration/releases); see `CHANGELOG.md` for what changed.

`main` holds the source only, without `dist/`; run `npm run build` to use it directly.

## Requirements

- WordPress 7.1+, with core's `@wordpress/boot` script module
- PHP 8.2+
- Site admin only. The network admin's Plugins and Themes screens are left untouched.
- Optional: ElasticPress (Enterprise Search on VIP) for search, filters and sorts on large sites

## Features

- **DataViews Instead Of edit.php.** A table, grid and split-view DataViews app replaces the classic list table for every post type that has one: server-side search, sort, pagination and filters, with the view state round-tripped through the URL.
- **Custom Post Types, Out Of The Box.** Every UI-visible, REST-visible post type is discovered on `init` and gets its own screen (submenu, redirect, REST scope and menu highlighting included) with no registration call at all.
- **Taxonomy Screens, List Beside Form.** Every UI-visible, REST-visible taxonomy gets a DataViews term screen that opens split: the term list on the left, the selected term's form in the pane on the right, which is the shape `edit-tags.php` always had. Registered term meta becomes real columns, filters and sorts there too, and `term.php` is drawn the same way, with a way back to the list you came from and the fields plugins add to it kept.
- **Registered Meta Becomes Real Columns.** A post type's own labelled `register_post_meta` keys, and a taxonomy's own `register_term_meta` keys, become columns, numeric sorts, enum filters and capability-gated inline edits, from one shared derivation. Colours draw as swatches, attachment IDs as images, and on a post list one of those images is promotable to the grid's large card treatment.
- **Built On WordPress 7.2's Entity Config.** Post lists read core records from `/wp/v2`, and their fields and actions come from core's entity fields and actions registries, so core's own cells and actions (trash, restore, rename, revisions) are used, and a field or action another plugin registers shows up with no code. The view configuration is core's too.
- **Extensible By Filter, Not By Fork.** Fifteen PHP filters shape rows, query args, the client config payload, the derived taxonomy and meta field sets, and plugin icons, and twelve more cover discovery, legacy columns, block assets, preview loading and admin chrome; eighteen JS filters and eight SlotFills extend the apps themselves.
- **Saved Filters Per Editor.** Named filter sets stored in user meta, capped and operator-validated server-side, applied, renamed, updated, and deleted from the list header.
- **One Application, Not A Page Per Screen.** The boot screens share one running app. The admin menu is rendered in the browser, and moving between screens swaps the stage instead of loading a page, with the menu answering at the click and the screen's last frame painted while its document arrives.
- **Never A Dead End.** `?classic=1` always returns the classic table, a per-post-type and per-taxonomy toggle turns any screen off, and a WordPress build without the boot script module cleanly no-ops.

## What it is for

Admin DataViews replaces the classic list screens with DataViews apps built on the `@wordpress/boot` script module. You register nothing: every post type and taxonomy that is visible in the admin, in the menu and in REST gets its screen.

Editors get table, grid and split-view layouts, server-side search, sort, pagination and filters, a URL that survives a reload, inline title editing, a quick-edit panel, saved filter sets and bulk actions. Developers get a filter contract for rows, queries, fields and actions, so adding a column never means copying the screen.

## What an editor sees

| Screen | Replaces | What changes |
| --- | --- | --- |
| Post lists | `edit.php` | Table, grid and a split view with a live preview of the selected post. Search, sort and every filter run on the server, and the URL keeps the view. |
| Term screens | `edit-tags.php` | The term list on the left, the selected term's form on the right. |
| Term editor | `term.php` | One term on its own page: the same form as the split view, with whatever plugins add to Edit Category and Edit Tag below it, saved the classic way. Rendered in place, so the URL stays the same. |
| Media Library | `upload.php` | A dense grid or a table, with the selected file's preview and fields in a panel beside it. Drop files anywhere to upload. |
| Add Media File | `media-new.php` | A drop area and a list of the files as they upload, each a link to its edit screen once it is in. Rendered in place, so the URL stays the same. |
| Edit Media | `post.php` (an attachment) | The file large beside the library's details form, an image editor that crops, rotates, flips and scales the file in place, and plugin fields and meta boxes under the form. Rendered in place, so the URL stays the same. |
| Plugins | `plugins.php` | A table with bulk activate, deactivate and delete, and an update badge on the version. |
| Add Plugins | `plugin-install.php` | An exploration: the plugin directory as cards, with search, a plugin's details in a drawer, and install, activate and update without leaving the page. Rendered in place, so the URL stays the same. |
| Themes | `themes.php` | A grid with the active theme first. |
| Add Themes | `theme-install.php` | An exploration: the theme directory as a grid of screenshots, with search, the Feature Filter, a theme's details in a drawer, and install and activate without leaving the page. Rendered in place, so the URL stays the same. |
| Dashboard | `index.php` | An exploration: core's widgets rewritten (At a Glance, Activity with reply, moderation and undo, Quick Draft that saves blocks, Site Health, Events and News, Welcome), and every plugin widget shown in a card in compatibility mode. Drag-and-drop or keyboard moves across up to four columns, Configure inside the card, and the same order, hidden and collapsed boxes as the classic screen. |
| General settings | `options-general.php` | An exploration: core fields as a form, and anything plugins added through the Settings API below it, saved the classic way. Rendered in place, so the URL stays the same. |
| About pages | `about.php`, `credits.php`, `freedoms.php`, `privacy.php`, `contribute.php` | Core's own content for the release, in the design system's type and colours, with the tabs as the header's views row. Core's file still renders, so the next release's content and the credits from WordPress.org show up as they are. |
| Authorize Application | `authorize-application.php` | The app's request in two sections and approve or reject in the footer. Core validates the request, and approving goes through the same REST route and `wp.hooks` as core's `auth-app.js`. A password shown here looks like the one Profile shows. |
| Privacy Policy Guide | `privacy-policy-guide.php` | Core's guide, then a section per policy text, WordPress's and every plugin's from `wp_add_privacy_policy_content()`, each with a copy button that leaves the notes out. |
| All Settings | `options.php` | Core's form of every option, with a search and the save bar. Serialized options stay read-only, and the save is core's own POST. |
| Install and update progress | `update.php` | Not a boot page: core's upgrader output keeps streaming, under the boot header, with the log in a panel and the result actions (Activate, Replace current with uploaded, Go to …) as design-system buttons. Part of the classic frame, so `admin_redesign_classic_chrome` turns it off. |
| Import | `import.php` | An exploration: the importers as cards, the registered ones and WordPress.org's popular ones, with install and run without leaving the page. Run importer opens the importer's own screen, which stays the plugin's and gains a link back to the list. Rendered in place, so the URL stays the same. |
| Theme and Plugin File Editors | `theme-editor.php`, `plugin-editor.php` | Core's screens, laid out as an editor: the file tree in a column on the left, the code filling the rest, Update File in a bar under it. Saving, the syntax and loopback checks, and the warning on the first visit are core's own. |

Post lists and the Plugins screen have a row of views under the title: All, Mine and one per status, with counts. A view is just the status or author filter, so it combines with search and the other filters. The menu items you already use point at the new screens. Titles edit in place, Quick edit opens a panel with every field you may write, and Saved filters keeps named filter sets per editor. Labelled post and term meta becomes columns, sorts and filters.

## A toolbar and menu that match the screens

The toolbar and the admin menu get the same design-system look as the new screens: rounded items lit on hover, one box for every icon, an accent pill for the current menu item and one pill style for counts. Nothing changes size, and classic screens such as the Dashboard sit in the same rounded frame.

![The classic Dashboard inside the rounded frame, with the restyled toolbar and admin menu](docs/screenshots/dashboard.png)

### Color schemes

The toolbar, the menu and the backdrop around the frame are one color, and that color is the admin color scheme. The schemes on offer come from the admin redesign designs: Default (the dark frame), Paper (light) and Stone (a greyer light), plus two fully dark ones, Night and Slate, where the content goes dark too. On the light ones the current menu item is a white pill rather than the accent.

Night and Slate darken the DataViews screens through the design system itself, and classic screens through a dark layer over core's panels, tables, fields and notices. A plugin screen that writes its own light colors stays partly light. Pick one in Profile → Administration Color Scheme, or from Color scheme in the toolbar's account menu, which switches in one click.

Core's other schemes, and schemes from other plugins, are hidden while the skin is on, because their menu colors fight the frame. Anyone who had picked one sees Default, and gets their own choice back if the skin is switched off with `admin_redesign_chrome_skin`.

## Post lists

Table, grid and a split view with a live preview of the selected post. Titles edit in place, and Quick edit opens a side panel with the fields you may write. Every post type that is shown in the admin, in the menu and in REST gets the same screen.

![The Posts screen as a DataViews table with title, author and status columns](docs/screenshots/posts.png)

## The split view

The list layout works like the Site Editor's Pages screen, beside the admin menu: the list in a panel, and the selected item previewed in a second panel.

![The split view: the list beside the preview](docs/screenshots/split-view.png)

## Term screens with the form beside the list

Categories, Tags and custom taxonomies open as a list of terms with the selected term's form on the right.

![The Categories screen with the term list on the left and the selected category's form on the right](docs/screenshots/categories.png)

A term's own page, `term.php` (Edit Category, Edit Tag, and every link core and plugins point at it), is drawn the same way: the term's name in the header, a link back to the exact list you came from, View and Delete, and the split view's form as a section. Fields plugins print on the classic screen, such as Yoast SEO's term box or an ACF field group, follow as sections of their own. See [The single term editor](#the-single-term-editor).

## The media library

The library is a dense grid of thumbnails, or a table with file type, size, dimensions and what each file is attached to. Selecting a file opens its details in a panel beside the library: the image, or a player for video and audio, the file URL with a copy button, and the title, alt text, caption and description as fields that save as you type. The search and filter bar stays in place while the library scrolls, with All media, Mine and Unattached as the views row under the title, and a Type filter that narrows to images, audio, video, documents, spreadsheets or archives. The library loads more as you scroll instead of paging, and coming back to it with the back button returns you to where you were. A video's tile shows its first frame and plays when you hover it. Select several files to attach them to a post, detach them, add them to a category, or delete them.

Files dropped anywhere on the screen upload through the same queue the block editor uses. In a browser that supports it (Chromium 137 and later), images are resized in the browser and the server only stores the results. Each file gets a tile at the front of the grid as soon as it is dropped, and the header says how many are still uploading and which failed, with a button to cancel one in flight or retry one that failed.

![The Media Library as a grid of thumbnails with the selected image's details in a panel on the right](docs/screenshots/media.png)

## Uploading and editing a file

Media → Add Media File is a drop area the width of the page. Files dropped anywhere on the screen, or chosen with Select files, upload through the library's own queue, so the size limit, the allowed types and the in-browser image processing are the library's. Each file gets a row at once with its picture or its kind, and once it is in the library the row links to the file, with Edit and Copy URL. A file the site refuses says why in its row. Whatever plugins print around core's uploader (`pre-upload-ui`, `post-upload-ui` and the two plupload hooks) is shown under the drop area. The browser uploader, and an upload attached to a post (`?post_id=`), stay core's.

Editing a file shows it as large as the screen allows, with the Media Library's details form beside it. Images get an editor in place of the preview: crop with a free or fixed aspect ratio, rotate in quarter turns, flip, zoom, and scale down. It saves through core's own image editor handler, so the file is edited in place and Restore original brings the upload back, as on the classic screen. Fields that plugins add with `attachment_fields_to_edit`, their meta boxes, and core's own boxes (an audio file's Metadata, Discussion, Author) sit under the form, and one Update saves everything. Edit in the Media Library, and Edit image in its details panel, open this screen.

## The plugins screen

Each plugin is a row with an on and off switch, its icon, description, version and author. A pending update shows as a badge beside the version, and bulk activate, deactivate and delete work on the selection.

![The Plugins screen as a table with toggle switches, plugin icons, descriptions, versions and authors](docs/screenshots/plugins.png)

## The Add Plugins screen

Plugins → Add Plugin shows the plugin directory as cards. The views row has the directory's lists: Featured, Popular, Recommended and Favorites. Search looks for a keyword, an author or a tag. Each card has the plugin's icon, author, description, rating, installs and last update, and one button: Install, then Activate, or Update when the installed version is behind. A plugin that cannot run on this site, or that needs another plugin first, says why and keeps its button disabled.

Clicking a card opens the plugin's details in a drawer: banner, version, requirements, and the directory's sections (description, FAQ, changelog, screenshots, reviews) as tabs. Its tags search the directory. Upload plugin opens a dialog that takes a .zip file by click or by drop and hands it to core's own installer.

![The Add Plugins screen with the Popular list as a grid of plugin cards, each with an Install button](docs/screenshots/add-plugins.png)

The lists and the details come from core's `plugins_api()`, so the `plugins_api`, `plugins_api_args` and `plugins_api_result` filters apply, as do `install_plugins_table_api_args_{$tab}` and `plugin_install_description`. A tab a plugin adds through `install_plugins_tabs` shows in the views row as a link to the classic screen, where the plugin draws it. The plugin information dialog that other screens open (`tab=plugin-information`) stays core's. On multisite the screen is left alone, because plugins are installed from the network admin.

## The themes screen

Themes show as a grid with the active theme first, each card carrying its status, a Site Editor link, the version and the author.

![The Themes screen as a grid with the active theme first](docs/screenshots/themes.png)

## The Add Themes screen

Appearance → Add Theme shows the theme directory as a grid of screenshots. The views row has the directory's lists: Popular, Latest, Block Themes and Favorites. Search looks for a keyword, an author or a tag, and Features is core's Feature Filter: tick a subject, a feature or a layout and whichever list or search is showing narrows to the themes that have it. Each card has the theme's screenshot, name and author, and one button: Install, then Activate. Activating asks first, because it changes the site for its visitors at once. A theme that cannot run on this site says why and keeps its button disabled.

Clicking a card opens the theme's details in a drawer: the screenshot, version, rating, requirements, the description and the features it is tagged with, which search the directory. Preview opens the directory's demo of the theme in a new tab; once the theme is installed, Live Preview opens it on this site's own content, in the Site Editor or the Customizer. Upload theme opens the same dialog as Upload plugin and hands the .zip file to core's own installer.

![The Add Themes screen with the Popular list as a grid of theme screenshots, each with an Install or Activate button](docs/screenshots/add-themes.png)

The lists and the details come from core's `themes_api()`, so the `themes_api`, `themes_api_args` and `themes_api_result` filters apply, as does `install_themes_table_api_args_{$browse}`. Installing runs core's `Theme_Upgrader`, as the classic screen's ajax handler does. A tab a plugin adds through `install_themes_tabs` shows in the views row as a link to the classic screen, where the plugin draws it. On multisite the screen is left alone, because themes are installed from the network admin.

## How the screens behave

### Discovered, not configured

Discovery runs on `init` at priority 20. A post type gets a list when it has `show_ui`, `show_in_menu` and `show_in_rest`. Built-in post types other than `post` and `page` are left out, because none of them lists at `edit.php`. A taxonomy gets a term screen on the same three conditions, plus at least one UI-visible post type to sit under. `link_category` is always excluded.

REST is a hard requirement. Row actions, quick edit and every term write go through core's own `/wp/v2/{rest_base}` endpoints, so a post type without REST would render and then fail on every save.

### Opening on the last frame

A boot screen's HTML is an empty mount, so without help every visit would cross-fade into an empty content area and then build the screen up in front of the editor. Instead, each screen keeps a copy of what it drew on its last load, in the browser's local storage, and paints it on the first frame of the next visit, in any tab. Copies are filed per screen and route, ignoring the route's query, so the Posts list on page 3 or with a filter opens on the copy page 1 left. Core's admin view transition then cross-fades into a finished screen. When the live screen has drawn its rows, cards or form, the copy fades out over it. The copy is inert and lets clicks through, and any click or key press removes it at once. Copies are filed under a key that changes with the build, the user and the login session. Each load deletes copies filed under any other key, and the login page, where logging out and expired sessions land, deletes them all. Nothing is stored once the editor has started using the screen. A screen's first visit in a login session has no copy and loads as before.

Preview canvases follow the same idea: a preview iframe stays hidden behind its spinner, or behind the card's tint in the grid, until its document has drawn and its template parts have loaded. It then fades in once, finished. Moving to a row whose record isn't loaded yet keeps the previous preview on screen until the new one is ready.

### One application

The boot screens run as one application. A screen still answers its own URL with its own document, so reloads, bookmarks and new tabs work as before. But the document boots a shell instead of the screen alone. The shell mounts core's boot app once, renders the admin menu itself, and moves between screens without loading a page.

Clicking a link to another boot screen does three things at once. The menu's current item moves. If the screen has been seen before, its last frame is painted over the stage. And the shell asks the server for the screen's own URL in the background. It takes from that document only what the page lacks, which is the screen's stylesheets and scripts, its config, its preloaded REST responses, and the toolbar and menu as that screen has them. Then the stage swaps. React, core's packages and the data stores are already running, so the swap takes 15 to 35 ms on a local site once the document is in, against 230 to 430 ms for the same click as a page load. The request starts when the pointer rests on a link for 80 ms, so the document is usually back by the click.

Screens that aren't boot pages, such as the dashboard, the editor and other plugins' screens, are still page loads. See [The app shell](#the-app-shell).

### Search, sort and filters on the server

On post lists and term screens, search, sort, pagination and every filter are query arguments. Page size is capped at 100. Filters fail closed: a filter that parses to nothing returns an empty list rather than the whole list. The Plugins and Themes screens read core's unpaginated `/wp/v2/plugins` and `/wp/v2/themes` and filter in the browser.

The filters come from the post type itself: author (with "Mine" first), status, month, visibility, sticky, comment status, parent, every taxonomy, and every registered meta key with an `enum`. A taxonomy with more than 250 terms stays a column but offers no filter. Author and status can exclude as well as include.

### Large sites

The post lists read core's `/wp/v2/<rest_base>` route, which counts what matched, so totals are exact. A search, a taxonomy or meta filter, or a sort other than date or ID goes to ElasticPress (Enterprise Search on VIP) when ElasticPress can answer it, and falls back to MySQL when it fails. Above 100,000 posts, a list that ElasticPress can't serve offers only the date and ID sorts. See [Large sites in detail](#large-sites-in-detail).

### Registered meta becomes columns

A post type's own `register_post_meta()` keys become columns, sorts, filters and inline edits, and a taxonomy's `register_term_meta()` keys do the same on its term screen. A key qualifies when it is `single`, scalar, REST-visible, has a `label` (or a schema `title`) and is not protected. Meta columns are hidden by default, and a list takes at most 50. Inline edits check `edit_post_meta` per row and run the key's registered `sanitize_callback`.

```php
register_post_meta(
	'recipe',
	'prep_time',
	[
		'type'         => 'integer',
		'single'       => true,
		'show_in_rest' => true,
		'label'        => 'Prep time',
	]
);
```

### Classic columns still show

Columns other plugins add with `manage_{$post_type}_posts_columns` or `manage_edit-{$taxonomy}_columns` come across as hidden `legacy_*` fields. The plugin runs the same hooks core would, captures each cell, and sanitizes it with `wp_kses_post()`. These columns display only. They cannot be sorted, filtered or edited.

### Views that follow the editor

Layout, visible columns, sort, page size and density persist per user through core's `core/preferences` store, in the `admin-redesign/dataviews` scope. Page, search and filters live in the URL instead. A screen resolves its view in this order: URL parameter, the user's preference, the WordPress 7.1 `default_view`, then the built-in default.

Saved filter sets live in the `admin_redesign_saved_filters` user meta, keyed by post type, capped at 25 per post type per user. The server checks their operators against an allow-list on write and on read.

## Settings → Admin DataViews

The screen needs `manage_options` and shows one switch per screen, in three groups: Post types, Taxonomies and Admin screens. A screen with no stored value is on. Switching one off restores the classic screen, its menu item and the old URL, and drops the redirect.

![The Admin DataViews settings screen with a switch per post type, taxonomy and admin screen](docs/screenshots/settings.png)

## The way back to classic

A replaced screen redirects to its DataViews page, and `?classic=1` always wins. The redirect also stands down for a `POST`, for any request with a `page` parameter, and, on the term, Media, Plugins and Themes screens, for the parameters a classic operation or its result notice uses. The About pages, Authorize Application, the Privacy Policy Guide and All Settings work the other way round: core's own file still runs, POST handling, nonces and hooks included, and the boot page is drawn inside it, so a POST or a page without JavaScript simply is core's screen. The classic table shows a "Switch to the DataViews list" bar, and the command palette offers "Switch to the classic … table".

```text
/wp-admin/edit.php?classic=1
/wp-admin/edit.php?post_type=recipe&classic=1
/wp-admin/edit-tags.php?taxonomy=category&classic=1
/wp-admin/term.php?taxonomy=category&tag_ID=1&classic=1
/wp-admin/upload.php?classic=1
/wp-admin/media-new.php?classic=1
/wp-admin/post.php?post=123&action=edit&classic=1
/wp-admin/plugins.php?classic=1
/wp-admin/themes.php?classic=1
/wp-admin/about.php?classic=1
/wp-admin/options.php?classic=1
/wp-admin/import.php?classic=1
/wp-admin/theme-editor.php?classic=1
```

Boot support is feature-detected, never version-checked. On a WordPress build without the boot script module, the screens register nothing: no menu changes, no redirects. The REST routes and the setting still load.

## What a developer wires up

The post list, term and plugin icon filters are also constants on `\AdminRedesign\Filters`, so a typo fails loudly.

### Choosing which screens exist

Turn discovery off for a post type with `admin_redesign_auto_register`, or for a taxonomy with `admin_redesign_auto_register_taxonomy`. To change a discovered list's wording, menu parent or REST path, register it again on `admin_redesign_register_lists`. Registering a post type twice replaces its config.

```php
add_action(
	'admin_redesign_register_lists',
	function ( \AdminRedesign\ListRegistry $registry ): void {
		$registry->register(
			[
				'postType'             => 'recipe',
				'menuTitle'            => __( 'All recipes', 'my-plugin' ),
				'hideDefaultNewButton' => true,
			]
		);
	}
);
```

The list config takes `postType` (required), `pageSlug`, `menuTitle`, `pageTitle`, `menuParent`, `newUrl` and `hideDefaultNewButton`. Term screens use `admin_redesign_register_term_lists` with `taxonomy` and `menuParents` in place of the first and the menu parent. Registration also adds `post_type_supports( $type, 'admin-redesign' )`, so you can test for a list from anywhere.

### Adding a column

A new column takes two halves. Add the value to each row in PHP with `admin_redesign_shape_row`, then declare the field in JavaScript with `adminRedesign.fields`. Add keys to the row. Don't remove the ones the plugin ships, because the built-in fields read them by name.

```php
add_filter(
	'admin_redesign_shape_row',
	function ( array $row, WP_Post $post, string $post_type ): array {
		if ( 'recipe' === $post_type ) {
			$row['cookTime'] = (int) get_post_meta( $post->ID, 'cook_time', true );
		}
		return $row;
	},
	10,
	3
);
```

```js
import { addFilter } from '@wordpress/hooks';

addFilter( 'adminRedesign.fields', 'my-plugin/cook-time', ( fields, { postType } ) =>
	postType === 'recipe'
		? [
				...fields,
				{
					id: 'cookTime',
					type: 'integer',
					label: 'Cook time',
					getValue: ( { item } ) => item.cookTime ?? 0,
				},
		  ]
		: fields
);
```

To make it filterable, read your own request parameter in `admin_redesign_query_args` and narrow the `WP_Query` arguments. Writes go to core's REST route, so a value is editable when core can write it: registered meta through `meta`, anything else through a `register_rest_field()` with an `update_callback`.

A field (or action) registered for the post type with WordPress 7.2's `wp_register_entity_fields()` (or `wp_register_entity_actions()`) appears on the list with no code here: see [WordPress 7.2 entity fields and actions](#wordpress-72-entity-fields-and-actions).

### PHP filters

| Filter | Arguments | Use |
| --- | --- | --- |
| `admin_redesign_shape_row` | `$row, $post, $post_type` | Add keys to one post row. |
| `admin_redesign_query_args` | `$args, $request, $post_type` | Map your request parameters onto `WP_Query`. Fail closed. |
| `admin_redesign_ep_integrate` | `$integrate, $query_args, $request, $post_type` | Whether one list query goes to ElasticPress. Return true once your meta keys are indexed. |
| `admin_redesign_date_sort_only` | `$date_only, $post_type` | Whether a large list without ElasticPress offers only the date and ID sorts. |
| `admin_redesign_config` | `$config, $post_type` | The payload printed for the list app. It must be JSON-serializable and safe for the current user to see. |
| `admin_redesign_taxonomies` | `$taxonomies, $post_type` | Drop, relabel or add taxonomy fields. |
| `admin_redesign_meta_fields` | `$fields, $post_type` | Drop, relabel or make read-only the derived meta fields. An empty array switches them off. |
| `admin_redesign_meta_field_enabled` | `$enabled, $meta_key, $args, $post_type` | Opt one meta key in or out before fields are derived. |
| `admin_redesign_primary_image_field` | `$field_id, $post_type, $fields` | Use a meta image as every layout's media field. |
| `admin_redesign_term_shape_row` | `$row, $term, $taxonomy` | Add keys to one term row. |
| `admin_redesign_term_query_args` | `$args, $request, $taxonomy` | Map your request parameters onto `get_terms()`. |
| `admin_redesign_term_config` | `$config, $taxonomy` | The payload printed for a term screen. |
| `admin_redesign_term_meta_fields` | `$fields, $taxonomy` | The derived term meta fields. |
| `admin_redesign_term_meta_field_enabled` | `$enabled, $meta_key, $args, $taxonomy` | Opt one term meta key in or out. |
| `admin_redesign_plugin_icons` | `$icons, $plugins` | The icon URL per installed plugin on the Plugins screen. |
| `admin_redesign_legacy_columns` | `$enabled, $post_type` | Turn off classic column translation for post lists. |
| `admin_redesign_term_legacy_columns` | `$enabled, $taxonomy` | Turn off classic column translation for term screens. |
| `admin_redesign_load_all_block_assets` | `$load` | Stop loading every block's editor script in the split-view preview. |
| `admin_redesign_list_eager_editor_stack` | `$eager, $layout, $post_type` | Whether a list loads the block editor's preview assets on page load. By default only a list that opens on a layout with a preview does. |
| `admin_redesign_classic_chrome` | `$enabled` | Turn off the frame the plugin gives classic admin screens. |
| `admin_redesign_chrome_skin` | `$enabled` | Keep core's toolbar and admin menu instead of the design-system restyle. |
| `admin_redesign_version_badge` | `$enabled` | Turn off the floating version badge that replaces the hidden admin footer. |
| `admin_redesign_version_badge_items` | `$items` | The plain-text lines the version badge's tooltip lists. |

The discovery filters (`…_auto_register`, `…_auto_register_taxonomy`), `…_classic_chrome_excluded_screens`, `…_classic_chrome_plugin_screen` and `…_init_priority` are covered in the developer reference below.

### Reading the settings

| Card | Toggles | Stored key |
| --- | --- | --- |
| Post types | "Use DataViews for Posts", one per discovered post type | The post type slug, e.g. `recipe` |
| Taxonomies | One per discovered taxonomy | `taxonomy_{slug}` |
| Admin screens | Plugins, Themes, and the in-place screens (Dashboard, Updates, Settings, Tools, Users, About, Authorize Application, Policy Guide, All Settings, the term editor, …) | `plugins`, `themes`, and one key per screen, e.g. `about`, `authorize_application`, `privacy_policy_guide`, `all_settings`, `term_edit` |

All toggles live in one option, `admin_redesign_settings`, registered with `register_setting()` and exposed on `/wp/v2/settings`. Values are the strings `'1'` and `'0'`. Read them through the settings class:

```php
\AdminRedesign\Settings::is_enabled( 'recipe' );
\AdminRedesign\Settings::is_enabled( 'plugins' );
\AdminRedesign\Settings::is_enabled(
	\AdminRedesign\Settings::taxonomy_key( 'category' )
);
```

### Default views from WordPress 7.1

The post lists honour core's `get_entity_view_config_{$kind}_{$name}` filter. `default_view` sets the resting layout, sort, page size and visible fields, `default_layouts` merges over the layout registry, and `form` picks the quick-edit panel's fields and groups. Field ids this screen did not register are dropped. Term screens read the same configuration under the `taxonomy` kind, as `get_entity_view_config_taxonomy_{$taxonomy}`.

```php
add_filter(
	'get_entity_view_config_posttype_recipe',
	function ( WP_View_Config_Data $data ): WP_View_Config_Data {
		$data->merge(
			[
				'default_view' => [
					'type'   => 'list',
					'sort'   => [ 'field' => 'title', 'direction' => 'asc' ],
					'fields' => [ 'status', 'date' ],
				],
			],
			1 // The config schema version this patch was written against.
		);

		return $data;
	}
);
```

### JavaScript filters and SlotFills

Each screen has its own set of `@wordpress/hooks` filters. Each receives the current value and a context object with the screen's config.

| Screen | Filters |
| --- | --- |
| Post lists | `adminRedesign.fields`, `.actions`, `.layouts`, `.quickEditFields`, `.quickEditForm`, `.queryArgs` |
| Term screens | `adminRedesign.termFields`, `.termActions`, `.termsLayouts`, `.termFormFields`, `.termForm`, `.termQueryArgs` |
| Media Library | `adminRedesign.mediaFields`, `.mediaActions`, `.mediaLayouts`, `.mediaQuery`, `.mediaDetailsForm` |
| Plugins | `adminRedesign.pluginsFields`, `.pluginsActions`, `.pluginsLayouts` |
| Themes | `adminRedesign.themesFields`, `.themesActions`, `.themesLayouts` |

The post list layout registry ships `table`, `grid` and `list`, and a new entry is immediately valid as `?layout=`. Every screen also has a `HeaderActions` slot beside "Add new" and a `PageExtras` slot below the list: `adminRedesign.HeaderActions` on post lists, `adminRedesign.terms.HeaderActions` on term screens, and the `.plugins` and `.themes` pairs on those screens.

### REST routes

Post lists read core's own `/wp/v2/<rest_base>` route, extended through its `admin_redesign` param (see [REST API](#rest-api)), and write to it. The other routes sit under `admin-redesign/v1`, and the term route only answers for taxonomies in the registry. Term writes have no route here: they go to core.

The settings screens add the core options core keeps out of `/wp/v2/settings`, such as `home`, `default_role`, `gmt_offset` and most of Discussion and Media. Core leaves some of them out on purpose, so each keeps the rule the classic screen applies. See [Core settings on `/wp/v2/settings`](#core-settings-on-wpv2settings) for what is exposed, why core holds back, and the Trac tickets.

| Route | Method | Permission |
| --- | --- | --- |
| `/admin-dataviews/terms` | GET | The taxonomy's `manage_terms` |
| `/admin-dataviews/saved-filters` | GET, POST | The post type's `edit_posts` |
| `/admin-dataviews/saved-filters/{id}` | PUT, DELETE | The post type's `edit_posts` |
| `/admin-dataviews/plugins/update` | POST | `update_plugins` and an update is available |
| `/admin-dataviews/plugin-directory` | GET | `install_plugins` |
| `/admin-dataviews/plugin-directory/{slug}` | GET | `install_plugins` |
| `/admin-dataviews/theme-directory` | GET | `install_themes` |
| `/admin-dataviews/theme-directory/{slug}` | GET | `install_themes` |
| `/admin-dataviews/theme-directory/{slug}/install` | POST | `install_themes` |
| `/admin-dataviews/themes/activate` | POST | `switch_themes` and the theme is allowed on the site |
| `/admin-dataviews/themes/update` | POST | `update_themes` |
| `/admin-dataviews/themes/{stylesheet}` | DELETE | `delete_themes`, not active, not a parent theme |

### The toolbar and admin menu

The restyled toolbar and menu have their own switches: return `false` from `admin_redesign_chrome_skin` to keep core's, from `admin_redesign_classic_chrome` to leave classic screens unframed, and from `admin_redesign_version_badge` to drop the version badge. Below 783px core's mobile layout is untouched.

### Clearing remembered views

The plugin registers no WP-CLI commands. To clear one user's remembered views, remove the `admin-redesign/dataviews` key from their `persisted_preferences` user meta with `wp eval`. The browser keeps a copy in `localStorage` too, so clear site data as well.

## Developer reference

The sections below go deeper than the overview above: every field, action, filter, route and edge case, with the reasoning behind them.

- [Which post types get a list](#which-post-types-get-a-list)
- [Filters](#filters)
- [Large sites in detail](#large-sites-in-detail)
- [Hierarchical post types](#hierarchical-post-types)
- [The term screens](#the-term-screens)
- [Media Library reference](#media-library-reference)
- [Plugins screen reference](#plugins-screen-reference)
- [Themes screen reference](#themes-screen-reference)
- [PHP filter reference](#php-filter-reference)
- [Registered post meta](#registered-post-meta)
- [Legacy admin columns](#legacy-admin-columns)
- [Row actions](#row-actions)
- [Quick edit](#quick-edit)
- [Split view](#split-view)
- [WordPress 7.1 entity view configuration](#wordpress-71-entity-view-configuration)
- [WordPress 7.2 entity fields and actions](#wordpress-72-entity-fields-and-actions)
- [JavaScript hooks and SlotFills](#javascript-hooks-and-slotfills)
- [REST API](#rest-api)
- [View persistence](#view-persistence)
- [Saved filters](#saved-filters)
- [Settings screen](#settings-screen)
- [The `?classic=1` escape hatch](#the-classic1-escape-hatch)
- [Boot requirement and graceful no-op](#boot-requirement-and-graceful-no-op)
- [Classic chrome](#classic-chrome)
- [Version badge](#version-badge)
- [Toolbar and menu skin](#toolbar-and-menu-skin)
- [Plugin lifecycle hooks](#plugin-lifecycle-hooks)
- [Development](#development)

## Which post types get a list

**Every post type that has one already**, with no code. Discovery runs on `init` priority 20 —
late enough that post types registered at the conventional default priority already exist — and
takes any post type where all three of these hold:

| Property | Why it is required |
|---|---|
| `show_ui` | The site has decided editors may see this post type in wp-admin. Without it there is no classic list to replace, and adding a screen would overrule that decision. |
| `show_in_menu` | There is a menu to hang the submenu page under. `add_submenu_page()` under a parent that is not in the menu produces a page that exists at a URL and appears nowhere. A **string** value is honoured: the DataViews page goes into that page's submenu, where core put the classic list. |
| `show_in_rest` | The row actions and the quick-edit panel write through core's own `/wp/v2/{rest_base}` endpoints. Without REST the list would render and then 404 on every write. |

Built-in post types other than `post` and `page` are excluded. `attachment` is the Media Library,
`wp_block` is the Patterns screen, and `wp_template` / `wp_template_part` / `wp_navigation` /
`wp_global_styles` belong to the Site Editor — none of them lists at `edit.php`, so there is no
classic screen to replace and no menu item to repoint. It is an allow-list rather than a denylist
of `wp_*` names because core keeps adding them.

**Turning one off.** Two places, for two different reasons:

```php
// In code, for a post type that should never have a list on any environment.
add_filter(
    'admin_redesign_auto_register',
    function ( bool $eligible, WP_Post_Type $post_type_object ): bool {
        return 'deploy_log' === $post_type_object->name ? false : $eligible;
    },
    10,
    2
);
```

…or the per-post-type toggle on the [settings screen](#settings-screen), which is the one to
reach for when the decision is a site's rather than a project's — it is visible in the admin
instead of buried in a theme.

### Re-describing a discovered list

The registration action still fires, right after discovery. Registering a post type that is
already registered **replaces** its config, so this is how a discovered list gets different
wording, a different menu parent, or a different REST path — not a second entry:

```php
add_action(
    'admin_redesign_register_lists',
    function ( \AdminRedesign\ListRegistry $registry ): void {
        $registry->register(
            [
                'postType'             => 'recipe',
                'menuTitle'            => __( 'All recipes', 'my-plugin' ),
                // Recipes are created by the importer, not by hand.
                'hideDefaultNewButton' => true,
            ]
        );
    }
);
```

It is also the way to register a post type discovery skipped — though note that the three checks
above are requirements, not preferences: a list for a post type with no menu cannot be reached,
and one with no REST support cannot be written to.

Only `postType` is required. The full config:

| Key | Type | Default | Notes |
|---|---|---|---|
| `postType` | `string` | — | **Required.** Run through `sanitize_key()`. |
| `pageSlug` | `string` | `admin-redesign-{postType}` | The admin page slug. |
| `menuTitle` | `string` | the post type's `labels->all_items` | What the menu item reads. |
| `pageTitle` | `string` | the post type's `labels->name` | The page and document title. |
| `menuParent` | `string\|null` | `null` → the post type's own menu | e.g. `'tools.php'`. |
| `newUrl` | `string\|null` | `null` → core's `post-new.php` | The "Add new" destination. |
| `hideDefaultNewButton` | `bool` | `false` | Hide "Add new" entirely (e.g. items are only created by an importer). |

Registration also calls `add_post_type_support( $post_type, 'admin-redesign' )`, so
`post_type_supports()` is the cheap probe for "does this post type have a DataViews list" from
anywhere:

```php
if ( post_type_supports( 'recipe', 'admin-redesign' ) ) { /* … */ }
```

## Filters

Every filter is **server-side** and **derived**: nothing here is configured per post type, and
nothing is applied to the page of rows already fetched. A chip narrows the query, so the totals in
`X-WP-Total` are the totals of what matched.

| Filter | Values | Where they come from |
|---|---|---|
| **Author** | "Mine", then every other author | `get_users()` for the post type's own `edit_posts` capability, capped at 250 |
| **Status** | the site's registered statuses | `get_post_stati( [ 'show_in_admin_status_list' => true ] )` |
| **Date** | one entry per month with content | core's own months query, through core's own `pre_months_dropdown_query` / `months_dropdown_results` filters, cached for 12 hours per post type and dropped when a post lands in a new month; on a miss one request rebuilds under a short lock while the rest serve the last-good copy (a week-long copy; with both copies evicted or expired, every request still runs the query, as before), and a failed query caches nothing |
| **Visibility** | Public, Private, Password protected | fixed — `post_status` and `post_password` |
| **Sticky** | Sticky, Not sticky | `get_option( 'sticky_posts' )`. `post` only |
| **Comments** | Open, Closed | `comment_status`. Only on a post type that supports comments |
| **Parent** | one post's family | hierarchical post types only |
| *each taxonomy* | that taxonomy's terms | see [`…_taxonomies`](#admin_redesign_taxonomies) |
| *each meta key with a value set* | that key's `enum` | see [Registered post meta](#registered-post-meta) |

**Author is primary**, which means its chip is on screen rather than behind "Add filter", and its
first entry is **"Mine"** — the classic list's own affordance, in the place an editor reaches for
it. "Mine" carries the current user's ID as its value rather than a `mine` sentinel: the query
layer takes author IDs, and a saved filter set or a shared URL holding `mine` would silently mean
somebody else the moment it left the actor's browser.

The author list is capped for the same reason the taxonomy term list is — a site with four thousand
contributors cannot serialize them all into a script tag — but "Mine" is added first and
unconditionally, so the filter is never empty. A post type whose custom capabilities are granted
per user rather than through a role also ships only "Mine"; the
[config filter](#admin_redesign_config) is where a site supplies its own list.

### Excluding

`Author` and `Status` offer **Excludes** as well as **Includes**. The operator is part of the
request parameter's NAME rather than a parameter of its own — `author` maps onto `author__in`,
`authorExclude` onto `author__not_in` — so there is no operator left over for the endpoint to
receive and silently ignore, and the URL says what it does without a second key to read alongside
it.

Excluding a status subtracts from the default scope rather than replacing it: "not draft" is the
ordinary list minus drafts, and it never reaches into the trash to widen what the actor was looking
at.

### Filters fail closed

A filter that was asked for and parses to nothing narrows to nothing. `?dateMonth=nonsense` returns
an empty list, not the whole list — a filter that silently stops filtering shows the editor
everything while the chip still says otherwise, which is the worse failure.

### Coming in from the classic list

`ScreenManager`'s redirect carries `post_status`, `author` and `m` across, and the URL codec
recognizes all three, so a bookmark of the classic list's "Drafts" link, its "Mine" link or its
month dropdown lands on the same subset here. `m` needs no translating: this screen's `dateMonth`
filter uses the same `YYYYMM` values.

## Large sites in detail

The list is built to stay fast on a site with millions of posts, where any query that reads or
sorts every matching row runs past the database's time limit and comes back empty.

- **Core counts the matches.** The list reads core's `/wp/v2/<rest_base>` route, which counts
  what matched (`SQL_CALC_FOUND_ROWS`) for `X-WP-Total`. Routed to Enterprise Search, the count
  comes from Elasticsearch instead. On a very large site, a filtered list that stays on MySQL pays
  for that count.
- **Enterprise Search for search, filters and sorts.** A search, a taxonomy filter, a meta filter
  or a sort other than date or ID sets `ep_integrate` when ElasticPress can answer the query: its
  Protected Content feature is active (stock ElasticPress indexes `publish` only and skips
  password-protected posts, which an editor's list must show), the post type, every queried status
  and every filtered taxonomy are indexed (a taxonomy that is neither public nor publicly queryable
  is not, unless `ep_sync_taxonomies` adds it), the user can edit other people's and private posts
  (ElasticPress ignores `perm`), and every argument is one ElasticPress translates. Meta filters
  and meta sorts stay on MySQL by default, because which meta keys are indexed is a per-site
  decision. Override any of it with
  [`…_ep_integrate`](#admin_redesign_ep_integrate). A routed query also sets
  `ep_skip_search_exclusion`, so posts marked "Exclude from search results" still list; asks for
  an exact hit count (`track_total_hits`, which stock ElasticPress leaves at Elasticsearch's
  10,000 cap). When ElasticPress fails, the query falls back to MySQL.
- **Without Enterprise Search, core's query.** A list ElasticPress does not answer runs the
  ordinary `WP_Query`, so on a very large site a filtered or searched list
  runs at core's speed. Date sorts break ties on the ID, so paging never skips or repeats a row.
- **Fewer sorts on a large list.** Above 100,000 posts a list offers only the sorts an index can
  serve. Without Enterprise Search that is date and ID, because every other sort makes MySQL read
  and sort the whole list; change it with
  [`…_date_sort_only`](#admin_redesign_date_sort_only). With Enterprise Search it adds
  title, modified and menu order, and leaves out author and meta sorts, which ElasticPress does
  not translate.

## Hierarchical post types

A hierarchical post type's table draws its **tree**, the way the classic pages table did: children
under their parent, one em dash of indent per level of depth.

The shape is core's own (`WP_Posts_List_Table::_display_rows_hierarchical()`): the endpoint reads
every matching row as `id => parent`, assembles the tree in PHP, flattens it depth-first, and slices
the requested page out of the flattened run. **Pagination counts rows**, not top-level items, so
"20 of 312" means the same thing it means in every other view on this screen, and a page boundary
that falls in the middle of a branch picks that branch back up at the depth it left off.

Three divergences from core, all deliberate:

- **The sort orders siblings** rather than being replaced by `menu_order title`. A tree sorted by
  title is the tree with each parent's children alphabetical, which is what core's own `page` view
  configuration asks for when it pairs `showLevels: true` with `sort: title asc` — and it keeps
  the sort control honest, because every sort still visibly reorders the list.
- **Filtering keeps the tree.** A row whose parent did not match is promoted to the top level
  rather than dropped or indented under a parent that is not on screen, so what comes back is the
  hierarchy of the rows that matched. Core appends such rows after everything else.
- **The tree is capped** at 5,000 rows. It has to be whole to be sliced, so this is the one place
  the screen reads more rows than it shows; above the cap the list falls back to the flat query.

### When the tree is drawn

Three conditions, and each one is a thing the tree cannot survive:

1. The post type is hierarchical.
2. The layout draws levels — the table. DataViews renders a row's depth in the primary cell, and
   only the table has one. A layout opts in with `showsLevels: true` in
   [the layout registry](#adminredesignlayouts).
3. There is no search. A set of matches is not a branch: nearly every row in it would be drawn at
   the top level, and the indentation would communicate nothing. The classic table flattens on
   search for the same reason.

Beyond that it is a view property, `showLevels`, which
[the entity view configuration](#wordpress-71-entity-view-configuration) seeds — core's `page`
config sets it — and which DataViews turns off whenever the actor changes the sort. That default is
the classic table's, but in DataViews it is one-way: nothing in its UI turns it back on. **Sorting
by `Order`** — the `menu_order` column, registered on hierarchical post types for exactly this
reason — brings the tree back, and is also the sort a hierarchical post type opens in when nothing
else has an opinion. The choice persists per user, like every other view preference.

### The `Parent` column

A hierarchical post type also gets a `Parent` column whose value is a button: clicking a parent's
name narrows the list to that post **and its direct children**, which is the useful shape when an
editor wants to see the group a page heads. It composes with the tree rather than replacing it —
the parent comes back at the top level with its children indented under it.

## The term screens

Replaces **`edit-tags.php`** — the term table AND the add-term form beside it — with a DataViews
screen per taxonomy.

The screen **opens split**: a narrow list of terms on the left, the selected term's form filling the
pane on the right. That is the shape `edit-tags.php` has always had, and it is the reason term
management can feel quick in a way post management cannot — a term is four fields, so editing one
should not cost a navigation or a modal. Click down the list and you edit term after term with the
form never leaving the screen. "Add new" puts a create form in the same pane and selects the term it
made.

The **table layout** is the other half, for when the question is about the whole taxonomy rather
than one term: which of these has no posts, which slug is wrong, sort by count. A full-width table
has nowhere to put a form, so there the row's **Edit** action opens the same form in a drawer
instead. One form component, two surfaces.

### Which taxonomies get a screen

Discovered, not configured, on the same terms as the post lists. A taxonomy needs:

| Condition | Why |
|---|---|
| `show_ui` | The site has decided editors may manage these terms. Without it there is no `edit-tags.php` screen to replace. |
| `show_in_menu` | There is a menu item to repoint. A page registered under a parent that is not in the menu exists at a URL and appears nowhere. |
| `show_in_rest` | Every write — create, rename, reparent, delete — goes through core's own `/wp/v2/{rest_base}` term endpoints. |
| at least one UI-visible post type | Somewhere to hang. This is what excludes the taxonomies plugins register for their own non-post objects. |

`link_category` is excluded outright: it belongs to the Link Manager, whose menu does not exist on a
normal install, and every column these screens draw is about posts.

Filter the decision when it belongs in code:

```php
add_filter(
	'admin_redesign_auto_register_taxonomy',
	function ( bool $eligible, WP_Taxonomy $taxonomy ): bool {
		return 'wp_pattern_category' === $taxonomy->name ? false : $eligible;
	},
	10,
	2
);
```

Or re-describe a discovered screen — same contract as the post lists, and registering a taxonomy
that is already registered replaces its config rather than duplicating it:

```php
add_action(
	'admin_redesign_register_term_lists',
	function ( \AdminRedesign\TermListRegistry $registry ): void {
		$registry->register(
			[
				'taxonomy'    => 'ingredient',
				'menuTitle'   => __( 'Ingredients', 'my-plugin' ),
				'menuParents' => [ 'edit.php?post_type=recipe' ],
			]
		);
	}
);
```

| Key | Default |
|---|---|
| `taxonomy` | *required* |
| `menuTitle` | the taxonomy's `labels->menu_name` |
| `pageTitle` | the taxonomy's `labels->name` |
| `pageSlug` | `admin-redesign-terms-{taxonomy}` |
| `menuParents` | every menu the taxonomy's own item appears under |
| `restPath` | `/admin-redesign/v1/admin-dataviews/terms` |
| `newUrl` | `null` — "Add new" opens the form in place. Set it to send the button somewhere else. |
| `hideDefaultNewButton` | `false` |

### One screen, several menus

Core adds a taxonomy's term item under **every** UI-visible post type it is attached to, so a shared
`topic` taxonomy appears under both Posts and Pages. The screen registers itself under each of them
and repoints each item, rather than claiming the first and leaving the others on the classic table.

That needs one thing core will not do on its own. `wp-admin/menu-header.php` applies the
`parent_file` filter and then immediately calls `get_admin_page_parent()`, which recomputes the
global and discards the filtered value; its fallback walks `$submenu` in key order and returns the
first parent whose items include the current `page` slug. For a page under two parents that is always
whichever came first — so clicking "Topics" under Pages would open the **Posts** menu. The screen
manager reorders `$submenu`'s keys so the parent the request came through is first, which makes
core's own resolution land on the right one and is invisible everywhere else: `_wp_menu_output()`
iterates `$menu` for display order and only looks items up in `$submenu` by key.

### Fields

| Field | Sortable | Filterable | Notes |
|---|---|---|---|
| `name` | yes | — | The title field. Inline-editable in the table; links to `term.php`. Searchable. |
| `description` | yes | — | The table's description field, rendered under the name and clamped to two lines. Not searchable: `get_terms()` matches name and slug only. |
| `slug` | yes | — | Searchable. The split layout's description field. |
| `count` | yes | — | Links to the post list already filtered to the term, by slug. A zero is not a link. |
| `parent` | — | — | Hierarchical taxonomies only. Shows the parent's name; click it to see that parent's children. |
| `parentOf` | — | `is` | Filter-only, hierarchical only. The parent picker, plus **Top level** — which is a real answer, not a UI convenience: the server reads a `parent` of `0` exactly that way. Absent above the 250-term element cap. |
| `id` | yes | — | Hidden by default. |
| `meta_*` | some | some | One per registered term meta key, hidden by default — see [Registered term meta](#registered-term-meta). |
| `legacy_*` | — | — | One per discovered classic column — see [Legacy admin columns](#legacy-admin-columns). |

`parent` is deliberately not sortable even though `WP_Term_Query` can order by it: that orders by the
parent's numeric ID, which groups siblings in the order their parents happened to be created and
looks like a hierarchy without being one.

### Actions

The form itself carries a **Delete**, on the leading edge of its footer — the length of the footer
away from Save, because the one irreversible action on the screen should not be a slip away from the
one an actor presses without looking. It opens the same confirmation the row action does, and it is
absent for the same two reasons: no `delete_terms`, or the taxonomy's default term.

| Action | Bulk | Notes |
|---|---|---|
| Edit | — | Opens the form. Absent in the split layout, where selecting the row *is* the edit. |
| Open term editor | — | `term.php`, with the way back on it. |
| View archive | — | The term archive. Absent when the taxonomy is not publicly queryable. |
| Copy link | — | Needs a secure context. |
| Delete | yes | **There is no trash.** Terms have none — core's REST controller refuses a delete without `force=true` — so the confirmation says what it means, counts the items that will lose the term, and says that children move up to the deleted term's own parent. The taxonomy's default term is not offered at all, because `wp_delete_term()` refuses it. |

### The way back from a single term

`term.php` is a dead end in core: it prints its "Go to Categories" link only inside the notice that
follows a save, so an editor who opened a term to read its description has nothing to click.

The row's name link carries the list's own URL in an `admin_redesign_return` arg, and the plugin prints it
back as a link above the edit form — on arrival, not only after a save. So "back" returns to the
page, search, sort and filter that were left rather than to the top of the list. The arg survives a
save without any help: `edit-tags.php` redirects to `wp_get_referer()`, which is the `term.php` URL
the arg is already on.

The value is validated before it is printed: it has to pass `wp_validate_redirect()` and its own
`page` arg has to be this taxonomy's term screen. Anything else falls back to the screen's base URL,
which is still a better answer than nothing.

On the boot term editor the link is the header's "All Categories" button (the taxonomy's `all_items` label), with the same validation. The classic screen keeps the link above its form.

### The single term editor

`term.php` is a boot page rendered in place, drawn by the term screens' own page in an edit mode
(`TermEditScreen`, `term-editor.jsx`). It takes a term whose taxonomy has a term screen that is
switched on, for a user who may `edit_term` it. Anything else, a POST, and `?classic=1` get core's
screen. It has its own switch under Settings → Admin DataViews.

The form is the split view's (`useTermForm()` and `TermFormBody` in `term-form.jsx`): name, slug,
parent, description and the registered meta, saved to `/wp/v2/{rest_base}/{id}`. Everything plugins
print on the classic screen is printed too, as core prints it, inside core's own `edittag` form:

| Hook | Where it lands |
| --- | --- |
| `{$taxonomy}_term_edit_form_tag` | On the form tag |
| `{$taxonomy}_term_edit_form_top` | Sections, split at its headings |
| `{$taxonomy}_edit_form_fields` | One "More fields" section, its rows as fields |
| `{$taxonomy}_edit_form` | Sections, split at its headings. A classic meta box that opens with its title becomes a section under that title. |
| `{$taxonomy}_pre_edit_form` and the deprecated `edit_category_form_fields` family | Printed where core prints them |

The page moves that form in rather than copying it, so scripts bound to it keep working, and
`admin_enqueue_scripts( 'term.php' )`, `load-term.php` and `admin_notices` run as on the classic
screen. One Save does both writes: the form over REST, then, when a plugin field changed, the plugin
form to `edit-tags.php` with core's `editedtag` action and nonce. Core runs `wp_update_term()`, the
`edit_term` and `edited_{$taxonomy}` callbacks save their fields, and the redirect comes back here
with core's message as a snackbar. The submission goes through `requestSubmit()`, so plugin `submit`
handlers run first: ACF checks its required fields there and shows what is missing in place.

Core's own `#name`, `#slug`, `#parent` and `#description` are in the plugin form too, hidden, and
kept in step with the page's form both ways, because plugin scripts read and write them by id.
Yoast SEO's analysis reads them (and reruns on their `input` events), its snippet editor writes the slug, and it
moves its description editor into core's description row, where it stays hidden: the description is
edited in the form.

### Writes go to core

There is no term write route in this plugin. `/wp/v2/{rest_base}` is fully writable for terms —
create, update, delete, with core's own capability checks, slug uniqueness and `sanitize_term()`
behind it — so reimplementing any of it would be a second place for the taxonomy's rules to live,
and only one of the two could be right. The read is ours, for the same reason the post list's is: a
row needs a resolved parent name, an edit URL and a link to the posts behind its count.

### Registered term meta

A taxonomy's own `register_term_meta` keys become columns, filters, numeric sorts and inline edits,
on exactly the same terms as [registered post meta](#registered-post-meta) — the eligibility rule,
the label gate, the subtypes and the element lists are literally the same code
(`Providers\MetaSchema`), so a key called `brand_colour` gets a swatch whichever object holds it.

```php
register_term_meta(
	'topic',
	'brand_colour',
	[
		'type'         => 'string',
		'single'       => true,
		'show_in_rest' => true,
		'label'        => 'Brand colour',
	]
);
```

That is the whole opt-in. `Providers\TermMetaProvider` reads exactly the meta core's REST **term**
controller would expose for the taxonomy, by the same merge core does — keys registered for every
term first, then the taxonomy's own on top.

Three things differ from the post side, and each is about a term rather than a preference:

- **Writes go to core**, like every other write on these screens. `/wp/v2/{rest_base}/{id}` already
  takes a nested `meta` object and runs each key's registered `sanitize_callback` and `auth_callback`
  through `WP_REST_Term_Meta_Fields`. So this provider reads, filters and sorts, and never writes —
  there is no term field endpoint to reimplement any of that in.
- **The sort joins a derived table**, not `wp_termmeta`. A key registered `single` can still have
  several rows (`add_term_meta()` does not care what `register_term_meta()` promised), and a plain
  join would return the term once per row. On the post side `MetaProvider` collapses that with a
  `groupby` clause — but `WP_Term_Query`'s `terms_clauses` filter **has no `groupby` piece**, and
  `DISTINCT` is not the substitute it looks like, because MySQL then refuses an `ORDER BY` over a
  column that is not in the SELECT list. Grouping inside the join gets one row per term with
  neither. It is still a `LEFT` join for the reason the post side's is: a term that never had the
  key written must sort last, not vanish.
- **Editability is per row**, published as `metaEditable` — `edit_term_meta` maps through
  `edit_term` on the individual term AND the key's own `auth_callback`, so the answer genuinely
  varies down a column. A key this actor cannot write renders as plain text in the table and is left
  out of the form entirely.

Everything else is the post side's behaviour: derived fields are available but **hidden by default**
(a taxonomy with a dozen keys must not open as a dozen-column table), a boolean is filterable but not
sortable, an attachment is neither but gets a thumbnail and a media picker in the form, and a key
with no `enum` is a column rather than a filter because there is nothing to pick from.

Two filters shape the derived set, mirroring the post side's pair:

```php
// Drop a key, relabel one, supply an element list its schema did not declare, or turn one read-only.
add_filter(
	'admin_redesign_term_meta_fields',
	function ( array $fields, string $taxonomy ): array {
		unset( $fields['meta_internal_checksum'] );

		return $fields;
	},
	10,
	2
);

// Or claim a key the default rule skipped, before anything is derived.
add_filter(
	'admin_redesign_term_meta_field_enabled',
	function ( bool $enabled, string $meta_key, array $args, string $taxonomy ): bool {
		return '_brand_logo_id' === $meta_key ? true : $enabled;
	},
	10,
	4
);
```

Note the two the default rule skips, and why: a key with **no `label`** (registering meta for REST is
a decision about the API; giving it a label is a decision that a person should read it) and a
**protected** one (a leading underscore is WordPress's own marker for "internal", and
`is_protected_meta( $key, 'term' )` is the function that knows it).

## Media Library reference

**Media → Library.** Replaces `upload.php`, and repoints the native "Library" submenu item at it.
"Add Media File" and a file's edit screen are boot pages of their own, rendered in place: see
[Add Media File and Edit Media](#add-media-file-and-edit-media). Gated by `upload_files`.

Reads and writes go to core's `/wp/v2/media` through `@wordpress/core-data`. Search, sort and every
filter are query arguments, so totals are exact at any library size.

The library loads in batches of the view's page size (48 by default) rather than pages. The next
batch is requested when the end of the list comes within 200px of the bottom of the screen, once the
grid has settled on its column count, and a "Load more" button does the same from the keyboard. Each batch is its own cached request. Changing the
search, a filter or the sort starts again from the first batch. The number of batches loaded and the
scroll offset are kept in `sessionStorage` against the current query, and restored only on a back,
forward or reload navigation; arriving from the menu starts at the top. Everything loaded stays in
the DOM, so a session that scrolls through many thousands of files will grow heavy.

The first batch is preloaded into the page, so the first tiles don't wait on a REST request. The
server resolves the page size and sort the way the app does: from the URL, then the remembered view,
then the defaults. A search or a filter in the URL isn't preloaded and is fetched as usual, and so is
a query changed through `adminRedesign.mediaQuery`.

Grid thumbnails are fetched at the size the tile is drawn at. DataViews asks every grid tile for a
900px image whatever its size, which made core's thumbnail fetch the `large` size for a 140px tile.
The screen asks for the smallest registered size that covers the square tile at the screen's pixel
density: `medium` on a standard screen, `medium_large` on a 2x one.

### Fields and actions come from core

WordPress 7.2 registers the attachment's fields and actions in its entity registries
(`/wp/v2/entity-fields` and `/wp/v2/entity-actions`). The screen reads both, so the thumbnail, title,
alt text, caption, description, file name, file type, file size, dimensions, author, dates and
"Attached to" are core's own cells and form controls, and a field or action another plugin registers
for attachments appears without code here. A registered field is known to the details form but not
placed in it; `adminRedesign.mediaDetailsForm` places it.

The screen adds what the registry lacks:

| Field | What it is |
| --- | --- |
| Format | A column with the file's extension in capitals (`JPG`, `PDF`), in place of the MIME type in the table's default columns. |
| Type | A filter over core's six groups from `get_post_mime_types()`: images, audio, video, documents, spreadsheets, archives. Always in the filter bar. |
| Attachment | A filter: attached to a post, or unattached. |
| One per taxonomy | A taxonomy registered on attachments with `show_ui` and `show_in_rest` becomes a column, a filter and a form control. Core registers none. |
| One per meta key | A labelled, REST-visible `register_post_meta( 'attachment', … )` key becomes a control in the details form, by the same rules as [registered post meta](#registered-post-meta). |

Sorting is offered for date, title, date modified and author, which is what the REST route can order
by. File size, dimensions and file type have no `orderby` there.

All media, Mine and Unattached are the views row under the title, the same row the post lists
have. Each one sets the author and attachment filters and leaves the rest of the view alone, so it
shows in the filter bar and in the URL like any other filter.

The screen follows the admin color scheme. On a fully dark scheme (Night, Slate) both panels take
the scheme's surface, and dialogs and popovers, which `@wordpress/components` paints white whatever
the tokens say, take its raised surface; that last part is in the shared stylesheet, so it applies to
every boot screen's dialogs. Moving to the screen from another boot page uses the shared frame
transition, and the details panel does not play its own entrance when the page arrives with it open.

In the grid a video draws its first frame (`preload="metadata"`, so the file is not downloaded) and
plays muted while hovered. A file that is not an image but has a generated preview, such as a PDF on
a server with Imagick, draws that preview with its format as a badge. In the table, "Attached to" links
to the post.

Row actions are Copy URL, Download, Edit (the file's own screen, where the image editor is), View
and Delete permanently, plus any registered action. Attach to a post, Detach and Add to a taxonomy
work on a selection as well as on one file. Add to a taxonomy only adds terms; removing one is done
on the file, in the details panel. Core's trash and restore actions are left out:
attachments are only trashed where `MEDIA_TRASH` is defined, and the screen lists the library, not
its trash.

### The details panel

Clicking a file shows it in a panel beside the library; the toggle in the header closes the panel,
and the choice is remembered per user. A click also ticks the file, and unticking it closes it, so
the open file is always a ticked one and the bulk actions are there for it. The open file is kept in a
small store outside the DataViews tree, because DataViews re-renders every tile whenever its selection
changes and a click should not wait for that: the panel fills at once, the tick follows as a
transition, and the stylesheet draws the checkbox as ticked in between. Edits are made in core's entity store and saved 800ms after the
last change, and at once when another file is selected. Below 820px of width the panel lies over the
library instead of beside it.

`DetailsExtras` is a slot at the end of the panel that receives the selected attachment as
`fillProps.item`:

```jsx
import { DetailsExtrasFill } from '…/admin-pages/admin-redesign-media/slots';

const Usage = () => (
	<DetailsExtrasFill>{ ( { item } ) => <UsedIn attachmentId={ item.id } /> }</DetailsExtrasFill>
);
```

### Uploads

Files go through `@wordpress/upload-media`, the block editor's upload queue. The page asks for
cross-origin isolation with `wp_send_document_isolation_policy_header()`, which core only sends for
its own media screens. Where the browser honours it and
`wp_is_client_side_media_processing_enabled()` is true, the original is scaled to the big-image
threshold, HEIC is converted and every registered image size is generated in the browser, then
sideloaded and finalized. Everywhere else the same files are posted to `/wp/v2/media` and the server
does that work.

A file still uploading can be cancelled from the list under the header's upload button, and a failed
one retried or dismissed. Pausing and resuming are not offered: the queue's actions for them are
private.

## Add Media File and Edit Media

Both take over their classic file on `load-{file}`, after every other callback, and print between
core's admin header and footer (`AbstractInPlaceScreen`). The screen id, `admin_enqueue_scripts` for
`media-new.php` or `post.php`, `admin_notices` and every `load-*` callback are what a plugin written
for the classic screen expects. Each has its own switch in Settings → Admin DataViews.

### Add Media File

`MediaNewScreen`, on `media-new.php`. Uploads go through the Media Library's queue
(`use-uploads.jsx`), so `maxUploadFileSize` and the allowed MIME types come from the same settings,
and a file of a type the site refuses is turned away before it is sent, with core's message. Core
already isolates this screen for client-side processing (`wp_set_up_cross_origin_isolation()` knows
its screen id), so images are processed in the browser where the browser supports it.

Output of `pre-upload-ui`, `pre-plupload-upload-ui`, `post-plupload-upload-ui` and `post-upload-ui`
is captured and moved in under the drop area. Core's own `media_upload_flash_bypass` is left out: the
page links to the browser uploader itself. Fields a plugin prints there are shown but not sent: core's
plupload uploader does not send them either, only its own parameters.

The classic screen keeps:

| Request | Why |
| --- | --- |
| A POST | The browser uploader posts its file to `media-new.php`. |
| `browser-uploader` | The browser uploader itself. |
| `post_id` | Uploads attached to a post, a path older plugins still link to. |
| No upload space left | Multisite's quota message replaces the uploader. |

### Edit Media

`AttachmentEditScreen`, on `post.php?post={id}&action=edit` for an attachment. The large panel shows
the file; the details panel holds the Media Library's details form (`buildForm()` from
`details-panel.jsx`), the same fields and the same `adminRedesign.mediaDetailsForm` filter.

Everything a plugin adds to the classic screen is printed inside a form that posts to `post.php` the
way the classic form does (`action=editpost` and core's nonce), then moved into the details panel:

- `attachment_fields_to_edit`, as `get_compat_media_markup()` prints it for the classic screen.
- Every meta box registered for attachments, core's included, but the Save box. They are registered
  before the header, as on the classic screen, by `register_and_do_post_meta_boxes()`, so a plugin's
  `add_meta_boxes` callback and the assets it enqueues there still run. A box keeps its id and its
  `.inside`. A box the editor has hidden in Screen Options is still in the form, so its fields are
  still posted: the Discussion box is hidden by default, and leaving its checkboxes out would close
  comments on save.
- Output of `post_edit_form_tag`, `edit_form_top`, `edit_form_after_title`, `edit_form_after_editor`
  and `edit_form_advanced`, as one more section when it prints anything visible.

Update saves the form's fields over REST first, then, when a plugin field has changed, submits the
classic form, which runs `attachment_fields_to_save`, `edit_attachment` and `save_post` and comes
back with core's "Media file updated." When only the form's own fields changed, nothing is reloaded.
An audio or video file's Featured image box opens core's media modal, which is loaded for it.

The image editor is `@wordpress/image-editor`'s canvas. Saving goes to core's `image-editor` ajax
handler (`do=save`, with the edit as its history of flips, rotations and a crop in pixels), not to
`/wp/v2/media/{id}/edit`, which writes a new attachment: on this screen editing the file should edit
it. The handler keeps the original, so Restore original (`do=restore`) appears once a file has been
edited, and Scale (`do=scale`) makes an image smaller, never larger. The edit applies to every size.
Rotation is in quarter turns: the crop after a rotation is measured against the rotated image, whose
size for any other angle is the server's to work out. `?image-editor`, which opens the classic
screen's editor, opens this one.

The classic screen keeps a POST, `?classic=1`, another post type, a file in the trash, a file whose
post lock another editor holds (core shows its takeover dialog), and any request where a plugin
replaces the editor through `replace_editor`. This screen does not take a post lock itself: it has
no heartbeat to keep one alive.

## Plugins screen reference

**Plugins → Installed Plugins.** Replaces the `plugins.php` list table with a DataViews table, and
repoints the native "Installed Plugins" submenu item at it.

**Table only.** The table answers "which of these needs an update" as well as "where is Akismet" —
a row's icon and name are recognizable at a glance without a grid's larger cards, so there is no
built-in grid layout here (unlike the post list and Themes screens). A third party can still add one
through [`adminRedesign.pluginsLayouts`](#adminredesignlayouts).

Rows come from core's own `/wp/v2/plugins` through `@wordpress/core-data`'s `root`/`plugin` entity —
there is no REST controller of our own for reads. That collection is **unpaginated** (core declares
the entity `supportsPagination: false`), so the whole set arrives at once and DataViews'
`filterSortAndPaginate` does search, filtering, sorting and pagination in the browser. Every field is
therefore genuinely sortable, which is the opposite of the post list's situation.

Row ids are the **extension-less plugin path** (`akismet/akismet`), because that is what core puts in
a response's `plugin` property (`substr( $file, 0, -4 )`). Every map in the config payload is keyed
the same way.

### Fields

| Field | Notes |
|---|---|
| `icon` | The table's `mediaField`. Resolved as described in [Plugin icons](#plugin-icons); an **initials tile** when there is none — deterministic `oklch()` tint derived from the name, so a vendored plugin has a stable recognizable mark instead of a grey rectangle. |
| `name` | The row's identity. Links to `plugin_uri`. Never hideable; searchable. |
| `description` | The table's secondary line, under the plugin's name. Searchable — "the caching one" is how people look for a plugin they cannot name. |
| `author` | Links to `author_uri`. |
| `version` | Carries an **"Update to X"** badge when the `update_plugins` transient reports one. |
| `status` | `active` / `inactive` / `network-active`. The primary filter. `network-active` is only offered on multisite. |
| `requires_wp`, `requires_php` | Hidden by default — they matter when a plugin won't activate, and never otherwise. |

> **Note:** the description is deliberately read from `description.raw`, not `description.rendered`.
> `_get_plugin_data_markup_translate()` **appends `<cite>By {Author}.</cite>` to the Description** when
> it marks it up, which is right for core's table (no author column) and wrong here (there is one). It
> also means this screen renders no untrusted HTML at all.

### Plugin icons

`/wp/v2/plugins` carries no icon, so `PluginIcons::all()` resolves one server-side, first match
wins:

1. The [`admin_redesign_plugin_icons`](#admin_redesign_plugin_icons) filter.
2. api.wordpress.org's icon, from the `update_plugins` transient's `response` **and** `no_update`
   entries.
3. A file in the plugin's own folder: `assets/icon.svg`, `assets/icon-256x256.png` or
   `assets/icon-128x128.png` — wp.org's asset names. **This is the way to give any plugin an icon:
   drop the file in, no code.**

### Actions

| Action | Bulk | Shown when | Writes through |
|---|---|---|---|
| `activate` | **yes** | `activate_plugins` and the row is `inactive` | core-data `saveEntityRecord`, i.e. `/wp/v2/plugins`'s `status` |
| `deactivate` | **yes** | `activate_plugins` and the row is `active` | same |
| `update` | no | `update_plugins` and an update is available | **our own** `POST /admin-dataviews/plugins/update` |
| `delete` | **yes** | `delete_plugins` and the row is `inactive` | core-data `deleteEntityRecord` |
| one per row link | no | that plugin contributed a link of that label | navigates |

- **`network-active` rows are excluded from `deactivate`**: `/wp/v2/plugins` refuses that transition, so
  offering it would be an action guaranteed to 400.
- **`delete` is inactive-only** because core's endpoint returns a 400 for an active plugin. If a row's
  status turns out to be stale, that 400's own message is surfaced verbatim rather than replaced by a
  count.
- **`update` is not bulk in v1.** A bulk update is a series of downloads and filesystem writes behind
  one click with no way to stop it partway. Its modal shows a spinner for the whole request, because a
  slow operation with no visible response is one somebody triggers twice.
- **Row links** ("Settings", "Docs") come from running the real `plugin_action_links` and
  `plugin_action_links_{$file}` filters server-side against an **empty** base array and parsing the
  resulting anchors into `{ label, url }`. An empty base is what makes core's own
  activate/deactivate/delete absent without an exclusion list to maintain — core adds those to
  `$actions` before applying the filter, so nothing that hooks it is entitled to assume a base.
  Anchors with no usable `href` (`#`, a fragment, `javascript:`), `thickbox` /
  `open-plugin-details-modal` triggers, and icon-only links are dropped: on this screen they would be
  menu items that do nothing. One action is created per distinct label across the whole install,
  because DataViews takes one action list for the screen and asks each action whether it is eligible
  for a row.

## Themes screen reference

**Appearance → Themes.** Replaces the `themes.php` grid, and repoints the native "Themes" submenu
item at it.

Grid by default and grid-forward: a theme *is* its screenshot. Reads come from core's `root`/`theme`
entity, also unpaginated, also filtered and sorted in the browser. Row ids are stylesheets.

**Every write is ours,** because `/wp/v2/themes` registers **readable routes only** — there is no
theme equivalent of the plugins controller's `status` write. Core's own theme operations are a plain
GET on `themes.php` for activation and two `admin-ajax.php` handlers for update and delete.

### Fields

| Field | Notes |
|---|---|
| `screenshot` | The grid's `mediaField`; an initials tile when the theme ships no `screenshot.png`. |
| `name` | The row's identity. Links to `theme_uri`. |
| `description` | The card body. |
| `author` | Links to `author_uri`. |
| `version` | Carries an **"Update to X"** badge from the `update_themes` transient. |
| `status` | `active` / `inactive`. The primary filter. |
| `is_block_theme` | Labelled **Editing**, with values *Site Editor* / *Customizer* — that is the question it answers, and which of the two a theme uses is the practical difference between them. Filterable. |
| `requires_wp`, `requires_php` | Hidden by default. |

`/wp/v2/themes` sends `name`, `description`, `author` and `tags` as `{ raw, rendered }` pairs, because
a theme header may legitimately contain markup. The cells render the plain form.

**The active theme is pinned first** in the default view — a client-side pass over the current page,
not a sort field, because "this one first, then alphabetically" is not a sort any single field
expresses. It stands down as soon as the actor sorts by something else or searches: at that point they
have asked a specific question.

### Actions

| Action | Bulk | Shown when | Writes through |
|---|---|---|---|
| `activate` | no | `switch_themes`, the row is `inactive`, and the theme is allowed on this site | `POST /admin-dataviews/themes/activate` |
| `design` | no | always for the active block theme; otherwise `customize` | navigates |
| `update` | no | `update_themes` and an update is available | `POST /admin-dataviews/themes/update` |
| `delete` | **yes** | `delete_themes` and the row is `inactive` | `DELETE /admin-dataviews/themes/{stylesheet}` |

- **`activate` is not bulk**: there is one active theme, so "activate these three" is not a coherent
  request. Its confirm button is a plain primary rather than a destructive red one — a theme switch is
  reversible by switching back.
- **`design` is one action with two destinations**, labelled *Open Site Editor* or *Customize*. Not a
  choice: the Site Editor only ever edits the **active** theme and a classic theme has none at all, so
  PHP publishes whichever of the two is real per row and the action follows it. `wp_customize_url()`
  signs a `return` argument into the URL, so closing the Customizer comes back here.
- **`delete` refuses two things server-side** that core enforces only by not drawing the button: the
  **active theme** (deleting the stylesheet WordPress renders from leaves the site with nothing) and a
  theme another installed theme uses as its **parent** (the child survives as a `WP_Theme` whose
  errors report a missing template, and the failure surfaces later somewhere else). Both refusals name
  the reason. `wp_ajax_delete_theme()` does neither.

> **Multisite:** `/wp/v2/themes` reports every theme installed on the network to an actor with
> `switch_themes`, where core's `themes.php` shows only the ones enabled for this site. So this screen
> lists more themes than the classic one does, and offers `activate` only on the ones
> `WP_Theme::is_allowed()` accepts — PHP omits a disallowed theme's URLs from the payload entirely, and
> their absence is the signal.

## PHP filter reference

Fifteen filters shape the screens' rows, queries and fields — there is no provider class to subclass. Constants
live on `\AdminRedesign\Filters` so a typo is a fatal rather than a filter that
silently never runs; the string literals are stable public API and may be hooked directly.

Ten belong to the **post list**, five to the **term screens** and one to the **Plugins screen**, and they are separate rather
than shared: a callback written for posts should never have to test what kind of object it was
handed, and a term row has no title, no status and no author to be mistaken for one. Both sets exist
because rows on those screens come from this plugin's own controllers. The Plugins and Themes
screens read core endpoints directly — extend those through their
[JS filters](#javascript-hooks-and-slotfills), apart from plugin icons, which are resolved
server-side.

| Filter | Screen |
|---|---|
| `…_shape_row` | post list |
| `…_query_args` | post list |
| `…_ep_integrate` | post list |
| `…_date_sort_only` | post list |
| `…_config` | post list |
| `…_taxonomies` | post list |
| `…_meta_fields` | post list |
| `…_meta_field_enabled` | post list |
| `…_primary_image_field` | post list |
| `…_term_shape_row` | term screens |
| `…_term_query_args` | term screens |
| `…_term_config` | term screens |
| `…_term_meta_fields` | term screens |
| `…_term_meta_field_enabled` | term screens |
| `…_plugin_icons` | Plugins screen |

### `admin_redesign_shape_row`

Enrich one list row. Its output is each record's `admin_redesign` field on the list's own
requests (every row of a read, and the row a list write returns), and the client merges its keys
into the record where the record doesn't already have them, so a field reads `item.cookTime`.
**Add keys; do not remove the ones the shell shipped**: the JS fields read them by name.

```php
add_filter(
    'admin_redesign_shape_row',
    function ( array $row, WP_Post $post, string $post_type ): array {
        if ( 'recipe' !== $post_type ) {
            return $row;
        }

        $row['cookTime'] = (int) get_post_meta( $post->ID, 'cook_time', true );

        return $row;
    },
    10,
    3
);
```

The shipped row shape:

```php
[
    'id'            => 42,
    'title'         => [ 'raw' => 'Raw title', 'rendered' => 'Raw title' ],
    'status'        => 'publish',
    'author'        => [ 'id' => 1, 'name' => 'Jane Doe' ],
    'date'          => '2026-08-17T09:00:00+00:00',
    'modified'      => '2026-08-17T09:30:00+00:00',
    'editUrl'       => 'https://example.org/wp-admin/post.php?post=42&action=edit',
    'viewUrl'       => 'https://example.org/hello-world/',
    'previewUrl'    => 'https://example.org/hello-world/?preview=true', // '' if not viewable
    'featuredImage' => 'https://example.org/wp-content/uploads/…-300x200.jpg', // or null
]
```

`title` carries both forms deliberately: `raw` is what the inline editor puts in its input,
`rendered` is what the cell prints.

The shipped providers add to it:

| Key | Added by | Notes |
|---|---|---|
| *one per taxonomy* | `TaxonomyProvider` | The taxonomy slug → a comma-joined list of term names. |
| `visibility` | `PostAttributesProvider` | `public`, `private` or `password`. |
| `sticky` | `PostAttributesProvider` | `sticky` or `not_sticky`. `post` only. |
| `commentStatus` | `PostAttributesProvider` | `open` or `closed`. Only where the post type supports comments. |
| `parentId`, `parentTitle`, `parentEditUrl`, `menuOrder` | `HierarchyProvider` | Hierarchical post types only. |
| `level` | the list endpoint | Only in a tree response — see [Hierarchical post types](#hierarchical-post-types). |
| `meta` | `MetaProvider` | See [Registered post meta](#registered-post-meta). |
| `legacy` | `LegacyColumnsProvider` | Only when a classic column was discovered. |

### `admin_redesign_query_args`

Translate request parameters into `WP_Query` arguments. The shell has already mapped what it
owns (paging, search, status, author, order); this is where you read your OWN request
parameters — the ones your DataViews filter fields send.

**Fail closed.** An unparseable filter should narrow the result set, never widen it.

```php
add_filter(
    'admin_redesign_query_args',
    function ( array $args, WP_REST_Request $request, string $post_type ): array {
        if ( 'recipe' !== $post_type ) {
            return $args;
        }

        $bucket = sanitize_key( (string) $request->get_param( 'cookTime' ) );

        if ( '' === $bucket ) {
            return $args;
        }

        $args['meta_query'] = [ /* … */ ]; // phpcs:ignore WordPress.DB.SlowDBQuery

        return $args;
    },
    10,
    3
);
```

Enterprise Search routing runs on this filter at priority 100, after the providers, so a query
your callback narrows with `meta_query` or another argument is routed (or kept on MySQL) as a whole.

### `admin_redesign_ep_integrate`

Whether one list query goes to ElasticPress. Receives the computed default, the query args, the
request and the post type; returning true sets `ep_integrate`. See [Large sites](#large-sites-in-detail) for
the default. Return true for meta queries once your meta keys are indexed (on VIP, on the meta
allow list).

```php
add_filter(
    'admin_redesign_ep_integrate',
    function ( bool $integrate, array $args ): bool {
        return $integrate || ( ! empty( $args['meta_query'] ) && empty( $args['admin_redesign_meta_sort'] ) );
    },
    10,
    2
);
```

### `admin_redesign_date_sort_only`

Whether a list offers only the date and ID sorts. Receives the default (true above 100,000 posts
when ElasticPress cannot serve the list) and the post type. Returning false on such a list offers
every sort again. A large list ElasticPress can serve is not affected: it never offers the author
or meta sorts.

### `admin_redesign_config`

Shape the payload printed for the list app. The return value becomes
`window.adminRedesignList`. Everything the client needs that is not a row belongs here:
element lists for filters, capability flags, feature probes.

It is printed into a script tag, so it must be JSON-serializable and **must not carry anything
the current user may not see.**

```php
add_filter(
    'admin_redesign_config',
    function ( array $config, string $post_type ): array {
        if ( 'recipe' !== $post_type ) {
            return $config;
        }

        $config['cookTimeBuckets'] = [
            [ 'value' => 'quick', 'label' => __( 'Under 30 minutes', 'my-plugin' ) ],
            [ 'value' => 'slow', 'label' => __( '30 minutes or more', 'my-plugin' ) ],
        ];

        return $config;
    },
    10,
    2
);
```

### `admin_redesign_term_shape_row`

Enrich one **term** row. The term screens' twin of `shape_row`, and a separate filter for the reason
given above. Runs once per row of every term-list response.

```php
add_filter(
    'admin_redesign_term_shape_row',
    function ( array $row, WP_Term $term, string $taxonomy ): array {
        if ( 'category' !== $taxonomy ) {
            return $row;
        }

        $row['colour'] = (string) get_term_meta( $term->term_id, 'brand_colour', true );

        return $row;
    },
    10,
    3
);
```

The shipped term row shape:

| Key | Type | Notes |
|---|---|---|
| `id` | `int` | |
| `name` | `string` | One plain string, **not** the post list's `{ raw, rendered }` pair: a term name has no display filter of its own, so a second form would be the same string under another key. |
| `slug` | `string` | |
| `description` | `string` | |
| `count` | `int` | |
| `taxonomy` | `string` | |
| `parentId` | `int` | `0` at the top level. |
| `parentName` | `string` | Resolved server-side; the client has no term lookup. |
| `editUrl` | `string` | `term.php`. **Empty when this actor cannot edit this term** — that is the per-row permission signal the actions read. |
| `viewUrl` | `string` | The term archive; empty when the taxonomy is not publicly queryable. |
| `postsUrl` | `string` | The post list filtered to the term, by slug. |
| `isDefault` | `bool` | The one term `wp_delete_term()` refuses. |
| `legacy` | `object` | Only when a classic column was discovered. |

### `admin_redesign_term_query_args`

Translate request parameters into `get_terms()` arguments. The shell has already mapped paging,
search, ordering and the parent filter; this is where a provider reads its own request parameters.
**Fail closed** — an unparseable filter should narrow the result set, never widen it.

The same arguments produce the count behind `X-WP-Total`, minus paging, so a clause added here
narrows the total as well as the page. That is the whole reason this is a filter on the arguments
rather than on the rows.

```php
add_filter(
    'admin_redesign_term_query_args',
    function ( array $args, WP_REST_Request $request, string $taxonomy ): array {
        if ( 'featured' === $request->get_param( 'flag' ) ) {
            $args['meta_key']   = 'is_featured'; // phpcs:ignore
            $args['meta_value'] = '1';           // phpcs:ignore
        }

        return $args;
    },
    10,
    3
);
```

### `admin_redesign_term_config`

Shape the configuration payload printed for a term screen. The return value becomes
`window.adminRedesignTerms`. It is printed into a script tag, so it must be
JSON-serializable and must not carry anything the current user may not see.

### `admin_redesign_term_meta_fields`

The registered term meta a term screen exposes as columns, filters, sorts and inline edits. The
taxonomy twin of [`…_meta_fields`](#admin_redesign_meta_fields); returning an empty array
switches the provider off for that taxonomy. See
[Registered term meta](#registered-term-meta).

### `admin_redesign_term_meta_field_enabled`

Whether ONE registered term meta key becomes a field at all — the gate in front of the derivation,
and the cheapest place to claim a key the default rule skipped or drop one it took. The taxonomy twin
of [`…_meta_field_enabled`](#admin_redesign_meta_field_enabled).

### `admin_redesign_taxonomies`

Owned by `Providers\TaxonomyProvider`, which derives the list from the post type's own
taxonomies filtered to `show_ui && show_in_rest`. Hook it to drop a taxonomy, relabel one, or
add one the derivation skipped. Keyed by DataViews field id:

```php
add_filter(
    'admin_redesign_taxonomies',
    function ( array $taxonomies, string $post_type ): array {
        unset( $taxonomies['post_tag'] );

        return $taxonomies;
    },
    10,
    2
);
```

Term elements are capped at **250 per taxonomy**. Above the cap the field is still a column but
offers no element list, so it is not filterable — a filter with 40,000 options serialized into
the page is a page-weight regression, not a feature.

### `admin_redesign_meta_fields`

Owned by `Providers\MetaProvider`. Keyed by DataViews field id. Hook it to drop a key, relabel
one, supply an element list the schema did not declare, or turn one read-only:

```php
add_filter(
    'admin_redesign_meta_fields',
    function ( array $fields, string $post_type ): array {
        // Computed by the importer — showing it is useful, hand-editing it is not.
        if ( isset( $fields['meta_word_count'] ) ) {
            $fields['meta_word_count']['editable'] = false;
        }

        unset( $fields['meta_internal_checksum'] );

        return $fields;
    },
    10,
    2
);
```

Returning an empty array switches the provider off for that post type. See
[Registered post meta](#registered-post-meta) for the entry shape and what gets derived.

### `admin_redesign_meta_field_enabled`

The gate in front of derivation, and the cheap way to add a key the default rule skipped or drop
one it took — a predicate rather than a whole field entry. See
[A label is the gate](#a-label-is-the-gate).

```php
add_filter(
    'admin_redesign_meta_field_enabled',
    function ( bool $enabled, string $meta_key, array $args, string $post_type ): bool {
        return '_hero_image_id' === $meta_key ? true : $enabled;
    },
    10,
    4
);
```

### `admin_redesign_primary_image_field`

The field id whose image is the list's primary media, or `null` for the featured image. See
[A meta field as the primary image](#a-meta-field-as-the-primary-image).

```php
add_filter(
    'admin_redesign_primary_image_field',
    function ( ?string $field_id, string $post_type, array $fields ): ?string {
        return 'recipe' === $post_type ? 'meta_hero_image_id' : $field_id;
    },
    10,
    3
);
```

An id nobody registered is refused, so a typo leaves the featured image in place rather than
producing a permanently empty media slot.

### `admin_redesign_plugin_icons`

The icon URL per installed plugin, keyed by extension-less plugin file, plus `get_plugins()`. See
[Plugin icons](#plugin-icons) for what is already in the map. Entries that are not strings are
dropped.

```php
add_filter(
    'admin_redesign_plugin_icons',
    function ( array $icons ): array {
        $icons['my-plugin/my-plugin'] = plugins_url( 'images/mark.svg', __FILE__ );
        return $icons;
    }
);
```

A plugin that only needs an icon should bundle `assets/icon.svg` instead: no code, and nothing that
depends on this plugin being active.

## Registered post meta

> The half of this that is about a REGISTRATION rather than about a post — the type and subtype
> derivation, the element list, the label rule, the casts, the filter clause shapes — is
> `Providers\MetaSchema`, which the term screens read too. Everything below therefore describes
> [registered term meta](#registered-term-meta) as well, except where that section says otherwise.

What makes a custom post type worth its own screen is its own data, and on a WordPress site that
data is post meta. A `recipe` list showing title, status, author and date is a list of rows you
cannot tell apart; the same list showing prep time, course and difficulty is the screen somebody
actually wanted. So `Providers\MetaProvider` derives fields from registered meta the same way
`TaxonomyProvider` derives them from taxonomies — nothing to enumerate, nothing to configure.

**Where the candidates come from is core's own rule.** The provider reads exactly the meta core's
REST post controller would expose for the post type, by the same merge: `register_post_meta()` with
no `object_subtype` first, then the post type's own registrations on top.

A candidate has to be **`single`** and **scalar** (`string`, `integer`, `number`, `boolean`).
Skipped, deliberately:

| Skipped | Why |
|---|---|
| non-`single` keys | Several values per post is a list, not a cell — and a column of comma-joined values that cannot be sorted, filtered or edited is a column pretending to be one. |
| `array` / `object` schemas | Same reason one level up: no honest table cell for a nested structure, and no inline control that could edit one. |
| unregistered meta | `get_post_custom()` would find it. Exposing it would mean serializing whatever a plugin happened to stash on the post into a script tag. |

At most **50 fields** per list. A ceiling, not a target: the cost is the config payload and the
per-row work, and a site with more than that has an opinion about which ones matter —
`admin_redesign_meta_fields` is where it says so.

### A label is the gate

Of those candidates, a key becomes a field when it **has a label** and is **not protected**.

`show_in_rest` is a decision about the API. A `label` is a decision that a *person* should read
this value — and that is the distinction a list screen needs.

Core's own `footnotes` is the case that makes it concrete. It is registered on every post type
that supports the editor, it is REST-visible, it is a single string — and it holds serialized JSON
that no editor ever wants in a column. It has no label. Neither does any other internal key that
got REST access because a block needed it.

Protected keys are out for the same reason from the other direction: a leading underscore is
WordPress's **own** marker for "internal", and `is_protected_meta()` is the function that knows it.
That covers `_wp_page_template`, `_yoast_wpseo_*`, `_edit_last`, and everything else a plugin
stashes on a post.

Neither rule is a judgement about correctness, so both are one filter away — and that filter is a
predicate rather than a whole field entry:

```php
add_filter(
    'admin_redesign_meta_field_enabled',
    function ( bool $enabled, string $meta_key ): bool {
        // Opt in a key that has no label, or a protected one.
        if ( '_hero_image_id' === $meta_key ) {
            return true;
        }

        // Opt out one that has a label but is not worth a column.
        if ( 'import_checksum' === $meta_key ) {
            return false;
        }

        return $enabled;
    },
    10,
    2
);
```

A force-included key with no label still gets a readable one: the humanized meta key
(`external_source_id` → "External source id"). A guess, and honest about being one, but better
than a column header reading `external_source_id`.

### Subtypes: how a value renders

A hex string and a slug are both `type: 'string'`, and the query layer treats them identically.
Only one of them wants a swatch. So a field carries a **subtype** alongside its type — how to
render, as distinct from what the value is.

| Subtype | Cell |
|---|---|
| `color` | A swatch, then the value as written. Both, because the swatch alone is not readable — two brand reds are one square each — and the text is the only part a screen reader gets, which is why the swatch is `aria-hidden`. |
| `attachment` | The attachment's image, exactly the treatment the featured image gets. Eligible to be the [primary image](#a-meta-field-as-the-primary-image). |
| `url` | A link to itself, `target="_blank"`. Only `http(s)` becomes an anchor — a meta string is not a vetted URL, and `javascript:` in an `href` is the shape of that which is actively dangerous. |
| `email` | A `mailto:` link. |
| `date` | The site's own admin date format, so it reads like every other date in wp-admin. |
| *none* | The value as text. |

**Two signals, in this order:**

1. **The schema's `format`.** The standard, declared answer — core already validates `hex-color`,
   `uri`, `email` and `date-time`, so a site that sets one is telling every consumer, not just this
   screen. `attachment` is the one non-core format this plugin reads, because there is no standard
   way to say "this integer is an attachment".
2. **The key's name.** A heuristic, and it earns its place because most projects never set
   `format`: `accent_color` holding `#c8102e` should get a swatch without anyone reading this
   readme first. `*_color` / `*_colour`, `*_url` / `*_link`, `*_email`, and — on an **integer** —
   `*_image`, `*_image_id`, `*_thumbnail`, `*_attachment`, `*_photo`, `*_logo`, `*_poster`,
   `*_icon`, `*_media`.

**A name heuristic that guessed wrong would be a lie, so it is never load-bearing.** Every
renderer checks the actual value and falls back to plain text:

- The colour swatch asks `CSS.supports('color', value)` — the browser's own parser, not a hex
  regex of ours. So `#c8102e`, `rebeccapurple` and `oklch(…)` all draw, and `color_scheme`
  holding `dark` prints its text.
- An attachment ID is resolved server-side and only becomes an `<img>` if it is really an image.
  A `hero_image_id` pointing at a PDF, or at a deleted upload, prints its number.

The subtype proposes; the value decides.

A key with an **element list gets no subtype**. It is a fixed vocabulary, its labels are what
should be shown, and a swatch for the string `primary` would be a guess about what that word
means.

Override either way through the fields filter — `$fields['meta_x']['subtype'] = 'color'`, or
`null` to turn one off.

**Attachments are picked, not typed.** The quick-edit panel gives an attachment field a thumbnail
with Select / Replace / Remove, backed by wp-admin's own media frame — see
[Picking an image](#picking-an-image). They are not **sortable**, because attachment ID is upload
order dressed up as an ordering.

**A page of images costs two queries, not two per image.** Every attachment ID on the page is
collected on `the_posts` and primed in one go, so the row loop is all cache hits. Without it a
twenty-row list with two image columns would add eighty queries, made one at a time.

### Picking an image

`wp.media` — the same uploader every other admin screen uses — so upload, library browsing, search
and alt text all come for free and an editor already knows the interface. DataViews ships nothing to
configure here: its `media` field type is explicitly `Edit: null`, so a custom control is the only
route rather than a preference.

Three things about it are worth knowing:

**The frame is a classic script, so the screen has to ask for it** — and only screens that can open
it do. `ListScreen` gates `wp_enqueue_media()` on the post type actually having an attachment field,
because the cost is the whole Backbone media stack (media-models, media-views, plupload, underscore)
and a list of posts with no image meta has nothing to point it at. A post type with no image field
loads none of it.

**The panel opens on the current image**, not an empty box and a number, because the row already
carries the resolved URL in `metaMedia`. The control only needs the frame's own JSON for what happens
after a pick.

**Remove writes `0`**, not an empty string. That is already what the column treats as "no image" —
the server's resolver returns nothing for it and the cell draws its placeholder — so picking an image
and then changing your mind leaves the row exactly as it started.

**The inline table cell stays display-only.** Launching a full-screen media library out of a 120px
column is not an improvement; the panel is where there is room for a thumbnail and two buttons. So an
attachment field is `editable` — the write path is real, and the field endpoint accepts it — but
`fields.jsx` deliberately attaches no inline `Edit` for it.

If the media frame somehow is not on the page, the control says so and disables itself rather than
rendering a button that does nothing.

### A meta field as the primary image

A post type whose real lead image lives in meta should get the grid's large treatment for it, not
an empty featured-image box. An `attachment` field marked as primary becomes **every layout's**
`mediaField`:

```php
add_filter(
    'admin_redesign_primary_image_field',
    function ( ?string $field_id, string $post_type ): ?string {
        return 'recipe' === $post_type ? 'meta_hero_image_id' : $field_id;
    },
    10,
    2
);
```

…or per field, through the fields filter:

```php
$fields['meta_hero_image_id']['primaryImage'] = true;
```

…or through WordPress 7.1's entity view configuration, which works because meta ids are registered
field ids like any other — and still wins last, so it beats both of the above:

```php
add_filter(
    'get_entity_view_config_posttype_recipe',
    function ( WP_View_Config_Data $data ): WP_View_Config_Data {
        $data->merge(
            [ 'default_layouts' => [ 'grid' => [ 'mediaField' => 'meta_hero_image_id' ] ] ],
            1
        );

        return $data;
    }
);
```

**Auto-elected in exactly one situation:** the post type has no `thumbnail` support **and** has
exactly one `attachment` field. There is then no competing image and no arbitrary choice to make,
so promoting it is the answer the site would have given anyway. Anything less certain is left
alone — a post type with two image fields has an opinion about which one leads, and registration
order is not that opinion. A post type that *does* support featured images already has an answer,
so its meta image never silently displaces it.

The promoted field is exempt from the column-visibility menu, for the same reason the grid's live
preview is: it exists to be pointed at as a media slot, not to be toggled on and off as a column.
A field id the filter names but nobody registered is refused — a layout pointing at a field that
does not exist renders as a permanently empty box, which reads as broken rather than as a mistake
in a hook.

### What each field gets

| | |
|---|---|
| **Field id** | `meta_{key}`, namespaced so a key named `title` or `status` cannot overwrite the column the row's identity depends on. |
| **Label** | The `label` registration arg, then the schema's `title`, then a humanized key (`external_source_id` → "External source id"). |
| **Column** | Always. **Hidden by default** — see below. Reorder it like any other column, from the table's own column-header menu (Move left / Move right); the order is remembered per editor, see [View persistence](#view-persistence). |
| **Sort** | Every type except `boolean` and `attachment`; numeric schemas sort numerically, so `9` comes before `10`. Two buckets in an arbitrary order is not an ordering, which is why booleans are left out. |
| **Filter** | Only where there is a fixed set of values to pick from: an `enum` in the schema, or a boolean's implicit Yes/No. A free-text or open-numeric key stays a column, because a filter with nothing to pick from is a dead control. |
| **Inline edit** | Gated on `edit_post_meta` **per row** — a select where the field has an element list, a text input otherwise. Writes go through the field endpoint and the registered `sanitize_callback`; a value outside the element list is refused rather than stored. `attachment` fields are display-only. |
| **Quick edit** | The same fields appear in the quick-edit panel, for the keys the actor may write on that row. |

**Hidden by default**, the way legacy admin columns are. A post type with thirty registered keys
must not open as a thirty-column table, and registration order is not significance order, so
there is no honest way to pick three. Naming the ones that matter is the site's call, through
[WordPress 7.1's entity view configuration](#wordpress-71-entity-view-configuration):

```php
add_filter(
    'get_entity_view_config_posttype_recipe',
    function ( WP_View_Config_Data $data ): WP_View_Config_Data {
        // `replace()` swaps the `fields` list wholesale instead of merging it by member.
        $data->replace(
            [ 'default_view' => [ 'fields' => [ 'status', 'meta_course', 'meta_prep_time', 'date' ] ] ],
            1
        );

        return $data;
    }
);
```

### "No value" for a numeric key reads as `0`

A post that never had a numeric key written shows `0`, not an em dash, because that is what the
type promises: `wp_postmeta.meta_value` is a text column, an absent key reads as an empty string,
and an `integer` field cast of that is `0`. Core's own REST does exactly the same — its
`get_empty_value_for_type( 'integer' )` is `0` — so the column agrees with the API rather than
inventing a third representation the client's `type: 'integer'` contract would have to special-case.

Where the distinction matters, give the key a `default` in `register_post_meta()`, or make it a
string. Sorting is unaffected either way: the sort reads the table, not the cast, so a row with no
value sorts as `NULL` rather than as zero.

### Per-row editability

`edit_post_meta` maps through `edit_post` on the individual post **and** the key's own
`auth_callback`, so the answer genuinely varies down a single column — an author editing their own
drafts and a contributor looking at somebody else's get different ones. The server publishes the
answer it computed on each row (`metaEditable`), and a cell the actor cannot write renders its
value as plain text rather than a control that would 403 on submit. A key registered with
`'auth_callback' => '__return_false'` is readable and never editable, which is what core's REST
does too.

### Sorting keeps every row

Sorting by a meta column uses a `LEFT JOIN` this provider owns, not `meta_query`. Every
`meta_query` shape that can be ordered by needs a clause that *matches*, and a matching clause is
an `INNER JOIN` on `wp_postmeta` — so a post that never had the key written would not sort last,
it would be **gone**, taking the total and the pagination with it. Rows with no value sort where
SQL puts `NULL`: first ascending, last descending. "No prep time" is not a prep time of zero.

## Legacy admin columns

A classic plugin adds a column to `edit.php` with `manage_{$post_type}_posts_columns` and fills
it with `manage_{$post_type}_posts_custom_column`. Replacing `edit.php` means neither hook is
ever called, so that column silently disappears — no error, nothing in the console, just a
missing column. `Providers\LegacyColumnsProvider` gives those two hooks somewhere to land.

**What translates automatically.** On config load it reproduces the exact column set
`WP_Posts_List_Table::get_columns()` would have built for the post type — the same baseline, run
through the same filters core runs, in the same order, including core's own quirk of testing the
literal string `'page'` rather than `is_post_type_hierarchical()` for which generic filter fires.
What is left over after subtracting the columns this plugin already models (`cb`, `title`,
`author`, `date`, `comments`, and every `categories` / `tags` / `taxonomy-*` column — the taxonomy
provider already exposes those) is a legacy column. Each one becomes a DataViews field, `legacy_{
column }`, hidden by default and toggled on through View options like any other column.

For a row, the same `manage_{$post_type}_posts_custom_column` action fires — split on
`is_post_type_hierarchical()` between `manage_pages_custom_column` and
`manage_posts_custom_column`, exactly the way `column_default()` splits it — and its output is
captured with output buffering and sanitized with `wp_kses_post()` before it ever reaches the
row. A callback that leaves a stray buffer open cannot corrupt the rest of the response: the
buffer level is checked before and after every capture, and anything past what this provider
itself opened is drained.

**Display-only, by design.** The field is not sortable, not filterable, and not editable — a
classic column callback was written to print into a page it trusted, not to answer "does this
row match" or "how should these be ordered", and replaying it as a query filter would mean
running arbitrary plugin code in place of one. Give it real sort/filter/edit behaviour through this
plugin's own filter contract — [`shape_row`](#admin_redesign_shape_row) and
[`adminRedesign.fields`](#javascript-hooks-and-slotfills) — instead.

Off entirely, per post type:

```php
add_filter( 'admin_redesign_legacy_columns', '__return_false' );
// Or, scoped to one post type:
add_filter(
    'admin_redesign_legacy_columns',
    function ( bool $enabled, string $post_type ): bool {
        return 'recipe' === $post_type ? false : $enabled;
    },
    10,
    2
);
```

### On the term screens

`Providers\TermLegacyColumnsProvider` does the same job for `manage_edit-{$taxonomy}_columns` and
`manage_{$taxonomy}_custom_column`, with the same boundaries: reproduce the baseline
`WP_Terms_List_Table` would have built, subtract what this plugin already models (`cb`, `name`,
`description`, `slug`, `posts`, `links`), turn the rest into `legacy_{column}` fields hidden by
default, sanitize every captured cell with `wp_kses_post()`, and offer no sorting or filtering over
it.

One difference, because core is different here: on taxonomies the cell hook is a **filter that
returns** its output, where the post equivalent is an action that echoes. The returned value is what
lands on the row; the output buffer is still opened as a safety net for a callback written against
the post-side convention, and a value printed into the middle of a REST response is worse than a
column that renders nothing. A callback that does both gets its return value, not both.

This is also, in practice, where a taxonomy's registered **term meta** shows up — it is how plugins
surface it on the classic screen, and it is captured verbatim.

Off entirely, per taxonomy:

```php
add_filter( 'admin_redesign_term_legacy_columns', '__return_false' );
// Or, scoped to one taxonomy:
add_filter(
    'admin_redesign_term_legacy_columns',
    function ( bool $enabled, string $taxonomy ): bool {
        return 'category' === $taxonomy ? false : $enabled;
    },
    10,
    2
);
```

## Row actions

The actions on a record are **core's**, from WordPress 7.2's entity actions registry: View, View
revisions, Rename, Trash, Restore, Permanently delete, and anything another plugin registers for
the post type with `wp_register_entity_actions()`. Their confirm modals, notices and permission
checks are core's. The list adds the four only a list screen has:

| Action | Primary | Bulk | Shown when |
|---|---|---|---|
| `quick-edit` | **yes** | no | the actor can edit that row, and it is not in the trash |
| `edit` | **yes** | no | same; navigates to `post.php` |
| `copy-link` | no | no | the row has a permalink and the browser has the Clipboard API (it needs a secure context) |
| `duplicate` | no | no | the actor can edit, and the row is not in the trash |

**Primary** actions are buttons on the row, revealed on hover or focus (shown outright on a device
with no hover); the row's overflow menu lists every action, primary ones included.

- Every registered action is wrapped so the list re-reads its page once the action has run, the
  way core's own lists wrap them. Core-data has already updated or dropped the row by then; the
  re-read picks up the counts and the row that moves up to fill the page.
- Only actions without a `context`, or with `context: 'list'`, are offered.
- `duplicate` re-reads the source with `context=edit`, then creates
  `{ title: 'Copy of …', content, excerpt, status: 'draft' }`. The snackbar carries an **Edit**
  link to the copy.
- Core's Restore sets `status: 'draft'`, not the status the item had before being trashed.

Add, remove or reorder them with
[`adminRedesign.actions`](#javascript-hooks-and-slotfills).

## Quick edit

A drawer from the right (`@wordpress/ui`'s `Drawer`), opened by the `quick-edit` action or by
clicking a row's title. It edits the fields worth changing without opening the editor, and nothing
else.

![Quick edit open in the drawer over the Posts list](docs/screenshots/quick-edit.png)

**The open row lives in the URL** as the router's `edit` search param
(`edit.php?page=admin-redesign-post&p=/?edit=53`), so quick edit can be linked to, survives a
reload, and the Back button closes it. Both navigations pass `viewTransition: false`, because
boot's router otherwise cross-fades the whole page under the drawer's own slide. A linked `edit`
for a row that isn't on the current page of results is dropped from the URL.

Edits stay in the drawer until Save. Cancel, Escape, the backdrop and a swipe all close it and
discard them; leaving the page with unsaved edits asks first. Enter in a text field saves.

The draft is re-read from `GET /wp/v2/{restBase}/{id}?context=edit` on open, not taken from the
list row — the row has a rendered title and no slug, and it was fetched at some earlier point, so
re-reading is what stops the panel saving a stale value over somebody else's edit. The save sends
**only the keys that changed**, so a field the panel never showed cannot be cleared by it, and goes
through core-data's `saveEntityRecord`, so the saved record replaces the row in place.

Fields, all derived from the config payload so one form serves every post type:

| Field | Notes |
|---|---|
| `title` | The raw title. |
| `slug` | Only sent when it changed — resending an untouched slug would regenerate a published URL. |
| `status` | The site's registered statuses, minus `trash` (a lifecycle transition with its own confirmation, so it stays a row action) and `auto-draft`. |
| `date` | |
| one per taxonomy | Only taxonomies whose full term list is already in the payload (the ≤250-term ones). Values are term IDs, read and written through the taxonomy's `rest_base` key. |
| one per writable meta key | The [registered meta](#registered-post-meta) this actor may write **on this row**, each with the control its [subtype](#subtypes-how-a-value-renders) implies. Read and written through the key's `rest_base` equivalent (`show_in_rest['name']`, which may differ from the meta key), folded into the one nested `meta` object core's post endpoint accepts. |

A meta key the actor cannot write on that row is left out rather than rendered disabled: a form
exists to be filled in, and a dead control in one is a question with no answer.

**The control comes from the same subtype the cell renders from**, so both halves of a field agree —
a value shown as a swatch is edited with a colour picker, one shown as a link gets a URL input with
a link affordance, one shown as a date gets a date picker. A field that reads one way and edits
another is two fields wearing one label.

| Field | Control |
|---|---|
| element list | `select` — a free-text box for a value the server will refuse is a trap, and that is true whether or not the value happens to be a colour, so a fixed vocabulary outranks the subtype. |
| `color` | `color` — a colour-picker dropdown beside the value. |
| `url` | `url` — a URL input with a link icon. |
| `email` | `email` — an email input with an envelope icon. |
| `date` | `datetime`, compact. The full always-open calendar is ~300px of permanently expanded chrome, which in a 480px panel pushes everything below it off screen. |
| `boolean` | `toggle` — a switch, not the two-option select its filter is built from. The element list is about what the value can be; the control is about how to ask for it. |
| `attachment` | A thumbnail with Select / Replace / Remove, opening wp-admin's media frame — see [Picking an image](#picking-an-image). The one subtype with no DataViews control to name. |
| `integer` / `number` | `integer` / `number` — real numeric inputs, which emit real numbers. |
| anything else | `text`. |

Values are held in the draft as the type their control emits — a boolean for the switch, a number
for the numeric inputs — rather than stringified. That is also what keeps the diff honest: a draft of
`12` against a loaded `'12'` would otherwise read as a change on every save.

Meta fields are typed `text` for **validation** whatever control they use, deliberately. A strict
type would be a trap: a row whose `source_url` already holds a bad value would fail validation and
lock the whole panel — including the title — over a field nobody touched. The control's own input
validity still tells an editor what is wrong with something they *are* editing.

**Author and parent are deliberately absent.** Neither has a cheap element source — the payload
ships no user list, because a site with 4,000 contributors cannot serialize them into a script tag
— and a numeric-ID input is a database field with a label, not an editing affordance. A typeahead
that owns its own search is a bigger thing than this panel; better absent than half-built.

The drawer brings the focus trap, Escape, the backdrop, swipe to dismiss and the slide in both
directions. Things opened from inside it (the media modal, a confirmation, a dropdown) are raised
above its layer.

### Layout and extensibility

Every control is rendered **inline** — a card-grouped stack of `regular` fields with labels above
them, the same shape as a profile form. The panel never uses DataForm's `panel`
layout, which renders each field as a button that opens a popover: that is the right trade in the
editor sidebar, where space is scarce and most fields are rarely touched, and the wrong one in a
drawer somebody opened specifically to change two things.

That matters because DataForm layouts are **inherited**: an entry with no `layout` of its own takes
the form's. WordPress 7.1's
[entity view configuration](#wordpress-71-entity-view-configuration) always ships a `form`, and
core's default is `{ layout: { type: 'panel' }, fields: [ … ] }` — the editor sidebar's shape — so
adopting it verbatim turns the whole panel into popover triggers. Individual entries carry their own
overrides too (core's `excerpt` is `panel`; its `status` child is `labelPosition: 'none'`, i.e. no
label at all).

So what is taken from that configuration is **which fields appear, in what order, and how they are
grouped**. How they are rendered is the panel's decision:

1. The configuration's `form` is pruned to the fields this panel actually defines — DataForm
   silently skips a field with no definition, so an unpruned core form renders as half-empty cards
   with no explanation.
2. Every surviving entry is rewritten to a `regular` control and every group's own layout is
   dropped, so groups inherit the card surface.
3. Fields the configuration omitted are added — and they **lead**. Core's form leaves out the title
   because the editor has a separate title area; a quick-edit panel has no such area, so those are
   not extras, they are the fields the sidebar layout had no reason to mention. Burying them under
   the site's ordering would put the row's own identity at the bottom of the panel.
4. Runs of ungrouped top-level fields are wrapped in unlabeled cards, so every control sits on a
   surface without anything being reordered.

With no usable configuration the layout is the panel's own three-card stack — Identity, Publishing,
Taxonomies.

Then two filters run, in this order, **after** all of the above — so a consumer that genuinely wants
popovers, a `row`, or collapsible cards can still ask for them as a deliberate opt-in:

| Filter | Signature |
|---|---|
| `adminRedesign.quickEditFields` | `( fields, { postType, config } ) => fields` |
| `adminRedesign.quickEditForm` | `( form, { postType, config } ) => form` |

Field ids are core REST body keys, so a field you add is written to that key:

```js
addFilter(
    'adminRedesign.quickEditFields',
    'my-plugin/cook-time',
    ( fields, { postType } ) =>
        postType === 'recipe'
            ? [ ...fields, { id: 'meta', type: 'integer', label: 'Cook time', Edit: 'integer' } ]
            : fields
);

addFilter( 'adminRedesign.quickEditForm', 'my-plugin/cook-time', ( form ) => ( {
    ...form,
    fields: [ ...form.fields, { id: 'recipe', label: 'Recipe', children: [ 'meta' ] } ],
} ) );
```

## Split view

The `list` layout is a two-pane screen, modelled on the Site Editor's Pages screen: a 420px
record list on the left, the selected row rendered on the right. The canvas is **not** an iframe
of the front end — it is the block editor's own preview, composed exactly the way WordPress 7.1's
shipped `editor/dataviews/fields/content-preview` composes it:

```jsx
<EditorProvider post={ record } settings={ previewSettings } __unstableTemplate={ template }>
    <BlockPreview.Async><BlockPreview blocks={ templateBlocks ?? postBlocks } /></BlockPreview.Async>
</EditorProvider>
```

The blocks rendered are the **template's**, not the post's — the `core/post-content` block inside
that template renders this post's content because `EditorProvider` put the post in context. That's
what makes the preview show the header, footer and everything else the reader will see.

- **Selection** is single-required and select-on-click, which is the `list` layout's own behaviour.
  When the selected row leaves the result set (a page change, a new filter) the first row on screen
  takes over, so the pane is never blank.
- **Clicking anywhere in the canvas** opens the row in the block editor — a real `<a href>` to
  `post.php`, so middle-click and modifier-click work.
- **Template resolution** reproduces core's private `getTemplateId()` selector on public
  selectors: front page → `front-page`, posts page → `home`, a per-post `template` override, then
  the hierarchy through `getDefaultTemplateId()`. The two cases core reads via private selectors
  come from `frontPageId` / `postsPageId` in the config payload.
- **Classic themes** have no `wp_template` to resolve, so the canvas previews the content alone.
  Empty content shows a placeholder.
- Selection changes are debounced 150ms, so arrowing through the list doesn't parse a document per
  keypress. Below a ~960px *container* width the preview stands down and the list goes full-width.

What the screen does to make this work, all in `ListScreen`:

- **The preview's assets load only when a view needs them.** A list that opens on the table loads
  no block library, no block editor assets and no preview settings. The first time the view
  switches to the grid or the split view, `editor-stack.js` fetches the same screen with
  `?admin_redesign_editor=1`, which renders it with those assets enqueued, and adds the scripts and
  styles the page doesn't have yet, in the order the server printed them. Only then does the list
  import `preview-editor.jsx`, the chunk that parses and renders blocks. A list that *opens* on the
  grid or the split view (from the URL, the actor's remembered layout or the site's default view)
  enqueues them on page load as before. `admin_redesign_list_eager_editor_stack` overrides the
  choice. `wp-editor` and `wp-block-editor` are on every boot page regardless, because core's boot
  renders from them.
- The preview settings (`window.adminRedesignListPreviewSettings`, printed with those assets) are
  `get_block_editor_settings()` trimmed to `styles`, `__experimentalFeatures` and
  `__unstableResolvedAssets`: the three keys that carry the visual result, rather than the whole
  payload on a list screen.
- **Core blocks are registered explicitly.** Depending on `wp-block-library` only *defines* the
  block types — `wp.blockLibrary.registerCoreBlocks()` is a function every editor screen calls from
  its own bootstrap, and nothing calls it for you. With an empty registry `parse()` returns `[]` for
  *all* content, so an inline script on the `wp-block-library` handle (position `after`, guarded on
  `core/paragraph`) registers them the instant that handle evaluates — before any plugin bundle
  that depends on it, which is also what stops those bundles warning "Block type not found" when
  they register block styles for core blocks.
- `enqueue_block_editor_assets` is fired, so a project's own editor extensions load. If you need to
  keep a particular editor asset off this screen, unhook it for the DataViews page.

### Custom blocks in the canvas

A registered block's `editorScript` loads in the preview canvas **by default** — a template part
built from a theme's own header or footer blocks renders as itself, not as *"Your site doesn't
include support for this block."* That placeholder is still what an actually-unregistered block
shows: `registerCoreBlocks()` sets `core/missing` as the unregistered-type handler on purpose, so
losing a block silently is never the failure mode.

Two upstream gates otherwise stand in the way, both read inside core's
`wp_enqueue_registered_block_scripts_and_styles()` (hooked to `enqueue_block_editor_assets` since
WordPress 5.0), and this plugin lifts both, only for the duration of that one `do_action()` call on
its own list screens:

- `wp_should_load_block_assets_on_demand()` — true by default on a block theme since WP 6.8, which
  makes the function return before enqueuing *anything* outside a real editor screen.
- `wp_should_load_block_editor_scripts_and_styles()` — gates the editor half specifically, and
  reads `$current_screen->is_block_editor()`, which core only ever sets on `post.php` and the Site
  Editor. Lifting the first gate alone is not enough: a block whose only script is `editorScript`
  (how block-theme template-part blocks are typically built) would still be skipped.

Loading every registered block's editor script on the list screen is a real cost, so a site that
would rather keep the old opt-in-only behaviour — and get the placeholder back for a block that only
ships an `editorScript` — can turn it off:

```php
add_filter( 'admin_redesign_load_all_block_assets', '__return_false' );
```

## WordPress 7.1 entity view configuration

WordPress 7.1 added `wp_get_entity_view_config( $kind, $name )` and the dynamic
`get_entity_view_config_{$kind}_{$name}` filter — core's own answer to "how should this entity's
list and form be laid out". **These screens honour it.** The config for
`( 'postType', $post_type )` is embedded in the page payload as `viewConfig` and consumed as:

| Key | What it does here |
|---|---|
| `default_view` | The resting view — layout type, page size, sort, visible fields, `titleField` / `mediaField` / `descriptionField`. Applied only where the URL doesn't already say otherwise, and it moves what counts as "default" in **both** directions of the URL codec, so a configured default stays out of the URL. |
| `default_layouts` | Merged over the [layout registry](#adminredesignlayouts) entry of the same name, one level deep through `layout` and `layout.styles`. |
| `form` | The field selection, ordering and grouping for the [quick-edit panel](#quick-edit). Its **layout types are not adopted** — core's default is the editor sidebar's `panel` shape, and the panel renders everything inline. |
| `view_list` | **Ignored.** It's the Site Editor's saved-views concept; this screen has its own per-user [saved filters](#saved-filters). |

So a site can shape these screens through a core hook, with no knowledge that this plugin exists:

```php
add_filter(
    'get_entity_view_config_posttype_recipe',
    function ( WP_View_Config_Data $data ): WP_View_Config_Data {
        // `merge()`, not `set()`: a patch composes with core's config and with other plugins'.
        $data->merge(
            [
                'default_view' => [
                    'type'   => 'list',
                    'sort'   => [ 'field' => 'title', 'direction' => 'asc' ],
                    'fields' => [ 'status', 'date' ],
                ],
            ],
            1 // The config schema version this patch was written against.
        );

        return $data;
    }
);
```

Two things to know:

- **The field ids are core's.** The post lists use core's registered fields (see
  [below](#wordpress-72-entity-fields-and-actions)), so core's own configuration, such as the
  `page` config's `mediaField: 'featured_media'` and its `author` / `status` fields, applies as
  written. Ids neither core nor this screen registered are dropped rather than applied. Same for
  sort fields and page sizes: a value this screen can't honour falls back rather than rendering a
  control that does nothing.
- **New fields and actions go through core's registries.** Register them with
  `wp_register_entity_fields()` / `wp_register_entity_actions()` and they appear here and on core's
  own screens. This plugin's [`shape_row`](#admin_redesign_shape_row) +
  [`adminRedesign.fields`](#javascript-hooks-and-slotfills) remain for what only this list
  has.

On WordPress builds without `wp_get_entity_view_config()`, `viewConfig` is `null` and the built-in
defaults apply unchanged.

## WordPress 7.2 entity fields and actions

WordPress 7.2 has registries for the fields and actions of an entity:
`wp_register_entity_fields()` and `wp_register_entity_actions()`, called on the
`wp_entity_fields_api_init` / `wp_entity_actions_api_init` actions and served by
`GET /wp/v2/entity-fields` and `GET /wp/v2/entity-actions` (`?kind=postType&name=<post type>`).
The server holds the plain data of each field and action; script modules registered along with
them supply the JavaScript parts (`render`, `Edit`, `callback`, `RenderModal`…). Core registers its
own: the fields a post type derives from its supports (title, author, status, date, slug,
featured image, parent, sticky, comments…) and the actions on a post (view, revisions, rename,
trash, restore, delete).

**The post lists are built on them.** A list loads both registries for its post type, imports the
script modules (core lists them as dynamic dependencies of `wp-editor`, which every list page
loads) and merges their parts in, the way core's own loader does. So:

- **Core's fields and actions are the base.** Author, status, date and featured image render with
  core's own cells; trash, restore and delete are core's own actions with core's modals and
  notices.
- **Another plugin's registered field or action appears on the list with no code here.** A field
  is offered for sorting and filtering only where the list's query can do it; otherwise it is a
  column.
- **The list adds what core doesn't have:** taxonomy columns, the
  [registered meta](#registered-post-meta) columns with their richer cells, [legacy
  columns](#legacy-admin-columns), visibility, the month filter, the parent family, the live
  preview, and the quick edit, edit, copy link and duplicate actions.
- **The list extends a few of core's fields:** the title gets inline editing and a link to the
  editor; status and author filter both ways (`isNone` as well as `isAny`) and author lists "Mine"
  first; sticky and comment status become filters.

Rows are core records, read from `/wp/v2/<rest_base>` through core-data, so the records core's
cells and actions expect are what they get (see [REST API](#rest-api)).

This plugin also writes into the fields registry: on 7.2 it registers the
[meta fields](#admin_redesign_meta_fields) it derives, for every post type it has a list for, with
origin `admin-redesign`, so core's own screens show them too. The lists leave those out in favour
of their own meta fields, which render richer:

| Property | Value |
|---|---|
| `id` | `meta.<rest key>`: the value's path in a `/wp/v2` post record, so no `getValue` is needed. |
| `type` | `integer`, `number`, `boolean`; strings become `color`, `url` or `email` from the derived render subtype, else `text`. Dates stay `text`. |
| `label`, `description`, `elements` | As derived. |
| `enableSorting`, `filterBy` | `false`: core's screens turn sorts and filters into `/wp/v2` query args, and the posts endpoint can't order or filter by meta. |
| `readOnly` | `true` when the field isn't editable, and for attachment IDs. |

Keys whose REST name contains a `.` are left out of core's registry, since DataViews would read the
dot as a path.

## JavaScript hooks and SlotFills

The post list screens:

| Filter | Signature |
|---|---|
| `adminRedesign.fields` | `( fields, { postType, config } ) => fields` |
| `adminRedesign.actions` | `( actions, { postType, config } ) => actions` |
| `adminRedesign.layouts` | `( layouts, { postType, config } ) => layouts` |
| `adminRedesign.quickEditFields` | `( fields, { postType, config } ) => fields` |
| `adminRedesign.quickEditForm` | `( form, { postType, config } ) => form` |
| `adminRedesign.queryArgs` | `( args, { view, postType } ) => args` |

`queryArgs` is for the rare filter whose request shape cannot be derived from the view alone.

The term screens, same contracts with their own names:

| Filter | Signature |
|---|---|
| `adminRedesign.termFields` | `( fields, { taxonomy, config } ) => fields` |
| `adminRedesign.termActions` | `( actions, { taxonomy, config } ) => actions` |
| `adminRedesign.termsLayouts` | `( layouts, { taxonomy, config } ) => layouts` |
| `adminRedesign.termFormFields` | `( fields, { taxonomy, config, item } ) => fields` |
| `adminRedesign.termForm` | `( form, { taxonomy, config } ) => form` |
| `adminRedesign.termQueryArgs` | `( args, { view, taxonomy, restPath } ) => args` |

`termFormFields` and `termForm` shape the one form both surfaces render — the split layout's pane and
the table layout's drawer — so a field added there appears in both. `item` is the row being
edited, or `null` on a create.

The Plugins and Themes screens, same contracts with their own names:

| Filter | Signature |
|---|---|
| `adminRedesign.pluginsFields` | `( fields, { config } ) => fields` |
| `adminRedesign.pluginsActions` | `( actions, { config } ) => actions` |
| `adminRedesign.pluginsLayouts` | `( layouts, { screen, config } ) => layouts` |
| `adminRedesign.themesFields` | `( fields, { config } ) => fields` |
| `adminRedesign.themesActions` | `( actions, { config } ) => actions` |
| `adminRedesign.themesLayouts` | `( layouts, { screen, config } ) => layouts` |

`config` is the screen's own payload — `window.adminRedesignPlugins` /
`…Themes`, normalized. The keys worth knowing:

| Key | Screen | What it is |
|---|---|---|
| `updates` | both | `{ [id]: { newVersion, url } }` for the items with an update pending. The only source: neither core endpoint reports a newer version. |
| `icons` | plugins | `{ [plugin]: url }` from `PluginIcons::all()` — see [Plugin icons](#plugin-icons). |
| `actionLinks` | plugins | `{ [plugin]: [ { label, url } ] }` — the parsed `plugin_action_links` output. |
| `themeUrls` | themes | `{ [stylesheet]: { customize, siteEditor? } }` — the per-theme URLs the client cannot build. Absent for a theme `is_allowed()` refuses. |
| `activeTheme` | themes | The active stylesheet, needed before any row has arrived to pin its card first. |
| `statuses` | both | Filter elements, so the client never hardcodes a status list. |
| `capabilities` | both | The flags that decide which actions are offered at all. |

**A layout must declare `descriptionField` in every entry it applies to, and keep that field out of
that layout's `fields`.** Both halves matter: DataViews renders `descriptionField` *in addition to*
`view.fields`, and a view key a layout does **not** declare survives the switch to that layout
(`defaultLayouts[ type ]` is merged over the current view). Getting either wrong renders the
description twice.

```js
import { addFilter } from '@wordpress/hooks';

addFilter(
    'adminRedesign.fields',
    'my-plugin/cook-time',
    ( fields, { postType, config } ) => {
        if ( postType !== 'recipe' ) {
            return fields;
        }

        return [
            ...fields,
            {
                id: 'cookTime',
                type: 'integer',
                label: 'Cook time',
                elements: config.cookTimeBuckets,
                filterBy: { operators: [ 'isAny' ] },
                enableSorting: false,
                getValue: ( { item } ) => item.cookTime ?? 0,
            },
        ];
    }
);
```

### `adminRedesign.layouts`

The layout registry, keyed by DataViews layout type (which is also the `layout` URL param
value). Each entry is `{ view, fields }`: `view` is the view properties the layout sets —
`titleField`, `mediaField`, `descriptionField`, `showMedia`, and the layout's own `layout`
sub-object — and `fields` is the default visible column ids, as an array or a function returning
one. Insertion order is the order the layout switcher offers them in.

An entry may also set `splitPreview: true`, which makes the page render that layout as a two-pane
split view: the record list on the left, a live preview of the selected row on the right. `list`
ships with it on. See [Split view](#split-view) for what the canvas actually renders.

The term screens' registry (`adminRedesign.termsLayouts`) uses the same shape with
`splitForm: true` in place of `splitPreview`, and its `list` entry — the DEFAULT there — puts the
selected term's form in the right pane instead of a preview. See
[The term screens](#the-term-screens).

`grid` similarly ships `livePreviews: true`: its cards show a live mini preview of each item's
own content blocks — the same `EditorProvider` + `BlockPreview.Async` composition the split view
uses, without template resolution, gated behind a shared `IntersectionObserver` so nothing
fetches or renders for a card that isn't near the viewport. An item with no content falls back to
its featured image, and an item with neither falls back to a neutral placeholder box. Turn it off
to get the plain featured-image thumbnail back:

```js
addFilter( 'adminRedesign.layouts', 'my-plugin/static-grid-thumbnails', ( layouts ) => ( {
    ...layouts,
    grid: { ...layouts.grid, livePreviews: false },
} ) );
```

The core [view configuration](#wordpress-71-entity-view-configuration)'s `default_layouts.grid`
can override the same thing more directly, by naming `mediaField` explicitly — an explicit
`mediaField` there wins over `livePreviews` either way.

`table`, `grid` and `list` ship. Adding a layout needs nothing else: the `defaultLayouts` prop
and the URL codec are both derived from this registry, so a new type is immediately valid as
`?layout=…`.

```js
addFilter( 'adminRedesign.layouts', 'my-plugin/compact-table', ( layouts ) => ( {
    ...layouts,
    // Drop the grid, and start the table on fewer columns.
    grid: undefined,
    table: {
        ...layouts.table,
        fields: () => [ 'status', 'date' ],
    },
} ) );
```

Note that the description field is rendered *in addition to* `fields`, not instead of one of
them — a field id used as `descriptionField` must stay out of that layout's `fields` or it
renders twice.

### SlotFills

`HeaderActions` sits in the page header beside "Add new"; `PageExtras` sits below the DataViews
region. **Each screen has its own pair**, so a fill meant for the plugins header does not also appear
on the post list — import the one belonging to the screen you are extending:

| Module | Slot names |
|---|---|
| `admin-pages/admin-redesign-list/slots` | `adminRedesign.HeaderActions` / `.PageExtras` |
| `admin-pages/admin-redesign-terms/slots` | `adminRedesign.terms.HeaderActions` / `.PageExtras` |
| `admin-pages/admin-redesign-plugins/slots` | `adminRedesign.plugins.HeaderActions` / `.PageExtras` |
| `admin-pages/admin-redesign-themes/slots` | `adminRedesign.themes.HeaderActions` / `.PageExtras` |

The term screens share **one** pair across every taxonomy, because one bundle serves them all — a
fill reads `config.taxonomy` to decide whether it belongs on the screen it landed on, which is a
decision only the fill can make.

```jsx
import { HeaderActionsFill } from 'admin-redesign-exploration/assets/js/admin-pages/admin-redesign-list/slots';

const ImportButton = () => (
    <HeaderActionsFill>
        <Button variant="secondary" href={ importerUrl }>Import recipes</Button>
    </HeaderActionsFill>
);
```

## REST API

Post lists read and write core's own `/wp/v2/<rest_base>` route (see
[below](#the-post-lists-on-wpv2)). The plugin's own routes sit under `admin-redesign/v1`. The term
route requires the taxonomy to be in the registry, which is what keeps it from becoming a
general-purpose reader for anything a caller names, including the objects a site deliberately kept
out of the admin.

| Route | Method | Permission |
|---|---|---|
| `/admin-dataviews/terms` | `GET` | the taxonomy's `manage_terms` |
| `/admin-dataviews/saved-filters` | `GET`, `POST` | the post type's `edit_posts` |
| `/admin-dataviews/saved-filters/{id}` | `PUT`, `DELETE` | the post type's `edit_posts` |
| `/admin-dataviews/plugins/update` | `POST` | `update_plugins` **+** the plugin is installed **+** an update is available |
| `/admin-dataviews/themes/activate` | `POST` | `switch_themes` **+** the theme exists **+** `WP_Theme::is_allowed()` |
| `/admin-dataviews/themes/update` | `POST` | `update_themes` **+** the theme exists |
| `/admin-dataviews/themes/{stylesheet}` | `DELETE` | `delete_themes` **+** not the active theme **+** not in use as a parent |

`GET /admin-dataviews/terms` takes `taxonomy` (required), `page`, `perPage`, `search`, `orderby`
(`name`, `slug`, `count`, `description`, `id`), `order`, and `parent`. `parent` deliberately has **no
default**, so "absent" and "`0`" stay different requests: absent means no parent filter, and `0`
means the top level only. `hide_empty` is always false — this is the screen for MANAGING terms, and a
term with no posts is the one most likely to need managing.

There is **no term write route**, on purpose: `/wp/v2/{rest_base}` is fully writable for terms, so
every create, rename, reparent and delete on a term screen goes to core.

### Core settings on `/wp/v2/settings`

The settings screens save core's fields through `/wp/v2/settings`, but core exposes only about 21
of its roughly 80 settings there. Each screen registers the rest of its own options with
`register_setting( …, [ 'show_in_rest' => … ] )`, in the screen's own group, on every request
(REST requests need them too). Those settings then exist on `/wp/v2/settings` for **every** REST
client with `manage_options`, not only for these screens. That is the same capability `options.php`
asks for, but it is a wider surface than core chose, and some of the gaps are deliberate.

Why core keeps the endpoint small, and where that is being discussed:

- **The endpoint is for settable options only.** Read-only and derived values stay out
  ([#38490](https://core.trac.wordpress.org/ticket/38490), 4.7). `url` and `email` are not
  registered at all on multisite, where General Settings cannot change them
  ([#39005](https://core.trac.wordpress.org/ticket/39005)).
- **The controller is security sensitive.** Making settings public or giving them per-setting
  permissions is stuck on information disclosure through response filters, and on `options.php`
  ignoring any permission callback
  ([#48885](https://core.trac.wordpress.org/ticket/48885),
  [#43210](https://core.trac.wordpress.org/ticket/43210)).
- **Some options only work through the classic form.** Core's Abilities API treats the WordPress
  address, the site address and the admin email as read-only, and leaves `gmt_offset` out
  ([WordPress/wordpress-develop#10892](https://github.com/WordPress/wordpress-develop/pull/10892),
  [#66899](https://core.trac.wordpress.org/ticket/66899)). Value rules that `options.php` applies are
  moving into the Settings API
  ([#66900](https://core.trac.wordpress.org/ticket/66900),
  [#66963](https://core.trac.wordpress.org/ticket/66963),
  [#66804](https://core.trac.wordpress.org/ticket/66804)).
- **Open registration with a privileged default role is a known takeover path.** A plugin bug that
  lets someone write any option turns registration on, makes Administrator the default role, and
  signs up. Core 7.0 removed Administrator and Editor from the dropdown
  ([#43936](https://core.trac.wordpress.org/ticket/43936)), and
  [#46744](https://core.trac.wordpress.org/ticket/46744) would enforce it on the option itself.

What the plugin does about each option core leaves out:

| Option | Exposed as | The rule it keeps |
|---|---|---|
| `new_admin_email` | `new_admin_email` | `admin_email` is never written directly. The form writes the pending address, and the plugin attaches core's `update_option_new_admin_email()` on REST requests (it lives in `wp-admin/includes/misc.php`, which REST never loads), so the new address has to confirm, as on the classic screen. |
| `gmt_offset` | `gmt_offset` | Written only together with `timezone`, as `options.php` does. A write with a named `timezone` drops `gmt_offset`, because core works the offset out from the zone. A write without one sets `timezone` to empty, so the offset applies. The value must be between -12 and 14. |
| `home` | `home` | Single site only, like `url`. Shown read-only when `WP_HOME` is defined. |
| `users_can_register`, `default_role` | same | Single site only. The `default_role` enum leaves out the roles in core's `default_role_dropdown_excluded_roles` (Administrator and Editor), so REST cannot set what the classic dropdown cannot. The stored role stays a choice, as in core, and Site Health warns about it. |
| Writing, Reading, Discussion, Media | same names | Plain options, with their types and choices in the schema. `mailserver_pass` is readable by administrators over REST, as it is in the classic form. |

Permalinks and Privacy register nothing: Permalinks saves through core's own handler, and the
privacy policy page is already in core's list.

### The post lists on `/wp/v2`

A post list reads `GET /wp/v2/<rest_base>?context=edit&_embed=author,wp:featuredmedia` with core's
`page` and `per_page`, through core-data, and writes with core's `POST /wp/v2/<rest_base>/<id>`.
What core's route can't express rides along in one `admin_redesign` param (an object), in the
list's own vocabulary; a `rest_{post_type}_query` filter turns it into the query, through the same
[`query_args`](#admin_redesign_query_args) providers. It applies only to post types with a list,
and only for a user with the list's capability.

`admin_redesign` takes `orderby` (`date`, `modified`, `title`, `author`, `slug`, `id`, plus
`menu_order` on hierarchical post types, and sortable meta fields), `order`, `search`, and the
narrowing params:

| Param | Shape | Maps onto |
|---|---|---|
| `status[]` / `statusExclude[]` | status names | `post_status`, the exclude half subtracting from the default scope |
| `author[]` / `authorExclude[]` | user IDs | `author__in` / `author__not_in` |
| `dateBefore` / `dateAfter` | a date | `date_query`, inclusive (core's `date` field filter) |
| `dateMonth` | `YYYYMM`, comma-separated | `date_query`, several months ORed |
| `visibility` | `public`, `private`, `password` | a `posts_where` clause |
| `sticky` | `sticky`, `not_sticky` | `post__in` / `post__not_in` against `sticky_posts` |
| `commentStatus` | `open`, `closed` | a `posts_where` clause |
| *one per taxonomy* | term slugs | `tax_query` |
| *one per filterable meta field* | values | `meta_query` |
| `parent` / `parentFamily` | a post ID | `post_parent`, or the post and its children |
| `hierarchy` | boolean | ask for the tree: see [Hierarchical post types](#hierarchical-post-types) |

The totals are core's `X-WP-Total` and `X-WP-TotalPages`. A tree response reads one page of the
tree with `post__in`, so its totals are set from the tree instead.

Each record then carries an `admin_redesign` field (context `edit`) with what the list shows that a
core record doesn't: term names per taxonomy, meta values keyed by field id with their resolved
images and per-row editability, legacy column cells, visibility, the parent's title, edit, view and
preview links, and in a tree its `level` (its depth in the tree that was returned). It is computed
only for requests that carry `admin_redesign`, or `admin_redesign_row=1` (the list's own writes,
so the saved row comes back whole), so no other REST client pays for it. It is the
[`shape_row`](#admin_redesign_shape_row) output; the client merges it into the record under the
keys the record doesn't already have.

### The plugin and theme write routes

**Only what core cannot do.** `/wp/v2/plugins` already activates, deactivates, deletes and installs,
and the screen uses it for all four; what core has no route for at all is upgrading an installed
plugin, which lives only in `wp_ajax_update_plugin()` behind `admin-ajax.php` and the `updates` nonce.
`/wp/v2/themes` is entirely read-only, so all three theme writes are here.

Each one mirrors its core ajax handler step for step — refresh the update transient, `bulk_upgrade()`
one item, check the skin's result before the upgrader's — with `Automatic_Upgrader_Skin` rather than
`WP_Ajax_Upgrader_Skin`: it is a quiet `WP_Upgrader_Skin` subclass that captures its feedback in
`get_upgrade_messages()` instead of printing it, and it does not assume it is inside an ajax request.
A failure comes back as a `WP_Error` carrying the skin's own last message ("Download failed. Not
Found") in preference to a generic sentence.

Three things are true of every one of them:

- **"There is an update available" is a permission question, not a validation one.** Without it, a
  caller could drive `Plugin_Upgrader` / `Theme_Upgrader` over any installed item at will,
  re-downloading and re-extracting it on demand.
- **Identifiers are resolved by lookup, never by construction.** A plugin key is matched against
  `get_plugins()`; a stylesheet is matched against `wp_get_themes()` keys, and the route pattern
  refuses a slash or a dot before the callback even runs. Both values reach the filesystem, so a path
  assembled from a request parameter is not something this code does.
- **The refusals are 4xx with a reason**, not a 200 with a failure inside it, because they are checked
  in the permission callback.

### Network admin: out of scope

Both screens are **site admin only** — they do not register in the network admin, and core's
`network/plugins.php` and `network/themes.php` keep working untouched. That is a scope decision, not
an oversight: the network screens have different operations (network-activate, enable-for-network) and
no per-site state at all, and `/wp/v2/plugins`' `status` write is per site. Network-admin variants are
future work.

## View persistence

How an editor arranges a screen is a working habit, so it follows them: **layout, visible columns,
sort, page size, media visibility, hierarchy visibility and density are persisted per user** and
restored on the next visit, with no URL parameters involved.

**Page number, search text and active filters are deliberately NOT persisted.** They describe one
particular look at the data rather than a preference about it, they already round-trip through the
URL where they can be shared, and persisting them would mean coming back later to a list that is
silently narrowed with nothing on screen explaining why. Deliberate filter sets are what
[saved filters](#saved-filters) are for.

Storage rides core's preferences system — no custom option, no custom endpoint:

| | |
|---|---|
| Store | `core/preferences` (`@wordpress/preferences`) |
| Scope | `admin-redesign/dataviews` |
| Key | the screen's page slug, e.g. `admin-redesign-page` |
| Persisted to | the `{prefix}persisted_preferences` user meta, via `PUT /wp/v2/users/me` |

Nothing bootstraps the persistence layer here, on purpose. Core registers
`wp-preferences-persistence` as an automatic dependency of `wp-preferences` and attaches an inline
script to that handle which reads the user's meta **server-side**, builds the layer and dispatches
`setPersistenceLayer()`. Any screen that depends on `wp-preferences` gets it — with the data already
inlined, so there is no fetch on first paint and nothing to preload. Calling `setPersistenceLayer()`
ourselves would replace the layer core installed and race any other screen doing the same.

Writes are debounced 500ms and skip no-ops. The layer underneath writes `localStorage` immediately
and debounces the REST call with `keepalive`, so a change survives navigating away straight after
making it.

### Precedence

Most specific wins:

1. **An explicit URL parameter** — `?layout=`, `orderby=`, `per_page=` and friends. A shared link
   always shows what it says.
2. **The actor's persisted preference.**
3. **`default_view`** from the [entity view configuration](#wordpress-71-entity-view-configuration).
4. **The built-in default** from the [layout registry](#adminredesignlayouts).

A configuration describes how a screen should open for somebody who has never arranged it; once
they have, their own choice is the more specific answer.

Every persisted value is re-validated against what exists *now* — a preference outlives the code
that wrote it, so a column whose plugin was deactivated, a layout a filter removed, or a page size
the menu no longer offers is dropped and the next tier applies. A stale preference quietly stops
mattering rather than pinning the screen to something that is gone.

### Clearing it

Per user, from WP-CLI:

```bash
# Everything this plugin remembered for user 1.
wp eval '$m = get_user_meta( 1, $GLOBALS["wpdb"]->get_blog_prefix() . "persisted_preferences", true );
unset( $m["admin-redesign/dataviews"] );
update_user_meta( 1, $GLOBALS["wpdb"]->get_blog_prefix() . "persisted_preferences", $m );'
```

Note that the layer also mirrors preferences into `localStorage` under
`WP_PREFERENCES_USER_{id}`, and restores from whichever copy is newer — so clearing the meta alone
can be undone by a browser that still holds a more recent copy. Clear site data too, or just
rearrange the screen once.

### Reusing it

The hook is in `assets/js/admin-shared/use-persisted-view.js` so every DataViews screen in the
plugin can share one scope and one set of semantics:

```js
import usePersistedView, { prunePersistedView, readPersistedView }
    from '../../admin-shared/use-persisted-view';

// Writing: call with the live view; it persists the durable subset, debounced.
usePersistedView( 'my-screen-slug', view );

// Reading, when resolving the initial view. Prune against what the screen supports —
// anything omitted from `known` rejects the stored value it would have validated.
const persisted = prunePersistedView( readPersistedView( 'my-screen-slug' ), {
    layoutTypes: [ 'table', 'grid' ],
    fieldIds: fields.map( ( field ) => field.id ),
} );
```

## Saved filters

Named filter sets, stored in **user meta** (`admin_redesign_saved_filters`) keyed by
post type — a working habit, not site configuration, so nobody's saved views leak into anyone
else's list.

- Capped at **25 per post type per user.**
- Operators are validated against an allow-list, on **write and on read**: the meta is writable
  by anything holding the user's ID, and a stored set is replayed straight back into query
  arguments.
- IDs are `wp_generate_uuid4()`.

The shelf lives behind the funnel button in the page header: apply, create, rename, update to
match the current view, delete.

## Settings screen

**Settings → Admin DataViews.** One toggle per screen, in three cards: **Post types** ("Use
DataViews for Posts", and so on for every [discovered](#which-post-types-get-a-list) post type),
**Taxonomies** (every [discovered](#which-taxonomies-get-a-screen) taxonomy), and **Admin screens**
(Plugins, Themes).

Stored as one object-typed option, `admin_redesign_settings`, registered with
`register_setting()` on `init` priority 30 with a full `show_in_rest` schema (`properties` per
registered post type and taxonomy plus one per screen, `additionalProperties: false`). Values are the
strings `'1'` and `'0'` — WordPress stores PHP `false` in `wp_options` as `''`, which the settings
endpoint's strict boolean validation rejects.

A post type keys on its own slug; a **taxonomy keys on `taxonomy_{slug}`**, because a `topic` post
type and a `topic` taxonomy is an ordinary thing to have and one flat key space cannot let them
share a key. The post-type keys shipped first and are already in the wild, which is why only one
side is prefixed.

A key with no stored value is **on**: replacing the classic screen is the point of installing this, so
switching one off is the deliberate act. Turning one off restores the classic screen everywhere —
its menu item and its redirect included.

```php
// The reader, for anything that needs to branch on it.
\AdminRedesign\Settings::is_enabled( 'recipe' );
\AdminRedesign\Settings::is_enabled( 'plugins' );

// Taxonomies go through the key builder rather than a hand-written prefix.
\AdminRedesign\Settings::is_enabled(
	\AdminRedesign\Settings::taxonomy_key( 'category' )
);
```

Reads and writes go through the core site entity, so the screen inherits the Site Editor's save
flow — edits are staged in the store, the footer counts them, and `EntitiesSavedStates` performs
the write.

## The `?classic=1` escape hatch

Visiting a replaced screen redirects to its DataViews page. **`?classic=1` always wins**, so the
classic screen is never more than a URL away:

```
/wp-admin/edit.php?classic=1
/wp-admin/edit.php?post_type=recipe&classic=1
/wp-admin/edit-tags.php?taxonomy=category&classic=1
/wp-admin/plugins.php?classic=1
/wp-admin/themes.php?classic=1
```

Every redirect also stands down for a `POST` (a bulk action or a form submission — redirecting it
would discard the request body), for any request carrying a `page` parameter (somebody else's screen
borrowing the file), and when the screen's toggle is off.

Beyond that, each screen bails on the parameters that mean the request is not a plain list view:

| Screen | Also stands down for |
|---|---|
| `edit.php` | an unregistered post type. `post_status` rides along, so a bookmark of the "Drafts" link lands on the same subset. |
| `edit-tags.php` | an unregistered taxonomy, an actor without `manage_terms`, and `action`, `tag_ID`, `_wpnonce`, `message`, `error` — core's delete flow and its results. A result page is the one place the classic table is the only thing that can render what just happened. `s` rides along, so a bookmark of a searched term table lands on the same subset. |
| `plugins.php` | `action`, `action2`, `checked[]`, `plugin`, `_wpnonce` — an operation in flight — **and** `activate`, `activate-multi`, `deactivate`, `deactivate-multi`, `deleted`, `error`, `charsout`, which are its results. Bulk-activating from the classic screen has to land on the classic screen's own notice; a result nobody can read is an operation that silently reports nothing. |
| `themes.php` | `action`, `stylesheet`, `_wpnonce`, `resume` — core's activate/delete/resume flow — plus `activated`, `deleted`, `error`, `enabled`, `disabled` (its results) and `theme` (the theme-details overlay, a classic-screen feature with its own URL). |

The classic table shows a **"Switch to the DataViews list"** bar, so the escape hatch is not a
one-way door.

## Boot requirement and graceful no-op

The screens are `@wordpress/boot` Script-Module SPAs. Support is **feature-detected** —
`function_exists( 'wp_register_script_module' )` plus the presence of core's boot asset manifest
— never version-checked, because boot is experimental and the file is the only honest signal.

On a build without it, `Admin\ScreenManager`, `Admin\TermScreenManager`,
`Admin\ClassicListNotice`, `Admin\TermEditReturnLink`, `Admin\BootPages\PluginsScreen` and
`Admin\BootPages\ThemesScreen` do not register at all: **no menu changes, no redirects, no
menu-highlighting filters.** wp-admin behaves exactly as it does without the plugin installed. That
is the difference between degraded and broken.

The REST routes and the settings registration still load — they are useful to other clients and
harmless on their own — and the settings screen registers its page only when boot is available.

## The app shell

`Admin\Shell` turns the boot screens into one application. Each screen's document still comes from the screen's own request. The shell replaces the generated page's bootstrap, so that the document mounts core's boot app with one route whose stage is the shell's (`assets/js/admin-pages/admin-redesign-shell`). That stage renders whichever screen is current.

Switch it off with the `admin_redesign_app_shell` filter. Every screen then boots on its own, as a document.

```php
add_filter( 'admin_redesign_app_shell', '__return_false' );
```

### How a navigation runs

1. A click on a same-origin wp-admin link is the shell's when the URL looks like a boot screen: its `page` starts with `admin-redesign-`, or its file is one a boot screen draws in place (`users.php`, `options-general.php`, the `admin_redesign_shell_files` filter). URLs with `action`, `_wpnonce` or `classic` are left to the browser, and so are modified clicks, downloads and links with a `target`.
2. The menu's current item moves at the click. The screen's last frame is painted over the stage if this page has shown the screen before. A hairline along the top of the stage appears after 150 ms.
3. The shell fetches the URL, or reuses a document fetched in the last 30 seconds. Resting the pointer on a link for 80 ms, pressing it or focusing it starts the fetch early. Any write through `wp.apiFetch` discards every fetched document, because a write changes what the server would render.
4. From the document it adds the stylesheets and classic scripts the page lacks, in the server's order, and waits for them. It sets the screen's `window.adminRedesign…` config and evaluates the screen's module.
5. The commit happens in one tick. The shell switches other screens' stylesheets off, swaps the body classes, `pagenow` and the server markup around the mount, morphs the toolbar, renders the menu the document carries, sets the title, pushes the URL and swaps the stage. The document's preloaded REST responses answer the screen's requests for the next 10 seconds.

A document that turns out not to be a boot screen, a failed request, a module that fails to load and a script the shell can't account for (see [Third-party code](#third-party-code)) all end the same way. The browser loads the URL.

### What the shell assumes about a screen

- The screen prints its config as an inline script that assigns `window.adminRedesign…`. Every screen in this plugin does.
- The screen's module reads that config once, as it is evaluated. Several screens share a module, so the shell evaluates a module once per config. The first evaluation uses the module's own URL, which the page preloads. Each further config gets the same URL with an `instance` argument. This only works while the config is read in the page's entry chunk and not in a chunk two entries share, which is why the list's lazy preview chunk takes the post type as a prop. The durable fix is to pass config to the stage as props, which means touching every screen's `config.js`.
- A screen's own state lives in boot's route (`p`). When two screens differ in it, the stage holds the new screen until the router has read the new URL, so a screen never mounts with the last screen's filters.

### The admin menu

The server still prints the menu, and that markup stays the source, because plugins add to it in PHP with their own classes, icons and counts. The shell reads it into a model once per document and renders the same markup with React, so core's CSS and the skin's apply unchanged. The shell decides which item is current, opens flyouts and folds the menu. Core's small-screen handlers are delegated to the `<ul>` and keep working.

The current item's submenu opens under it and the last one's closes as one movement, over 220 ms, so the items below slide to where they are going instead of being somewhere else in the next frame. Both are CSS transitions between two states, on the item's `grid-template-rows`. A click halfway turns the movement around from where it is, and a third item can start before the second has settled. The item that was current keeps its submenu in the menu's flow until it has closed, because a flyout has no height to close from. Settled, every item is where the server's menu has it, to the pixel. With `prefers-reduced-motion`, folded, and in core's small-screen menu, nothing moves.

While the menu is moving under a pointer that isn't, the items passing under it don't show as hovered, and none opens its flyout. They are passing by, not being pointed at.

Core's boot router wraps every URL change in a view transition, a 250 ms cross-fade of the whole page during which the page takes no clicks. Between screens the shell answers that one call itself, so the update runs with nothing captured. Otherwise every second click of a quick run through the menu was lost, and the menu cross-faded with a picture of itself while its submenus were moving. Inside a screen, the router's transitions are untouched.

### Isolated documents

The Media Library processes uploads in the browser, which needs a cross-origin isolated document, and a document's isolation is fixed when it loads. So where the browser supports `Document-Isolation-Policy` and client-side media processing is on, every boot screen is sent with the header. Without that, the library would be the one screen that reloads the page on the way in and on the way out.

### Third-party code

A navigation runs the screen's real request, so everything a plugin does in PHP happens as on a page load. What a plugin does in JavaScript is where a page that never reloads differs, and the shell handles it in three ways.

It brings over what it can. Classic scripts and stylesheets new to the page are added in the server's order. `wp_localize_script` data for a script the page already has is replaced with the screen's. Script modules run when the page's import map resolves everything the document's map names. Markup printed straight into the body or `#wpwrap` is added and removed with the screen. Plugins' base64 SVG menu icons are recoloured for the current, hovered and resting states the way `wp.svgPainter` does it.

It leaves alone what scripts did at runtime. Body classes and loose elements are only taken away when the server printed them. `Admin\Shell` records both while the document is still parsing, in `window.adminRedesignShellBody` and `window.adminRedesignShellLoose`.

And it loads the page when it can't account for a script. That is the case for an inline script with no id that the page has never run in any form, a plugin's script module the import map can't resolve, and a script that registers for `DOMContentLoaded` or the window's `load` as it is added. Such a screen is loaded as a page from then on, for the tab's session, and is left by loading a page too, because what its scripts set up can't be taken down. The console says why, once, at info level.

"Never run in any form" compares scripts with their strings and numbers removed. Plugins that load on every admin screen print inline scripts everywhere with the page's URL or a user record in them, WooCommerce's settings and tracking among them. Treating those as new would make every click a page load on most sites.

An audit of twenty popular plugins, in five batches, navigated to every boot screen and compared it with the same screen loaded as a page.

| Active | Screens | Loaded as a page instead | Which |
| --- | --- | --- | --- |
| WooCommerce, Yoast SEO, Akismet | 25 | 4 | Comments, Users and Discussion (a script waiting for the page's load), Permalinks (WooCommerce's inline script) |
| Jetpack, Elementor, ACF, Contact Form 7 | 22 | 4 | Users (Jetpack's script), Profile and Add User (ACF's field setup), Elementor's templates list (its own navigation) |
| AIOSEO, Wordfence, WPForms, WP Mail SMTP | 21 | 0 | |
| Rank Math, MailPoet, Redirection, The Events Calendar | 23 | 2 | The Events Calendar's events list and its categories |
| Site Kit, UpdraftPlus, LiteSpeed Cache, AI, Gutenberg | 21 | 1 | Updates (UpdraftPlus's inline script) |

That is 11 of 112. Most of the eleven are scripts written for the classic screen at the same address, which the new screen has no use for. The shell can't tell, so it takes the safe side.

Every other navigation arrived without a page load and without a console error, pixel-identical to the page load apart from content that loads over seconds. The menu had the server's geometry and icons with all of them active. Plugins' own screens are page loads in both directions, as before.

### Known limits

- Classic screens and other plugins' screens are page loads, in both directions.
- A script the page already has is not run again. One that set itself up for the screen it first loaded on keeps that setup. Inline `before` and `after` scripts for it keep the first screen's values, because unlike localized data they can't be assumed safe to run twice.
- Scripts and styles from earlier screens stay loaded. Stylesheets are switched off, scripts keep running.
- Inline `<style>` elements without an id that only one screen prints are not carried over.
- Core's own script modules are skipped when the import map can't resolve them. That is the block editor's, behind a list's preview.
- Pointing at a link costs the server one render of that screen. A plugin that counts admin page views or marks a notice as seen on render will do so then.
- Focus stays on the link that was clicked. The new screen's title is announced.
- `Admin\Shell` keeps core's user-settings clock (`userSettings.time`) current from each fetched document. Without it, folding the menu a second time in a page that never reloads would be thrown away by the server.

## Classic chrome

The boot screens get a neutral backdrop behind a white, rounded-corner panel for free, from
core's own `@wordpress/boot` script module. `Admin\ClassicChrome` enqueues `classic-chrome.css` —
plain CSS, no boot involved — to give the rest of wp-admin (Dashboard, Settings, Tools, the
classic list tables) the same frame, so the two kinds of screen read as one surface instead of two
different products.

It stands down anywhere the frame would be wrong: this plugin's own boot pages (already framed by
core), the block editor and the Site Editor (no classic `.wrap` to frame), and the network admin.
It also stands down with everything else that depends on boot support — see the previous section —
since without a boot screen anywhere in the install there is no look for the classic screens to
match.

Opt out with a filter:

```php
add_filter( 'admin_redesign_classic_chrome', '__return_false' );
```

Every boot screen already has its own frame and is left alone: this plugin's, core's (Fonts, Connectors) and other plugins' (Jetpack, the AI plugin). They are found by the `{page}-wp-admin-prerequisites` script each generated boot page enqueues. A boot screen built some other way can be excluded by `$pagenow` through `admin_redesign_classic_chrome_excluded_screens`:

```php
add_filter(
	'admin_redesign_classic_chrome_excluded_screens',
	function ( array $screens ): array {
		$screens[] = 'my-boot-page.php';
		return $screens;
	}
);
```

Screens a plugin draws itself are not framed either: a registered plugin page (`admin.php?page=…`, `options-general.php?page=…`) and the list of a post type or taxonomy core doesn't ship. Plugins build those for core's plain content area, with headers above it, sticky bars and full-height layouts, and the frame broke most of them. In a dark colour scheme they stay light, with only the toolbar and menu dark. A plugin screen built from core's own `.wrap` markup takes the frame, and the dark repaint, well; opt it in:

```php
add_filter(
	'admin_redesign_classic_chrome_plugin_screen',
	function ( bool $framed, ?WP_Screen $screen ): bool {
		return 'settings_page_my-plugin' === $screen?->id ? true : $framed;
	},
	10,
	2
);
```

## Version badge

The classic chrome hides the admin footer, and boot screens never render one, so the WordPress version readout it carried is gone. `Admin\VersionBadge` puts it back as a small floating "i" badge in the corner of every site-admin screen, classic and boot alike, with the version details in a tooltip on hover or keyboard focus. Like the chrome, it stands down without boot support.

```php
// Drop the badge.
add_filter( 'admin_redesign_version_badge', '__return_false' );

// Change the plain-text lines its tooltip lists.
add_filter(
	'admin_redesign_version_badge_items',
	function ( array $items ): array {
		return $items;
	}
);
```

## Toolbar and menu skin

The frame around the screens still wore core's older look: the toolbar and the admin menu.
`Admin\ChromeSkin` restyles both in the WordPress design system's vocabulary (`--wpds-*` tokens,
the admin accent colour), so they match the boot screens:

- **Items** are rounded surfaces, lit by a background on hover rather than turning their text blue.
  Every icon sits in one 24px box, whether it is core's SVG, a dashicon, or a plugin's own icon, so
  icons and labels line up from item to item.
- **The current menu item** is an accent pill, like the Site Editor's sidebar, instead of a
  full-width bar with a notch. Its submenu stays on the menu's surface, rows starting on the label
  line.
- **Menus** (the toolbar's dropdowns and the admin menu's flyouts) are popovers: rounded, raised,
  with rounded rows, a chevron for a submenu, and the label of a row without an icon on the same
  line as the rows that have one. They fade in, unless reduced motion is asked for.
- **Counts** (updates, comments, plugin counters) are one pill, and a zero count shows none.
- **Details:** the command palette's shortcut reads as a key, a long site name is truncated, and
  focus shows the design system's ring.

**Nothing changes size.** The toolbar stays 32px (46px on mobile), so `--wp-admin--admin-bar--height`
and the `html` margin core sets for themes stay right; the admin menu stays 160px, 36px folded.
Both skins apply from 783px up — core's mobile toolbar and menu keep their own layout.

The toolbar skin loads wherever the toolbar shows, the frontend included, and brings core's
`wp-theme` stylesheet (the design tokens) with it.

Like the classic chrome, it stands down without boot support. Opt out with a filter:

```php
add_filter( 'admin_redesign_chrome_skin', '__return_false' );
```

## Plugin lifecycle hooks

Fired from `src/Core/PluginCore.php`:

- `admin_redesign_loaded` (action): the plugin has loaded.
- `admin_redesign_init_priority` (filter): the `init` priority the plugin boots at. Default `8`.
- `admin_redesign_before_init` / `admin_redesign_init` (actions): before and after the plugin's modules initialise.

## Development

Needs Node 22.13+ (`.nvmrc` pins 24).

```bash
npm install
npm run build
npm start      # watch
npm run wp-env start   # a local WordPress with the plugin active
```

The build is Vite+ (`vp`) through `@10up/wp-vite-plugins`. See
[`assets/js/README.md`](assets/js/README.md) for how the boot pages are wired, why one built
list bundle serves every registered post type and one terms bundle every taxonomy, and why
`loader.js` is generated rather than authored.

`dist/` is not committed. `.github/workflows/build.yml` builds every pull request, and on a push to
`main` it runs `bin/package.sh` and commits the installable plugin to the `built` branch, which the
Playground blueprint and the zip download use. Run `npm run build && bin/package.sh <dir>` to get
the same package locally.

### Visual check and load timings

Both run against a local wp-env seeded with fixed content, inside Playwright's Linux Docker image,
so they need Docker and a running env:

```bash
npm run wp-env start
npm run seed          # empties the site, then adds the same posts, pages, users and images every time
```

**Visual check.** `npm run test:visual` opens every boot screen in each colour scheme the plugin
offers (Default, Paper, Stone, Night, Slate), the Posts split view included, and compares it with
the baseline in `tests/visual/__screenshots__/<scheme>/`. The version badge, dates and the
environment-dependent parts of Site Health and Updates are masked. Add Plugins and Add Themes are not in the
check: what they show is the directories', which change by the hour. Each screen also gets a check
that holds in any scheme: no large near-black area inside the content on Paper and Stone, and no
large near-white area in the chrome on Default, Night and Slate. Images and the post preview are
exempt, because they show the site's own content. The Visual workflow runs the same check on every
pull request; a failing run uploads the report with the expected, actual and diff images.

After a change you meant to make, regenerate the baselines and commit them with it:

```bash
npm run test:visual:update
npm run test:visual:update -- --grep "posts-split"   # only some screens
```

The baselines come from WordPress 7.2 (the workflow pins it with `WP_ENV_CORE`) and from the amd64
image GitHub's runners use, so on Apple silicon the check runs emulated and takes a minute or two.
`npx playwright show-report` opens the last run's report.

**Load timings.** `npm run perf:timing` reports, for each boot screen, the median cold-load time
from navigation start to the first byte, DOMContentLoaded and the first row, card, field or
settings section. It is a report, not a check: the numbers are too noisy to fail a build on, so
compare two runs on the same machine. Turn `SCRIPT_DEBUG` off first, or it measures unminified
scripts. `RUNS` sets the runs per screen (5), and `LATENCY` adds a round trip in milliseconds to
every request, to model a remote server:

```bash
npx wp-env run cli wp config set SCRIPT_DEBUG false --raw
RUNS=9 LATENCY=150 npm run perf:timing
```

### Releases

Releases are managed with [Changesets](https://github.com/changesets/changesets). A pull request
that changes what the plugin does adds a changeset (`npx changeset`), describing the change for the
changelog; one that changes nothing a user would notice adds an empty one
(`npx changeset --empty`). The Build workflow fails a pull request without either.

On `main`, `.github/workflows/release.yml` gathers the pending changesets into a **Version
Packages** pull request. Merging it:

1. bumps the version in `package.json`, the plugin header and `ADMIN_REDESIGN_VERSION`
   (`bin/sync-version.mjs`);
2. adds the release's entries to `CHANGELOG.md`, with links to the pull requests;
3. tags `vX.Y.Z` and publishes a GitHub Release with those notes and
   `admin-redesign-exploration-X.Y.Z.zip`, the installable plugin (`bin/release.sh`).

The plugin has no PHP dependencies: `admin-redesign-exploration.php` registers a PSR-4 autoloader
for `AdminRedesign\` → `src/`, and `src/Core/PluginCore.php` lists every module it boots.

