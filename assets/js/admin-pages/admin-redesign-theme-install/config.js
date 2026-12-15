/**
 * The Add Themes screen's config, as `ThemeInstallScreen::get_app_config()` printed it.
 *
 * Read once, as this module is evaluated, and only from the page's entry chunk (see the app shell
 * note in assets/js/README.md).
 */

const raw = window.adminRedesignThemeInstall ?? {};

export const CONFIG = {
	title: raw.title ?? '',
	classicUrl: raw.classicUrl ?? '',
	themesUrl: raw.themesUrl ?? '',
	// `{ id, label, url? }`: the directory's lists, then any tab a plugin added, as a link.
	tabs: Array.isArray(raw.tabs) ? raw.tabs : [],
	// `{ label, features: [ { id, label } ] }`: the Feature Filter's groups.
	features: Array.isArray(raw.features) ? raw.features : [],
	directoryPath: raw.directoryPath ?? '/admin-redesign/v1/admin-dataviews/theme-directory',
	activatePath: raw.activatePath ?? '/admin-redesign/v1/admin-dataviews/themes/activate',
	perPage: raw.perPage ?? 24,
	favoritesUser: raw.favoritesUser ?? '',
	// `{ action, nonce }` of core's upload form, or null when the person may not upload.
	upload: raw.upload ?? null,
};

/** The lists the page draws itself, in order. */
export const LISTS = CONFIG.tabs.filter((tab) => !tab.url).map((tab) => tab.id);

/** The list the screen opens on. */
export const DEFAULT_LIST = LISTS[0] ?? 'popular';

/** Every feature the filter offers, by id. */
export const FEATURE_LABELS = Object.fromEntries(
	CONFIG.features.flatMap((group) => group.features.map((feature) => [feature.id, feature.label])),
);
