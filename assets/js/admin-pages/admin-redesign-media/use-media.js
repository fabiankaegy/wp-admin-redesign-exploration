/**
 * The library, read a batch at a time through core's own entity store.
 *
 * The view becomes a `/wp/v2/media` query: search, sort and every filter run on the server, so the
 * totals are exact and a library of any size costs one batch per request. Because the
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
			if (values.length === 1) {
				query[values[0] === 'no' ? 'parent' : 'parent_exclude'] = [0];
			}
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

	/*
	 * Only the actor's own files when they cannot edit anyone else's. Read in the edit context,
	 * core leaves out every file the actor cannot edit but still counts it, so the list came back
	 * empty under "Showing 0 of 280", and loading more fetched one empty batch after another.
	 */
	if (CONFIG.capabilities?.editOthers === false) {
		query.author = [CONFIG.currentUserId];
	}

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
 * The library loads in batches rather than pages: `batches` says how many to show, and each is its
 * own `/wp/v2/media` request that core-data caches, so growing the list by one costs one request
 * and going back to a list already scrolled through costs none.
 *
 * While the first batch of a new query loads, the previous list stays on screen: a grid that empties
 * and refills on every keystroke in the search box is harder to read than one that updates in
 * place.
 *
 * @param {object} view    DataViews view.
 * @param {number} batches How many batches to show.
 * @returns {{items: Array<object>, totalItems: number, hasMore: boolean, isLoading: boolean, isLoadingMore: boolean, hasLoaded: boolean, error: boolean, refresh: Function}} The list.
 */
export default function useMedia(view, batches = 1) {
	const query = useMemo(() => viewToQuery(view), [view]);

	// A flat list of what the selectors returned, so the hook's own shallow comparison sees an
	// equal value while nothing has changed: one records array per batch, then the total, then
	// whether the first batch and whether every batch has an answer yet, then whether any failed.
	const selected = useSelect(
		(select) => {
			const store = select(coreStore);
			const pages = [];
			let failed = false;
			let hasAll = true;

			for (let page = 1; page <= batches; page += 1) {
				const args = ['postType', 'attachment', { ...query, page }];

				pages.push(store.getEntityRecords(...args));
				failed ||= !!store.getResolutionError?.('getEntityRecords', args);
				// Every batch, not just the last: they are separate requests and can answer
				// out of order.
				hasAll &&= store.hasFinishedResolution('getEntityRecords', args);
			}

			const first = ['postType', 'attachment', { ...query, page: 1 }];

			return [
				...pages,
				store.getEntityRecordsTotalItems(...first) ?? null,
				store.hasFinishedResolution('getEntityRecords', first),
				hasAll,
				failed,
			];
		},
		[query, batches],
	);

	const pages = selected.slice(0, batches);
	const [totalItems, hasFirst, hasAll, failed] = selected.slice(batches);

	const shown = useRef(EMPTY);
	const hasLoaded = useRef(false);

	const current = useMemo(() => {
		// Batches arrive in order; stop at the first one still on its way.
		const records = [];
		const seen = new Set();

		for (const page of pages) {
			if (!page) {
				break;
			}

			/*
			 * Once per file. MySQL orders rows that tie on the sort column (uploads in the same
			 * second, a common thing after a bulk upload) differently from one query to the next,
			 * so a file can come back in two batches. Keyed twice, the grid draws it twice and
			 * React warns. See https://core.trac.wordpress.org/ticket/44349 and
			 * WordPress/wordpress-develop#10262. `REST\StableMediaOrder` breaks the tie by ID on
			 * the server; this stays for a site where something else sets the order.
			 */
			for (const record of page) {
				if (!seen.has(record.id)) {
					seen.add(record.id);
					records.push(record);
				}
			}
		}

		return records;
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `pages` is a fresh slice of `selected` every render.
	}, [selected]);

	if (hasFirst) {
		shown.current = current;
		hasLoaded.current = true;
	}

	const records = hasFirst ? current : shown.current;

	// Core's registered actions read `item.permissions` to decide whether they apply to a row.
	// Selected as one string, so the hook returns an equal value while nothing has changed.
	const permissionKey = useSelect(
		(select) =>
			records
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
		[records],
	);

	// An unchanged record keeps its item, so a new batch does not re-render the files on screen.
	const itemCache = useRef(new WeakMap());
	const items = useMemo(() => {
		const permissions = permissionKey.split(',');

		return records.map((record, index) => {
			const key = permissions[index] ?? '';
			const cached = itemCache.current.get(record);

			if (cached && cached.key === key) {
				return cached.item;
			}

			const item = {
				...record,
				permissions: {
					update: key[0] === '1',
					delete: key[1] === '1',
				},
			};

			itemCache.current.set(record, { key, item });

			return item;
		});
	}, [records, permissionKey]);

	const { invalidateResolutionForStoreSelector } = useDispatch(coreStore);

	// Every cached batch, not just these: an upload or a delete shifts all of them.
	const refresh = useCallback(
		() => invalidateResolutionForStoreSelector('getEntityRecords'),
		[invalidateResolutionForStoreSelector],
	);

	const total = totalItems ?? 0;

	return {
		items,
		totalItems: total,
		/*
		 * By the batches asked for, not the files shown: with a duplicate dropped above, the list
		 * stays one short of the total for good, and asking for one more batch then asks core for
		 * a page past the last, which it refuses with a 400 that took the whole library down.
		 */
		hasMore: hasFirst && hasAll && batches * query.per_page < total,
		isLoading: !hasFirst,
		isLoadingMore: hasFirst && !hasAll,
		hasLoaded: hasLoaded.current,
		error: failed,
		refresh,
	};
}
