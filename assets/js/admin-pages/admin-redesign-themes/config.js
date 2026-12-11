/**
 * Runtime configuration for the Themes boot page.
 *
 * `window.adminRedesignThemes` is printed by `src/Admin/BootPages/ThemesScreen.php` on the
 * synthetic `-prerequisites` carrier script, so it is always present before any route module
 * evaluates.
 *
 * Every value has a shape-preserving fallback so a stale build cannot throw, but the server payload
 * is the authority.
 *
 * **Row ids are stylesheets** (`twentytwentyfive`), which is what `/wp/v2/themes` reports in its
 * `stylesheet` property and what core-data uses as the entity key. Every map here is keyed the same
 * way, so a lookup is `CONFIG.updates[ item.stylesheet ]` with nothing in between.
 */

const raw = window.adminRedesignThemes ?? {};

/**
 * The localized server payload, normalized.
 */
export const CONFIG = {
	pageSlug: raw.pageSlug ?? 'admin-redesign-themes',
	pageTitle: raw.pageTitle ?? '',
	classicUrl: raw.classicUrl ?? '',
	adminUrl: raw.adminUrl ?? '/wp-admin/',
	installUrl: raw.installUrl ?? '',
	// Base path of this plugin's own theme routes: `/activate`, `/update` and `DELETE /{stylesheet}`
	// all hang off it. `/wp/v2/themes` is read-only, so there is no core endpoint to write through.
	restBase: raw.restBase ?? '/admin-redesign/v1/admin-dataviews/themes',
	// The active theme's stylesheet. Also readable from a row's `status`, but the screen needs it
	// before any row has arrived, to pin the active card to the front of the default view.
	activeTheme: raw.activeTheme ?? '',
	// `{ [stylesheet]: { newVersion, url } }` for the themes with an update pending.
	updates: raw.updates && typeof raw.updates === 'object' ? raw.updates : {},
	// `{ [stylesheet]: { customize, siteEditor? } }` — the per-theme URLs only PHP can build.
	themeUrls: raw.themeUrls && typeof raw.themeUrls === 'object' ? raw.themeUrls : {},
	statuses: Array.isArray(raw.statuses) ? raw.statuses : [],
	siteEditorUrl: raw.siteEditorUrl ?? '',
	capabilities: raw.capabilities ?? {},
};

/**
 * Status filter elements, as `{ value, label }` pairs.
 */
export const STATUS_ELEMENTS = CONFIG.statuses;

/**
 * Whether the actor may switch themes — the capability that gates the screen itself.
 *
 * @returns {boolean} True when the activate action should be offered.
 */
export const canSwitch = () => CONFIG.capabilities.switch !== false;

/**
 * Whether the actor may update themes.
 *
 * @returns {boolean} True when the update action should be offered.
 */
export const canUpdate = () => CONFIG.capabilities.update === true;

/**
 * Whether the actor may delete themes.
 *
 * @returns {boolean} True when the delete action should be offered.
 */
export const canDelete = () => CONFIG.capabilities.delete === true;

/**
 * Whether the actor may open the Customizer.
 *
 * @returns {boolean} True when the customize action should be offered.
 */
export const canCustomize = () => CONFIG.capabilities.customize === true;

/**
 * Whether the actor may install themes.
 *
 * @returns {boolean} True when the "Add new" button should be offered.
 */
export const canInstall = () => CONFIG.capabilities.install === true;

/**
 * The update available for one theme, or null.
 *
 * @param {object} item Row.
 * @returns {{newVersion: string, url: string}|null} Update info.
 */
export function updateFor(item) {
	return CONFIG.updates[item?.stylesheet] ?? null;
}

/**
 * The extra URLs for one theme.
 *
 * @param {object} item Row.
 * @returns {{customize?: string, siteEditor?: string}} URLs.
 */
export function urlsFor(item) {
	return CONFIG.themeUrls[item?.stylesheet] ?? {};
}

/**
 * The best "design this theme" destination for one theme, or an empty string.
 *
 * The Site Editor for the active block theme, the Customizer for everything else. Not a choice
 * between two equally good options: the Site Editor only ever edits the ACTIVE theme, so it is
 * simply not available for the others, and a classic theme has no Site Editor at all.
 *
 * @param {object} item Row.
 * @returns {string} Admin URL, or an empty string when there is nothing to open.
 */
export function designUrlFor(item) {
	const urls = urlsFor(item);

	return urls.siteEditor || urls.customize || '';
}

/**
 * One theme's REST path, for the delete route.
 *
 * @param {object} item Row.
 * @returns {string} REST path.
 */
export const itemPath = (item) => `${CONFIG.restBase}/${item?.stylesheet ?? ''}`;
