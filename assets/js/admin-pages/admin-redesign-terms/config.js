/**
 * Runtime configuration for a term boot page.
 *
 * `window.adminRedesignTerms` is printed by `src/Admin/BootPages/TermsScreen.php` on the
 * synthetic `-prerequisites` carrier script, so it is always present before any route module
 * evaluates. Only one term screen is on screen at a time, which is why the global has no taxonomy
 * in its name.
 *
 * Every value has a shape-preserving fallback so a stale build cannot throw, but the server payload
 * is the authority — a plugin that added a capability flag or a legacy column through the config
 * filter is describing this site, and no default here can guess it.
 */

import { __ } from '@wordpress/i18n';
import { addQueryArgs } from '@wordpress/url';

import { canEditMeta, normalizeMetaEntries } from '../../admin-shared/meta-fields';

const raw = window.adminRedesignTerms ?? {};

/**
 * What "no parent" is called, in the filter and in the form.
 *
 * One constant rather than two literals: the option the filter offers and the option the form
 * offers are the same answer about the same hierarchy, and two spellings of it would read as two
 * different things.
 */
export const TOP_LEVEL_LABEL = __('Top level', 'admin-redesign-exploration');

/**
 * The localized server payload, normalized.
 */
export const CONFIG = {
	taxonomy: raw.taxonomy ?? '',
	pageSlug: raw.pageSlug ?? '',
	pageTitle: raw.pageTitle ?? '',
	menuTitle: raw.menuTitle ?? '',
	singularLabel: raw.singularLabel ?? 'term',
	pluralLabel: raw.pluralLabel ?? 'terms',
	restPath: raw.restPath ?? '/admin-redesign/v1/admin-dataviews/terms',
	// Core's own term collection. Every write on this screen goes there: `/wp/v2/{rest_base}` is
	// fully writable for terms, so the plugin registers no term write routes of its own.
	restBase: raw.restBase ?? '',
	classicUrl: raw.classicUrl ?? '',
	// Set only when a site pointed "Add new" somewhere else; otherwise the button opens the panel.
	newUrl: raw.newUrl ?? '',
	hideDefaultNewButton: raw.hideDefaultNewButton === true,
	hierarchical: raw.hierarchical === true,
	// `{ value, label }` per term, depth-prefixed, for the parent control and the parent filter.
	parentElements: Array.isArray(raw.parentElements) ? raw.parentElements : [],
	// True when the taxonomy is hierarchical but has more terms than the server will serialize, so
	// there is no parent control. An empty `parentElements` on a taxonomy with no terms yet is a
	// different thing and needs no explanation.
	parentElementsCapped: raw.parentElementsCapped === true,
	legacyColumns: Array.isArray(raw.legacyColumns) ? raw.legacyColumns : [],
	meta: Array.isArray(raw.meta) ? raw.meta : [],
	perPageDefault: raw.perPageDefault ?? 20,
	perPageMax: raw.perPageMax ?? 100,
	adminUrl: raw.adminUrl ?? '/wp-admin/',
	/*
	 * WordPress 7.1's `wp_get_entity_view_config( 'taxonomy', … )` for this taxonomy, or null on an
	 * older build. Shaped by the CORE `get_entity_view_config_taxonomy_{taxonomy}` filter, which is
	 * what lets a site configure this screen without knowing this plugin exists.
	 *
	 * Untranslated on purpose: core's generic default names POST field ids (`author`, `status`) and
	 * a `title` sort, none of which exist here, so every field id in it is validated against the
	 * fields actually registered on the screen before it is used (see layouts.js).
	 */
	viewConfig: raw.viewConfig && typeof raw.viewConfig === 'object' ? raw.viewConfig : null,
	capabilities: raw.capabilities ?? {},
	/*
	 * Set on `term.php` only (`TermEditScreen`): the row of the term being edited, and what its
	 * editor needs around it. Their presence is what puts the page in its edit mode.
	 */
	term: raw.term && typeof raw.term === 'object' && raw.term.id ? raw.term : null,
	editor: raw.editor && typeof raw.editor === 'object' ? raw.editor : null,
};

/**
 * Legacy admin-column entries — classic `manage_edit-{taxonomy}_columns` columns this plugin's
 * `TermLegacyColumnsProvider` discovered and diffed against the columns already modeled elsewhere,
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
 * Registered term meta entries — the fields `TermMetaProvider` derived from the meta core's own REST
 * term controller exposes for this taxonomy, as a list in payload order.
 *
 * @returns {Array<object>} Meta entries.
 */
export function getMetaEntries() {
	return normalizeMetaEntries(CONFIG.meta);
}

/**
 * Meta entries a form offers a control for: the ones the server said THIS actor may write on THIS
 * row.
 *
 * Row-scoped, not screen-scoped, because `edit_term_meta` maps through `edit_term` on the individual
 * term as well as the key's own `auth_callback` — so the answer genuinely differs between two rows
 * of the same screen. A key the actor cannot write is left out of the form entirely rather than
 * rendered disabled: a form exists to be filled in, and a dead control in one is a question with no
 * answer.
 *
 * @param {object|null} item The row being edited, or null when creating.
 * @returns {Array<object>} Meta entries.
 */
export function getEditableMetaEntries(item) {
	/*
	 * On a create there is no row to ask, and no term to check a capability against — the server
	 * decides at write time, and core's term controller refuses the whole request if the actor may
	 * not write a key it was handed. Offering every editable key is the honest starting point.
	 */
	if (!item?.id) {
		return getMetaEntries().filter((entry) => entry.editable);
	}

	return getMetaEntries().filter((entry) => entry.editable && canEditMeta(item, entry.fieldId));
}

/**
 * The parent filter's options: the terms, plus the top level.
 *
 * "Top level" is a real answer rather than a UI convenience — the server reads a `parent` of `0`
 * exactly that way, which is the one question about a hierarchy the terms themselves cannot express.
 *
 * @returns {Array<{value: string, label: string}>} Filter elements.
 */
export function getParentFilterElements() {
	if (!CONFIG.hierarchical || !CONFIG.parentElements.length) {
		return [];
	}

	return [
		{ value: '0', label: TOP_LEVEL_LABEL },
		...CONFIG.parentElements
			.map((element) => ({
				value: String(element?.value ?? ''),
				label: String(element?.label ?? ''),
			}))
			.filter((element) => element.value !== ''),
	];
}

/**
 * Whether the actor may manage this taxonomy's terms at all.
 *
 * The screen itself is capability-scoped server-side; this only decides whether the write
 * affordances are rendered, so a read-only actor is not offered buttons that would 403.
 *
 * @returns {boolean} True when the screen is more than a read.
 */
export const canManage = () => CONFIG.capabilities.manage !== false;

/**
 * Whether the actor may create and edit terms.
 *
 * @returns {boolean} True when the create and edit affordances should be offered.
 */
export const canEdit = () => CONFIG.capabilities.edit === true;

/**
 * Whether the actor may delete terms.
 *
 * @returns {boolean} True when the delete action should be offered.
 */
export const canDelete = () => CONFIG.capabilities.delete === true;

/**
 * Query arg carrying this list's own URL onto a link that leaves it.
 *
 * Kept in step with `Admin\TermEditReturnLink::RETURN_ARG`, which reads it back.
 */
export const RETURN_ARG = 'admin_redesign_return';

/**
 * One term's edit URL, with the way back to this exact view on it.
 *
 * `term.php` is a dead end without this: core prints a "go to the list" link only inside the notice
 * that follows a save, so an editor who opened a term to read it has nothing to click. The arg is
 * the list URL as it stands right now — page, search, sort and filter included — and PHP validates
 * it against this screen's own page slug before printing it back as a link.
 *
 * `window.location.href` rather than a URL rebuilt from the view: boot keeps the router's location
 * inside its own `p` query arg, and reproducing that encoding here would be this screen depending on
 * the router's internals. The address bar already holds the answer, and it is current — a view
 * change re-renders these cells twice, once on the state change and again when the URL catches up.
 *
 * @param {object} item Row.
 * @returns {string} Admin URL, or an empty string when the actor cannot edit this term.
 */
export function getEditUrl(item) {
	if (!item?.editUrl) {
		return '';
	}

	return addQueryArgs(item.editUrl, { [RETURN_ARG]: window.location.href });
}

/**
 * The core REST path for one term.
 *
 * @param {number|string} id Term ID.
 * @returns {string} REST path.
 */
export const itemPath = (id) => `/wp/v2/${CONFIG.restBase}/${id}`;

/**
 * The core REST path for the whole collection, which is what a create writes to.
 *
 * @returns {string} REST path.
 */
export const collectionPath = () => `/wp/v2/${CONFIG.restBase}`;
