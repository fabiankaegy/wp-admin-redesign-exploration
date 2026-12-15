/**
 * Data hook: one page of the list, as core records through core-data.
 *
 * The list reads core's own collection route (`/wp/v2/<rest_base>`), so its rows are the records
 * core's entity fields render and core's entity actions act on, and a write through core-data
 * (an action, quick edit, an inline edit) updates the row in place. What core's route cannot
 * express travels in one `admin_redesign` param in the list's own vocabulary, which the server
 * turns into the query (`REST\CoreListBridge`). Search, sort, pagination and every filter stay
 * server-side, and the full list is never fetched at any page size.
 *
 * Each row is the core record with the list's extras (`admin_redesign`: term names, meta display
 * values, legacy cells, the row's depth in the tree, its edit and preview links) added under the
 * keys the record does not already have, plus the `permissions` core's actions check.
 */

import { useMemo, useRef, useCallback } from '@wordpress/element';
import { useDispatch, useSelect } from '@wordpress/data';
import { store as coreStore, useEntityRecords } from '@wordpress/core-data';
import { applyFilters } from '@wordpress/hooks';

import { CONFIG } from './config';
import { SORTABLE, isHierarchyView } from './view-url';

/**
 * Params the server reads as arrays rather than as comma lists.
 *
 * @type {string[]}
 */
const ARRAY_PARAMS = ['status', 'statusExclude', 'author', 'authorExclude'];

/**
 * Core field ids whose filter param in the list's vocabulary has another name.
 *
 * @type {Object<string, string>}
 */
const PARAM_BY_FIELD = {
	comment_status: 'commentStatus',
};

/**
 * Translate a DataViews view into the list's request vocabulary.
 *
 * @param {object} view DataViews view.
 * @returns {object} Request params.
 */
export function viewToQueryArgs(view) {
	const args = {
		orderby: SORTABLE.includes(view.sort?.field) ? view.sort.field : 'date',
		order: view.sort?.direction ?? 'desc',
	};

	if (view.search) {
		args.search = view.search;
	}

	(view.filters ?? []).forEach((filter) => {
		const values = []
			.concat(filter.value ?? [])
			.filter((value) => value !== '' && value != null);

		if (!values.length) {
			return;
		}

		// Core's `date` field filters by range.
		if (filter.field === 'date' && ['before', 'after'].includes(filter.operator)) {
			args[filter.operator === 'before' ? 'dateBefore' : 'dateAfter'] = values[0];
			return;
		}

		// An excluding filter is the same field with `Exclude` on the end: one convention for
		// every field that supports it, rather than a parallel param per field.
		const name = PARAM_BY_FIELD[filter.field] ?? filter.field;
		const param = filter.operator === 'isNone' ? `${name}Exclude` : name;

		if (ARRAY_PARAMS.includes(param)) {
			args[param] = values;
			return;
		}

		args[param] = values.length === 1 ? values[0] : values.join(',');
	});

	// The hierarchy view needs the server to assemble the tree; the param is how it asks.
	if (isHierarchyView(view)) {
		args.hierarchy = 1;
	}

	/**
	 * Filters the list's request params before they go to the server.
	 *
	 * @param {object} args    Request params, in the list's vocabulary.
	 * @param {object} context `{ view, postType }`.
	 */
	return applyFilters('adminRedesign.queryArgs', args, {
		view,
		postType: CONFIG.postType,
	});
}

/**
 * The core-data query for a view.
 *
 * @param {object} view DataViews view.
 * @returns {object} Query.
 */
export function viewToRecordsQuery(view) {
	return {
		/*
		 * No `context`: core-data requests post types with `context=edit` already (the entity's
		 * `baseURLParams`), and naming it here files the rows under an `edit` context that
		 * `useEntityRecord()` never reads. Every grid card's live preview then fetched its post
		 * again, one request per card, for a record the page already held.
		 */
		// Core's author and featured image fields render from the embedded records.
		_embed: 'author,wp:featuredmedia',
		page: view.page ?? 1,
		per_page: Math.min(view.perPage ?? CONFIG.perPageDefault, CONFIG.perPageMax),
		admin_redesign: viewToQueryArgs(view),
	};
}

/**
 * A core record as a row: the record, plus the extras it does not already carry.
 *
 * @param {object} record      Core record.
 * @param {object} permissions `{ update, delete }`.
 * @returns {object} Row.
 */
export function toRow(record, permissions) {
	const extras = record?.admin_redesign ?? {};
	const row = { ...record, permissions };

	Object.keys(extras).forEach((key) => {
		if (!(key in record)) {
			row[key] = extras[key];
		}
	});

	return row;
}

const EMPTY = [];

export default function usePosts(view) {
	const query = useMemo(() => viewToRecordsQuery(view), [view]);
	const { records, hasResolved, isResolving, status, totalItems, totalPages } = useEntityRecords(
		'postType',
		CONFIG.postType,
		query,
	);

	/*
	 * The last page stays on screen while the next one loads: an empty table between two pages
	 * reads as "no results" for the length of a request.
	 */
	const shown = useRef(EMPTY);
	if (records) {
		shown.current = records;
	}
	const current = records ?? shown.current;

	/*
	 * Core-data seeds these from each record's `targetHints`, so they cost no request.
	 *
	 * The selector returns flat booleans (update, delete, update, delete…), not an object per
	 * row: it runs on every core-data change, and `useSelect` only keeps its last result when the
	 * new one is shallowly equal. Objects would be new each time, so every entity anything else
	 * resolves (the split view's preview fetches the post, its template and template parts) would
	 * hand DataViews new rows and re-render the whole list while the pointer is on it.
	 */
	const flags = useSelect(
		(select) =>
			current.flatMap(({ id }) => {
				const resource = { kind: 'postType', name: CONFIG.postType, id };

				return [
					!!select(coreStore).canUser('update', resource),
					!!select(coreStore).canUser('delete', resource),
				];
			}),
		[current],
	);

	const items = useMemo(
		() =>
			current.map((record, index) =>
				toRow(record, { update: flags[index * 2], delete: flags[index * 2 + 1] }),
			),
		[current, flags],
	);

	const { invalidateResolution } = useDispatch(coreStore);

	const refresh = useCallback(
		() => invalidateResolution('getEntityRecords', ['postType', CONFIG.postType, query]),
		[invalidateResolution, query],
	);

	return {
		items,
		paginationInfo: { totalItems: totalItems ?? 0, totalPages: totalPages ?? 1 },
		isLoading: !hasResolved || isResolving,
		error: status === 'ERROR' ? 'error' : '',
		refresh,
	};
}
