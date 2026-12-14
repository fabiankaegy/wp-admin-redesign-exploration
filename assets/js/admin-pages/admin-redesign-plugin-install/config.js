/**
 * The Add Plugins screen's config, as `PluginInstallScreen::get_app_config()` printed it.
 *
 * Read once, as this module is evaluated, and only from the page's entry chunk (see the app shell
 * note in assets/js/README.md).
 */

const raw = window.adminRedesignPluginInstall ?? {};

export const CONFIG = {
	title: raw.title ?? '',
	classicUrl: raw.classicUrl ?? '',
	pluginsUrl: raw.pluginsUrl ?? '',
	// `{ id, label, url? }`: the directory's lists, then any tab a plugin added, as a link.
	tabs: Array.isArray(raw.tabs) ? raw.tabs : [],
	directoryPath: raw.directoryPath ?? '/admin-redesign/v1/admin-dataviews/plugin-directory',
	updatePath: raw.updatePath ?? '/admin-redesign/v1/admin-dataviews/plugins/update',
	perPage: raw.perPage ?? 24,
	favoritesUser: raw.favoritesUser ?? '',
	// `{ action, nonce }` of core's upload form, or null when the person may not upload.
	upload: raw.upload ?? null,
};

/** The lists the page draws itself, in order. */
export const BROWSE_TABS = CONFIG.tabs.filter((tab) => !tab.url).map((tab) => tab.id);

/** The list the screen opens on. */
export const DEFAULT_TAB = BROWSE_TABS[0] ?? 'featured';
