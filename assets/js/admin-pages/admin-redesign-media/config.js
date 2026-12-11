/**
 * Runtime configuration for the Media boot page.
 *
 * `window.adminRedesignMedia` is printed by `src/Admin/BootPages/MediaScreen.php` on the synthetic
 * `-prerequisites` carrier script, so it is always present before any route module evaluates.
 *
 * Every value has a shape-preserving fallback so a stale build cannot throw, but the server payload
 * is the authority.
 */

import { normalizeMetaEntries } from '../../admin-shared/meta-fields';

const raw = window.adminRedesignMedia ?? {};

/**
 * The localized server payload, normalized.
 */
export const CONFIG = {
	pageSlug: raw.pageSlug ?? 'admin-redesign-media',
	pageTitle: raw.pageTitle ?? '',
	classicUrl: raw.classicUrl ?? '',
	adminUrl: raw.adminUrl ?? '/wp-admin/',
	perPageMax: Number(raw.perPageMax) || 100,
	currentUserId: Number(raw.currentUserId) || 0,
	// `[ { value, label, mimeTypes } ]`: core's own six groups of file, with the MIME types each
	// stands for. The REST route filters by MIME type and has no notion of "a document".
	kinds: Array.isArray(raw.kinds) ? raw.kinds : [],
	// `[ { slug, restBase, label, hierarchical, canAssign } ]`: taxonomies registered on
	// attachments. Core registers none.
	taxonomies: Array.isArray(raw.taxonomies) ? raw.taxonomies : [],
	meta: raw.meta,
	upload: raw.upload && typeof raw.upload === 'object' ? raw.upload : {},
	capabilities: raw.capabilities ?? {},
};

/**
 * The kinds of file the library can be narrowed to, as filter elements.
 */
export const KIND_ELEMENTS = CONFIG.kinds.map(({ value, label }) => ({ value, label }));

/**
 * The kind a MIME type belongs to, or an empty string when it belongs to none of them.
 *
 * @param {string} mimeType MIME type.
 * @returns {string} Kind value.
 */
export function kindOf(mimeType) {
	return CONFIG.kinds.find((kind) => (kind.mimeTypes ?? []).includes(mimeType))?.value ?? '';
}

/**
 * Registered attachment meta the details form offers a control for.
 *
 * @returns {Array<object>} Meta entries.
 */
export const getMetaEntries = () => normalizeMetaEntries(CONFIG.meta);

/**
 * Whether the actor may upload files, which is the capability that gates the screen itself.
 *
 * @returns {boolean} True when the upload controls should be offered.
 */
export const canUpload = () => CONFIG.capabilities.upload !== false;

/**
 * The classic edit screen for one attachment, which is where the image editor still lives.
 *
 * @param {number} id Attachment ID.
 * @returns {string} Admin URL.
 */
export const getEditUrl = (id) => `${CONFIG.adminUrl}post.php?post=${id}&action=edit`;
