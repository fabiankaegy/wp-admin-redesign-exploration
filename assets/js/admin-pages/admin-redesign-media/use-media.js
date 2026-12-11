/**
 * One page of the library, read through core's own entity store.
 *
 * The view becomes a `/wp/v2/media` query: search, sort, pagination and every filter run on the
 * server, so the totals are exact and a library of any size costs one page per request. Because the
 * records live in core-data, an edit made in the details panel shows in the grid without a re-read,
 * and a record another screen changed is already current here.
 */

import { useCallback, useMemo, useRef } from '@wordpress/element';
import { useDispatch, useSelect } from '@wordpress/data';
import { store as coreStore, useEntityRecords } from '@wordpress/core-data';
import { applyFilters } from '@wordpress/hooks';

import { CONFIG } from './config';
import { ATTACHED_FIELD, KIND_FIELD, SORTABLE } from './view-url';

const EMPTY = [];

/**
 * A date filter's value as the REST route wants it: a full ISO 8601 date-time.
 *
 * DataViews' date control hands back `YYYY-MM-DD`. "After the 5th" means after that day ended and
 * "before the 5th" means before it began, which is what an editor means by either.
 *
 * @param {string} value    Filter value.
 * @param {string} operator `before` or `after`.
 * @returns {string} ISO date-time.
 */
function toDateTime(value, operator) {
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return operator === 'after' ? `${value}T23:59:59` : `${value}T00:00:00`;
	}

	return value;
}

/**
 * Translate a DataViews view into `/wp/v2/media` query arguments.
 *
 * @param {object} view DataViews view.
 * @returns {object} Query arguments.
 */
export function viewToQuery(view) {
	const query = {
		context: 'edit',
		_embed: 'author,wp:attached-to',
		page: view.page ?? 1,
		per_page: Math.min(view.perPage ?? 48, CONFIG.perPageMax),
		orderby: SORTABLE.includes(view.sort?.field) ? view.sort.field : 'date',
		order: view.sort?.direction ?? 'desc',
	};

	if (view.search) {
		query.search = view.search;
	}

	const taxonomyBases = CONFIG.taxonomies.map((taxonomy) => taxonomy.restBase);

	(view.filters ?? []).forEach(({ field, operator, value }) => {
		const values = [].concat(value ?? []).filter((entry) => entry !== '' && entry != null);

		if (!values.length) {
			return;
		}

		if (field === KIND_FIELD) {
			// The route unions `mime_type` values, so several kinds are one flat list.
			query.mime_type = CONFIG.kinds
				.filter((kind) => values.includes(kind.value))
				.flatMap((kind) => kind.mimeTypes ?? []);
		} else if (field === ATTACHED_FIELD) {
			// An attachment's parent is the post it was uploaded to; 0 is "none".
			query[values[0] === 'no' ? 'parent' : 'parent_exclude'] = [0];
		} else if (field === 'author') {
			query[operator === 'isNone' ? 'author_exclude' : 'author'] = values;
		} else if (field === 'date' && ['before', 'after'].includes(operator)) {
			query[operator] = toDateTime(String(values[0]), operator);
		} else if (field === 'modified' && ['before', 'after'].includes(operator)) {
			query[`modified_${operator}`] = toDateTime(String(values[0]), operator);
		} else if (taxonomyBases.includes(field)) {
			query[field] = values;
		}
	});

	/**
	 * Filters the `/wp/v2/media` query the Media screen sends for a view.
	 *
	 * @param {object} query   Query arguments.
	 * @param {object} context `{ view }`.
	 */
	return applyFilters('adminRedesign.mediaQuery', query, { view });
}

/**
 * The attachments for a view, with what the actor may do to each.
 *
 * While a new page loads the previous one stays on screen: a grid that empties and refills on every
 * keystroke in the search box is harder to read than one that updates in place.
 *
 * @param {object} view DataViews view.
 * @returns {{items: Array<object>, paginationInfo: object, isLoading: boolean, hasLoaded: boolean, error: boolean, refresh: Function}} The page.
 */
export default function useMedia(view) {
	const query = useMemo(() => viewToQuery(view), [view]);

	const { records, hasResolved, isResolving, status, totalItems, totalPages } = useEntityRecords(
		'postType',
		'attachment',
		query,
	);

	const shown = useRef(EMPTY);
	const hasLoaded = useRef(false);

	if (records) {
		shown.current = records;
		hasLoaded.current = true;
	}

	const current = records ?? shown.current;

	// Core's registered actions read `item.permissions` to decide whether they apply to a row.
	// Selected as one string, so the hook returns an equal value while nothing has changed.
	const permissionKey = useSelect(
		(select) =>
			current
				.map(({ id }) =>
					['update', 'delete']
						.map((action) =>
							select(coreStore).canUser(action, {
								kind: 'postType',
								name: 'attachment',
								id,
							})
								? 1
								: 0,
						)
						.join(''),
				)
				.join(','),
		[current],
	);

	const items = useMemo(() => {
		const permissions = permissionKey.split(',');

		return current.map((record, index) => ({
			...record,
			permissions: {
				update: permissions[index]?.[0] === '1',
				delete: permissions[index]?.[1] === '1',
			},
		}));
	}, [current, permissionKey]);

	const { invalidateResolutionForStoreSelector } = useDispatch(coreStore);

	// Every cached page, not just this one: an upload or a delete shifts all of them.
	const refresh = useCallback(
		() => invalidateResolutionForStoreSelector('getEntityRecords'),
		[invalidateResolutionForStoreSelector],
	);

	return {
		items,
		paginationInfo: { totalItems: totalItems ?? 0, totalPages: totalPages ?? 1 },
		isLoading: !hasResolved || isResolving,
		hasLoaded: hasLoaded.current,
		error: status === 'ERROR',
		refresh,
	};
}
