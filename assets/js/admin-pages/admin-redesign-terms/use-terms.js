/**
 * Data hook: load one page of a taxonomy's terms, translating the DataViews view into request
 * parameters.
 *
 * Search, sorting, pagination and the parent filter are all server-side, and every response carries
 * `X-WP-Total` / `X-WP-TotalPages`, so pagination is always honest about how much sits behind the
 * current page. A taxonomy is the one collection in wp-admin that routinely runs to five figures, so
 * the full list is never fetched at any page size.
 *
 * In-flight requests are aborted when the view changes: a fast typist in the search box would
 * otherwise race several responses, and the one that renders last is not necessarily the one that
 * matches what they typed.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';
import { applyFilters } from '@wordpress/hooks';

import { CONFIG } from './config';
import { PARENT_FILTER_FIELD, SORTABLE } from './view-url';

/**
 * Translate a view into the term endpoint's query args.
 *
 * @param {object} view Current DataViews view.
 * @returns {object} Query args.
 */
export function viewToQueryArgs(view) {
	const args = {
		taxonomy: CONFIG.taxonomy,
		page: view.page ?? 1,
		perPage: Math.min(view.perPage ?? CONFIG.perPageDefault, CONFIG.perPageMax),
		orderby: SORTABLE.includes(view.sort?.field) ? view.sort.field : 'name',
		order: view.sort?.direction ?? 'asc',
	};

	if (view.search) {
		args.search = view.search;
	}

	(view.filters ?? []).forEach((filter) => {
		if (filter.field === PARENT_FILTER_FIELD) {
			const value = [].concat(filter.value ?? [])[0];

			/*
			 * `0` is sent, `''` is not. The server reads a `parent` of 0 as "the top level only" and
			 * an absent `parent` as "no filter" — so dropping the zero here would silently turn the
			 * top-level filter into no filter at all, which is exactly the failure mode a filter
			 * chip must not have.
			 */
			if (value !== '' && value !== null && value !== undefined) {
				args.parent = parseInt(value, 10) || 0;
			}

			return;
		}

		/*
		 * Everything else goes under its own field id, because that is exactly the contract the PHP
		 * term query-args filter reads: `TermMetaProvider` publishes a `meta_colour` field and
		 * receives a `meta_colour` request param. A comma list for several values; the server
		 * splits it.
		 */
		const values = []
			.concat(filter.value ?? [])
			.filter((value) => value !== '' && value !== null && value !== undefined);

		if (values.length) {
			args[filter.field] = values.length === 1 ? values[0] : values.join(',');
		}
	});

	/**
	 * The query args sent to the term endpoint.
	 *
	 * The client-side twin of the PHP term query-args filter: use it when a filter's request shape
	 * cannot be derived from the view alone.
	 *
	 * @param {object} args    Query args.
	 * @param {object} context `{ view, taxonomy, restPath }`.
	 */
	return applyFilters('adminRedesign.termQueryArgs', args, {
		view,
		taxonomy: CONFIG.taxonomy,
		restPath: CONFIG.restPath,
	});
}

/**
 * Load the current page of terms.
 *
 * @param {object} view Current DataViews view.
 * @returns {{items: Array, paginationInfo: {totalItems: number, totalPages: number},
 * isLoading: boolean, error: string, refresh: Function, replaceItem: Function}} Query state.
 */
export default function useTerms(view) {
	const [items, setItems] = useState([]);
	const [paginationInfo, setPaginationInfo] = useState({ totalItems: 0, totalPages: 1 });
	const [isLoading, setIsLoading] = useState(true);
	const [error, setError] = useState('');
	const [version, setVersion] = useState(0);

	const abortRef = useRef(null);

	/*
	 * `setIsLoading(true)` here, not only in the fetch effect below, and it is load-bearing rather
	 * than cosmetic. React batches the state updates a caller makes alongside `refresh()`, so the
	 * render that follows would otherwise still say `isLoading: false` while the old rows are on
	 * screen — and the split layout's "never edit nothing" effect reads exactly that flag to decide
	 * whether to hand the form the first row. Without this, saving a NEW term would set the
	 * selection to its id and then immediately have it stolen back, because the term is not in
	 * `items` until the re-read lands. A refresh is a load starting; saying so is also more honest
	 * about what the subtitle is reporting.
	 */
	const refresh = useCallback(() => {
		setIsLoading(true);
		setVersion((value) => value + 1);
	}, []);

	/*
	 * Optimistic replacement after an inline write: the caller maps core's term response onto the
	 * row shape, so the cell settles on what was stored without re-reading the page — which would
	 * also throw away the actor's scroll position.
	 */
	const replaceItem = useCallback((row) => {
		if (!row?.id) {
			return;
		}

		setItems((current) =>
			current.map((item) =>
				String(item.id) === String(row.id) ? { ...item, ...row } : item,
			),
		);
	}, []);

	const queryArgs = useMemo(() => viewToQueryArgs(view), [view]);
	// Keyed on the serialized args, not the view: toggling a column's visibility changes the view
	// without changing the query, and must not refetch.
	const queryKey = JSON.stringify(queryArgs);

	useEffect(() => {
		if (abortRef.current) {
			abortRef.current.abort();
		}

		const controller = new AbortController();
		abortRef.current = controller;

		setIsLoading(true);
		setError('');

		apiFetch({
			path: addQueryArgs(CONFIG.restPath, JSON.parse(queryKey)),
			signal: controller.signal,
			parse: false,
		})
			.then(async (response) => {
				const data = await response.json();

				if (controller.signal.aborted) {
					return;
				}

				setItems(Array.isArray(data) ? data : []);
				setPaginationInfo({
					totalItems: parseInt(response.headers.get('X-WP-Total') || '0', 10),
					totalPages: parseInt(response.headers.get('X-WP-TotalPages') || '1', 10),
				});
			})
			.catch((failure) => {
				if (failure?.name === 'AbortError' || controller.signal.aborted) {
					return;
				}

				setItems([]);
				setPaginationInfo({ totalItems: 0, totalPages: 1 });
				setError(failure?.message ?? '');
			})
			.finally(() => {
				if (!controller.signal.aborted) {
					setIsLoading(false);
				}
			});

		return () => controller.abort();
	}, [queryKey, version]);

	return { items, paginationInfo, isLoading, error, refresh, replaceItem };
}
