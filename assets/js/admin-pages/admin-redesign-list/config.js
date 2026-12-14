/**
 * Runtime configuration for a list boot page.
 *
 * `window.adminRedesignList` is printed by
 * `src/Admin/BootPages/ListScreen.php` on the synthetic `-prerequisites` carrier
 * script, so it is always present before any route module evaluates. Only one list is on
 * screen at a time, which is why the global has no post type in its name.
 *
 * Every value has a shape-preserving fallback so a stale build cannot throw, but the
 * server payload is the authority — a plugin that added a taxonomy or a capability flag
 * through the config filter is describing this site, and no default here can guess it.
 */

import { __ } from '@wordpress/i18n';

import { normalizeMetaEntries } from '../../admin-shared/meta-fields';

const raw = window.adminRedesignList ?? {};

/**
 * The localized server payload, normalized.
 */
export const CONFIG = {
	postType: raw.postType ?? 'post',
	pageSlug: raw.pageSlug ?? '',
	pageTitle: raw.pageTitle ?? '',
	menuTitle: raw.menuTitle ?? '',
	singularLabel: raw.singularLabel ?? 'post',
	restPath: raw.restPath ?? '',
	savedFiltersPath: raw.savedFiltersPath ?? '/admin-redesign/v1/admin-dataviews/saved-filters',
	// Core collection base, for the trash action's DELETE.
	restBase: raw.restBase ?? 'posts',
	classicUrl: raw.classicUrl ?? '',
	newUrl: raw.newUrl ?? '',
	hideDefaultNewButton: raw.hideDefaultNewButton === true,
	statuses: Array.isArray(raw.statuses) ? raw.statuses : [],
	// Authors as filter elements, the current user first as "Mine". Never empty for a logged-in
	// actor, and possibly only "Mine" — see ListScreen::get_author_elements().
	authors: Array.isArray(raw.authors) ? raw.authors : [],
	currentUserId: typeof raw.currentUserId === 'string' ? raw.currentUserId : '',
	statusCounts: raw.statusCounts && typeof raw.statusCounts === 'object' ? raw.statusCounts : {},
	// Months this post type has content in, newest first, as `YYYYMM` values. Empty when the site
	// short-circuited core's own months query — see Providers\DateProvider.
	dates: Array.isArray(raw.dates) ? raw.dates : [],
	supportsSticky: raw.supportsSticky === true,
	supportsComments: raw.supportsComments === true,
	taxonomies: raw.taxonomies && typeof raw.taxonomies === 'object' ? raw.taxonomies : {},
	legacyColumns: Array.isArray(raw.legacyColumns) ? raw.legacyColumns : [],
	meta: Array.isArray(raw.meta) ? raw.meta : [],
	// The meta field whose image stands in for the featured image as every layout's media slot,
	// or null. Validated against the registered fields server-side, so it either names a field or
	// is absent — see MetaProvider::get_primary_image_field().
	primaryImageField:
		typeof raw.primaryImageField === 'string' && raw.primaryImageField
			? raw.primaryImageField
			: null,
	hierarchical: raw.hierarchical === true,
	supportsThumbnail: raw.supportsThumbnail !== false,
	perPageDefault: raw.perPageDefault ?? 20,
	perPageMax: raw.perPageMax ?? 100,
	savedFilters: Array.isArray(raw.savedFilters) ? raw.savedFilters : [],
	adminUrl: raw.adminUrl ?? '/wp-admin/',
	/*
	 * WordPress 7.1's `wp_get_entity_view_config( 'postType', … )` for this post type, or null
	 * on an older build. Shaped by the CORE `get_entity_view_config_posttype_{postType}` filter,
	 * which is what lets a site configure these screens without knowing this plugin exists.
	 *
	 * Untranslated on purpose: it names CORE field ids, so every field id in it is validated
	 * against the fields actually registered on the screen before it is used (see layouts.js).
	 */
	viewConfig: raw.viewConfig && typeof raw.viewConfig === 'object' ? raw.viewConfig : null,
	// Split-view preview canvas. A template-wrapped preview needs a block theme; without one the
	// canvas previews the content on its own.
	isBlockTheme: raw.isBlockTheme === true,
	frontPageId: parseInt(raw.frontPageId, 10) || 0,
	postsPageId: parseInt(raw.postsPageId, 10) || 0,
	previewSettings:
		raw.previewSettings && typeof raw.previewSettings === 'object' ? raw.previewSettings : null,
	capabilities: raw.capabilities ?? {},
};

/**
 * Status filter elements, as `{ value, label }` pairs.
 *
 * Derived from `get_post_stati()` server-side, so a custom status registered with
 * `show_in_admin_status_list` is here without this file knowing it exists.
 */
export const STATUS_ELEMENTS = CONFIG.statuses;

/**
 * Author filter elements, as `{ value, label }` pairs — the value is the user ID as a string.
 *
 * The first entry is the current user, labelled "Mine": the classic list's own affordance, carried
 * over as an element rather than a separate control so it stacks with every other filter.
 */
export const AUTHOR_ELEMENTS = CONFIG.authors;

/**
 * Month filter elements, as `{ value, label }` pairs — the value is `YYYYMM`, the shape the classic
 * list's `m` parameter used.
 */
export const DATE_ELEMENTS = CONFIG.dates;

/**
 * Visibility filter elements.
 *
 * Not from the server: these three are core concepts with fixed names, and the only thing the
 * server could add is a translation this file can do itself.
 *
 * @returns {Array<{value: string, label: string}>} Elements.
 */
export const getVisibilityElements = () => [
	{ value: 'public', label: __('Public', 'admin-redesign-exploration') },
	{ value: 'private', label: __('Private', 'admin-redesign-exploration') },
	{ value: 'password', label: __('Password protected', 'admin-redesign-exploration') },
];

/**
 * Sticky filter elements.
 *
 * @returns {Array<{value: string, label: string}>} Elements.
 */
export const getStickyElements = () => [
	{ value: 'sticky', label: __('Sticky', 'admin-redesign-exploration') },
	{ value: 'not_sticky', label: __('Not sticky', 'admin-redesign-exploration') },
];

/**
 * Comment-status filter elements. The values are the stored ones, so the row, the filter and the
 * database all say the same word.
 *
 * @returns {Array<{value: string, label: string}>} Elements.
 */
export const getCommentStatusElements = () => [
	{ value: 'open', label: __('Open', 'admin-redesign-exploration') },
	{ value: 'closed', label: __('Closed', 'admin-redesign-exploration') },
];

/**
 * Statuses the list shows before any filter is applied — everything but trash.
 *
 * Kept in sync with `ListScreen::get_default_statuses()`: the server applies this same
 * scope when a request sends no status filter, and the URL codec uses it to decide when a
 * status filter is at its default and can be omitted from the URL.
 */
export const DEFAULT_STATUSES = STATUS_ELEMENTS.map((element) => element.value).filter(
	(value) => value !== 'trash',
);

/**
 * Taxonomy entries as a list, in payload order.
 *
 * @returns {Array<{fieldId: string, taxonomy: string, label: string, elements: Array, hierarchical: boolean}>} Taxonomy entries.
 */
export function getTaxonomyEntries() {
	return Object.entries(CONFIG.taxonomies).map(([fieldId, entry]) => ({
		fieldId,
		taxonomy: entry?.taxonomy ?? fieldId,
		label: entry?.label ?? fieldId,
		elements: Array.isArray(entry?.elements) ? entry.elements : [],
		hierarchical: entry?.hierarchical === true,
		// The key this taxonomy's term IDs live under in a core REST post response — `post_tag`
		// is exposed as `tags`, so it is not derivable from the slug.
		restBase: entry?.restBase ?? entry?.taxonomy ?? fieldId,
	}));
}

/**
 * Legacy admin-column entries — classic `manage_*_columns` columns this plugin's
 * `LegacyColumnsProvider` discovered and diffed against the columns already modeled elsewhere,
 * as a list in payload order.
 *
 * @returns {Array<{id: string, label: string}>} Legacy column entries.
 */
export function getLegacyColumnEntries() {
	return CONFIG.legacyColumns
		.map((entry) => ({
			id: entry?.id ?? '',
			label: entry?.label ?? entry?.id ?? '',
		}))
		.filter((entry) => entry.id !== '');
}

/**
 * Registered post meta entries — the fields `MetaProvider` derived from the meta core's own REST
 * post controller exposes for this post type, as a list in payload order.
 *
 * @returns {Array<object>} Meta entries.
 */
export function getMetaEntries() {
	return normalizeMetaEntries(CONFIG.meta);
}

/**
 * Statuses a form may assign, as `{ value, label }` pairs.
 *
 * Trash is excluded: moving something to the trash is a lifecycle transition with its own
 * confirmation and its own audit trail, so it stays a row action rather than becoming an entry in
 * a dropdown somebody can hit by accident. `auto-draft` is excluded because it is a state
 * WordPress assigns, not one an editor chooses.
 *
 * @returns {Array<{value: string, label: string}>} Status elements.
 */
export function getAssignableStatuses() {
	return STATUS_ELEMENTS.filter(
		(element) => 'trash' !== element.value && 'auto-draft' !== element.value,
	);
}

/**
 * Whether the actor may write to this post type at all.
 *
 * The list itself is capability-scoped server-side; this only decides whether the write
 * affordances are rendered, so a read-only actor is not offered buttons that would 403.
 *
 * @returns {boolean} True when writes are permitted.
 */
export const canEdit = () => CONFIG.capabilities.edit !== false;

/**
 * Whether the actor may trash items of this post type.
 *
 * @returns {boolean} True when the trash action should be offered.
 */
export const canDelete = () => CONFIG.capabilities.delete === true;

/**
 * The core REST path for one item, used by the trash action.
 *
 * @param {number|string} id Post ID.
 * @returns {string} REST path.
 */
export const itemPath = (id) => `/wp/v2/${CONFIG.restBase}/${id}`;

/**
 * The core REST path for the whole collection, which is what a create writes to.
 *
 * @returns {string} REST path.
 */
export const collectionPath = () => `/wp/v2/${CONFIG.restBase}`;

/**
 * The block editor URL for one post.
 *
 * Rows carry their own `editUrl` from `get_edit_post_link()`; this is for a post that did not
 * come from a row — the copy the duplicate action just created, which the snackbar offers to open.
 *
 * @param {number|string} id Post ID.
 * @returns {string} Admin URL.
 */
export const getEditUrl = (id) => `${CONFIG.adminUrl}post.php?post=${id}&action=edit`;

/**
 * The "Add new" destination, falling back to core's own.
 *
 * @returns {string} Admin URL.
 */
export function getNewUrl() {
	if (CONFIG.newUrl) {
		return CONFIG.newUrl;
	}

	return CONFIG.postType === 'post'
		? `${CONFIG.adminUrl}post-new.php`
		: `${CONFIG.adminUrl}post-new.php?post_type=${CONFIG.postType}`;
}
