/**
 * Inline single-field writes, and the row shape a core term response maps onto.
 *
 * The write goes to core: `POST /wp/v2/{rest_base}/{id}`. Unlike the post list, which posts a field
 * id to this plugin's own endpoint and lets a provider claim it, everything a term screen can write
 * is already core's: `sanitize_term()`, slug uniqueness and the `edit_term` capability for a term's
 * own columns, and `WP_REST_Term_Meta_Fields` — with each key's registered `sanitize_callback` and
 * `auth_callback` — for its meta. A field endpoint of our own would be a second place for those
 * rules to live, and only one of the two could be right.
 *
 * The response carries the stored term, so the caller settles the cell on what was actually stored
 * rather than on what was typed — a name WordPress trimmed comes back trimmed.
 *
 * A rejected write is reported and re-thrown: the caller has to know, because the optimistic value
 * on screen is now a lie that has to be rolled back.
 */

import { useCallback, useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { decodeEntities } from '@wordpress/html-entities';
import { __ } from '@wordpress/i18n';

import { CONFIG, getMetaEntries, itemPath } from './config';
import useNotices from '../../admin-shared/use-notices';

/**
 * The name of a term id, read out of the parent element list.
 *
 * The depth prefix the server put on the label for the parent SELECT is stripped: it is there to
 * draw a tree in a dropdown, and a table cell showing "— — Fiction" would be showing indentation
 * that means nothing where it landed.
 *
 * Empty for a term outside the payload — a taxonomy above the element cap ships no elements at all —
 * which is why a row's own `parentName` from the server is always preferred over this. This is only
 * for the row we just wrote, whose parent may have changed to something the response does not name.
 *
 * @param {number|string} parentId Term ID.
 * @returns {string} Term name, or an empty string.
 */
export function parentNameFor(parentId) {
	const id = String(parentId ?? '');

	if (!id || id === '0') {
		return '';
	}

	const element = CONFIG.parentElements.find((entry) => String(entry?.value) === id);

	return element ? String(element.label).replace(/^(?:—\s*)+/, '') : '';
}

/**
 * Map a core term response onto this screen's row shape.
 *
 * Core's term response and this plugin's row are two vocabularies for the same term: core says
 * `parent` and `link`, the row says `parentId` and `viewUrl`; core keys its `meta` object by the key
 * the meta is EXPOSED under, and the row keys its own by FIELD id. Same values, two vocabularies, so
 * the map is not optional.
 *
 * Only the keys a write can change are mapped. `editUrl`, `postsUrl` and `isDefault` are properties
 * of the term's identity rather than of its fields, and re-deriving them client-side would mean
 * guessing at URLs PHP builds. `metaMedia` and `metaEditable` are the server's answers too — a
 * newly picked image has no resolved URL here — which is why every caller re-reads the page after a
 * write rather than treating this as the whole update.
 *
 * @param {object} term Core term response.
 * @returns {object|null} A row-shaped partial, or null when the response was not a term.
 */
export function rowFromTerm(term) {
	if (!term?.id) {
		return null;
	}

	const parentId = Number(term.parent ?? 0);
	const entries = getMetaEntries();

	const row = {
		id: term.id,
		// Core returns the name as stored, HTML-escaped; the row carries it decoded, as the list
		// endpoint does (`TaxonomyProvider::display_name()`).
		name: decodeEntities(term.name ?? ''),
		slug: term.slug ?? '',
		description: term.description ?? '',
		count: Number(term.count ?? 0),
		parentId,
		parentName: parentNameFor(parentId),
		viewUrl: term.link ?? '',
	};

	/*
	 * Only when the response carried meta at all: a `_fields`-narrowed read has none, and writing an
	 * object of empty values over the row's own would blank every meta cell on screen.
	 */
	if (entries.length && term.meta && typeof term.meta === 'object') {
		row.meta = Object.fromEntries(
			entries.map((entry) => [entry.fieldId, term.meta[entry.restKey] ?? '']),
		);
	}

	return row;
}

/**
 * The request body one field id writes through.
 *
 * A term's own columns are top-level keys; a meta field is folded into the nested `meta` object
 * under the key core exposes it as. Core's term controller takes both in one request, which is why
 * there is no field endpoint of this plugin's own on the term side.
 *
 * @param {string} field DataViews field id.
 * @param {*}      value New value.
 * @returns {object} Request body.
 */
function bodyForField(field, value) {
	const entry = getMetaEntries().find((candidate) => candidate.fieldId === field);

	return entry ? { meta: { [entry.restKey]: value } } : { [field]: value };
}

/**
 * Term field writer.
 *
 * @param {object}   [options]           Options.
 * @param {Function} [options.onSuccess] Called with the row-shaped response after a write lands.
 * @returns {{updateField: Function, isSaving: boolean}} Writer and its in-flight flag.
 */
export default function useUpdateTerm({ onSuccess } = {}) {
	const [isSaving, setIsSaving] = useState(false);
	const { notifySuccess, notifyError } = useNotices();

	const updateField = useCallback(
		async (termId, field, value) => {
			setIsSaving(true);

			try {
				const saved = await apiFetch({
					path: itemPath(termId),
					method: 'POST',
					data: bodyForField(field, value),
				});

				const row = rowFromTerm(saved);

				if (row) {
					onSuccess?.(row);
				}

				// One stable id, so three quick edits replace one "Saved." rather than stacking three.
				notifySuccess(__('Saved.', 'admin-redesign-exploration'), { id: 'admin-redesign/saved' });

				return saved;
			} catch (failure) {
				notifyError(failure?.message || __('That change could not be saved.', 'admin-redesign-exploration'));

				throw failure;
			} finally {
				setIsSaving(false);
			}
		},
		[onSuccess, notifySuccess, notifyError],
	);

	return { updateField, isSaving };
}
