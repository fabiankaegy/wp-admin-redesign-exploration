/**
 * The boot screens the visual check and the load timings visit, and the colour schemes the
 * plugin offers. Paths are relative to /wp-admin/ on the seeded site (tests/seed.php).
 */

const posts = ( layout ) => 'admin.php?page=admin-redesign-post&p=' + encodeURIComponent( `/?layout=${ layout }` );

export const SCREENS = {
	'posts-table': posts( 'table' ),
	'posts-split': posts( 'list' ),
	pages: 'admin.php?page=admin-redesign-page',
	media: 'admin.php?page=admin-redesign-media',
	'media-new': 'media-new.php',
	'attachment-edit': 'post.php?post=1&action=edit',
	categories: 'edit.php?page=admin-redesign-terms-category',
	'term-edit': 'term.php?taxonomy=category&tag_ID=12',
	comments: 'edit-comments.php',
	users: 'users.php',
	'user-new': 'user-new.php',
	'user-edit': 'user-edit.php?user_id=7',
	profile: 'profile.php',
	plugins: 'admin.php?page=admin-redesign-plugins',
	themes: 'admin.php?page=admin-redesign-themes',
	'settings-admin-dataviews': 'options-general.php?page=admin-redesign-settings',
	'settings-general': 'options-general.php',
	'settings-writing': 'options-writing.php',
	'settings-reading': 'options-reading.php',
	'settings-discussion': 'options-discussion.php',
	'settings-media': 'options-media.php',
	'settings-permalink': 'options-permalink.php',
	'settings-privacy': 'options-privacy.php',
	tools: 'tools.php',
	export: 'export.php',
	import: 'import.php',
	'export-personal-data': 'export-personal-data.php',
	'erase-personal-data': 'erase-personal-data.php',
	'site-health': 'site-health.php',
	updates: 'update-core.php',
	'privacy-policy-guide': 'privacy-policy-guide.php',
	'authorize-application': 'authorize-application.php?app_name=Example%20App&success_url=https%3A%2F%2Fapp.example.com%2Fcallback',
};

/**
 * The first element that means a screen has loaded: a row, card or field, an empty state, or a
 * settings section. The skeleton and the page header don't count.
 */
export const READY = [
	'.dataviews-view-table tbody tr',
	'.dataviews-view-grid__card',
	'.dataviews-view-list__item',
	'.dataviews-no-results',
	'.dataforms-layouts-regular__field',
	'.admin-redesign-settings-section',
	'.admin-redesign-site-health__summary',
	'.admin-redesign-import__card',
	'.admin-redesign-media-new__drop',
].join( ', ' );

/**
 * `ColorSchemes::SCHEMES` and the colour of each one's chrome (toolbar, menu, frame). Default has
 * dark chrome around light content; Night and Slate are dark throughout.
 */
export const SCHEMES = {
	modern: 'dark',
	'redesign-paper': 'light',
	'redesign-stone': 'light',
	'redesign-night': 'dark',
	'redesign-slate': 'dark',
};

/** Chromium flags for bin/playwright.sh: the site's localhost URLs go to the WordPress container. */
export const CHROMIUM_ARGS = process.env.WP_HOST_RULES ? [ `--host-resolver-rules=${ process.env.WP_HOST_RULES }` ] : [];

export const BASE_URL = process.env.WP_BASE_URL || 'http://localhost:8888';
