/**
 * Runtime configuration for the Plugins boot page.
 *
 * `window.adminRedesignPlugins` is printed by
 * `src/Admin/BootPages/PluginsScreen.php` on the synthetic `-prerequisites` carrier script, so it
 * is always present before any route module evaluates.
 *
 * Every value has a shape-preserving fallback so a stale build cannot throw, but the server
 * payload is the authority — the update map, the icons and the plugins' own row links describe
 * this install, and no default here can guess them.
 *
 * **Row ids are extension-less plugin paths** (`akismet/akismet`), because that is what
 * `/wp/v2/plugins` reports in its `plugin` property: core's controller does
 * `substr( $file, 0, -4 )`. Every map in this payload is keyed the same way, so a lookup is
 * `CONFIG.icons[ item.plugin ]` with nothing in between.
 */

/**
 * Normalize a raw payload into the config shape.
 *
 * @param {object} raw The localized payload.
 * @returns {object} Config.
 */
function normalize(raw) {
	return {
		pageSlug: raw.pageSlug ?? 'admin-redesign-plugins',
		pageTitle: raw.pageTitle ?? '',
		classicUrl: raw.classicUrl ?? '',
		adminUrl: raw.adminUrl ?? '/wp-admin/',
		installUrl: raw.installUrl ?? '',
		updatePath: raw.updatePath ?? '/admin-redesign/v1/admin-dataviews/plugins/update',
		// `{ [plugin]: { newVersion, url } }` for the plugins with an update pending.
		updates: raw.updates && typeof raw.updates === 'object' ? raw.updates : {},
		// `{ [plugin]: iconUrl }`: api.wordpress.org's icon, else the plugin's own bundled
		// `assets/icon.svg` (or `icon-256x256.png` / `icon-128x128.png`) — see `PluginIcons`. A plugin with none is absent, and gets an
		// initials tile.
		icons: raw.icons && typeof raw.icons === 'object' ? raw.icons : {},
		// `{ [plugin]: [ { label, url } ] }` — the plugins' own row links ("Settings", "Docs"),
		// parsed out of the real `plugin_action_links` filters server-side.
		actionLinks: raw.actionLinks && typeof raw.actionLinks === 'object' ? raw.actionLinks : {},
		statuses: Array.isArray(raw.statuses) ? raw.statuses : [],
		isMultisite: raw.isMultisite === true,
		capabilities: raw.capabilities ?? {},
	};
}

/**
 * The localized server payload, normalized.
 *
 * Mutable on purpose: `refreshConfig()` replaces its values in place after a chrome refresh, so
 * every module holding this object reads the fresh payload — a newly activated plugin's row links
 * only exist in a render made after it was loaded.
 */
export const CONFIG = normalize(window.adminRedesignPlugins ?? {});

/**
 * Replace the config with a fresh payload, read out of a re-fetched copy of this page.
 *
 * The payload is printed as `window.adminRedesignPlugins = {…};` in the carrier script's
 * `-before` inline script; the JSON is parsed out of it rather than evaluated.
 *
 * @param {Document} doc The fetched page.
 * @returns {boolean} Whether a payload was found and applied.
 */
export function refreshConfig(doc) {
	const text = doc.getElementById(
		'admin-redesign-plugins-prerequisites-js-before',
	)?.textContent;
	const match = text?.match(/adminRedesignPlugins\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);

	if (!match) {
		return false;
	}

	try {
		Object.assign(CONFIG, normalize(JSON.parse(match[1])));
		return true;
	} catch {
		return false;
	}
}

/**
 * Status filter elements, as `{ value, label }` pairs.
 */
export const STATUS_ELEMENTS = CONFIG.statuses;

/**
 * Whether the actor may activate and deactivate plugins — the capability that gates the screen
 * itself, so this is normally true wherever the screen is reachable at all.
 *
 * @returns {boolean} True when the write affordances should be offered.
 */
export const canActivate = () => CONFIG.capabilities.activate !== false;

/**
 * Whether the actor may update plugins.
 *
 * @returns {boolean} True when the update action should be offered.
 */
export const canUpdate = () => CONFIG.capabilities.update === true;

/**
 * Whether the actor may delete plugins.
 *
 * @returns {boolean} True when the delete action should be offered.
 */
export const canDelete = () => CONFIG.capabilities.delete === true;

/**
 * Whether the actor may install plugins.
 *
 * @returns {boolean} True when the "Add new" button should be offered.
 */
export const canInstall = () => CONFIG.capabilities.install === true;

/**
 * The update available for one plugin, or null.
 *
 * @param {object} item Row.
 * @returns {{newVersion: string, url: string}|null} Update info.
 */
export function updateFor(item) {
	return CONFIG.updates[item?.plugin] ?? null;
}

/**
 * The icon URL for one plugin, or an empty string.
 *
 * @param {object} item Row.
 * @returns {string} Icon URL.
 */
export function iconFor(item) {
	return CONFIG.icons[item?.plugin] ?? '';
}

/**
 * The plugin's own row links, as `{ label, url }` pairs.
 *
 * @param {object} item Row.
 * @returns {Array<{label: string, url: string}>} Links.
 */
export function actionLinksFor(item) {
	const links = CONFIG.actionLinks[item?.plugin];

	return Array.isArray(links) ? links : [];
}

/**
 * Every distinct row-link label on this install, in first-seen order.
 *
 * The dynamic actions are built from this rather than from a single row: DataViews takes ONE
 * action list for the whole screen and asks each action whether it is eligible for a row, so
 * "Settings" has to exist as an action before any particular plugin's row is considered.
 *
 * @returns {string[]} Labels.
 */
export function actionLinkLabels() {
	const labels = [];

	Object.values(CONFIG.actionLinks).forEach((links) => {
		(Array.isArray(links) ? links : []).forEach(({ label }) => {
			if (label && !labels.includes(label)) {
				labels.push(label);
			}
		});
	});

	return labels;
}
