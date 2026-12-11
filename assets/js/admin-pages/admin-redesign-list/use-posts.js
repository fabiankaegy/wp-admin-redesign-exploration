/**
 * Data hook: load one page of the list, translating the DataViews view into request
 * parameters.
 *
 * Search, sorting, pagination and every filter are server-side, and every response carries
 * `X-WP-Total` / `X-WP-TotalPages`. The full list is never fetched at any page size.
 *
 * The server does not count every match on a large filtered list. It then sends
 * `X-Admin-Redesign-Total-Exact: false`, the total is a lower bound (the rows up to this page plus one),
 * and the page count reaches one past the current page, so DataViews offers "next" until the
 * last page.
 *
 * In-flight requests are aborted when the view changes: a fast typist in the search box
 * would otherwise race several responses, and the one that renders last is not necessarily
 * the one that matches what they typed.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';
import { applyFilters } from '@wordpress/hooks';

import { CONFIG } from './config';
import { SORTABLE, isHierarchyView } from './view-url';

/**
 * Request params the endpoint reads as arrays rather than as comma lists.
 *
 * The server declares these two as arrays, so joining them would make `publish,draft` one status
 * named "publish,draft".
 */
const ARRAY_PARAMS = ['status', 'statusExclude', 'author', 'authorExclude'];

/**
 * Translate a view into the list endpoint's query args.
 *
 * Every filter whose field is not one the shell owns is passed through under its own name,
 * because that is exactly the contract the query-args PHP filter reads: a provider that
 * added a `readingTime` filter field receives a `readingTime` request param.
 *
 * @param {object} view Current DataViews view.
 * @returns {object} Query args.
 */
export function viewToQueryArgs(view) {
	const args = {
		postType: CONFIG.postType,
		page: view.page ?? 1,
		perPage: Math.min(view.perPage ?? CONFIG.perPageDefault, CONFIG.perPageMax),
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

		/*
		 * The operator is part of the param NAME rather than a param of its own: the endpoint
		 * maps `author` onto `author__in` and `authorExclude` onto `author__not_in`, so there is
		 * no operator left over for it to receive and silently ignore. Only the fields whose
		 * `filterBy` declares `isNone` ever produce the second form — see fields.jsx.
		 */
		const param = filter.operator === 'isNone' ? `${filter.field}Exclude` : filter.field;

		if (ARRAY_PARAMS.includes(param)) {
			args[param] = values;
			return;
		}

		// Everything else is a scalar or a comma list; the server splits it.
		args[param] = values.length === 1 ? values[0] : values.join(',');
	});

	/*
	 * Ask for the tree. The endpoint decides whether it can honour it and says so by putting a
	 * `level` on each row; a `1` here is a request, not an instruction.
	 */
	if (isHierarchyView(view)) {
		args.hierarchy = 1;
	}

	/**
	 * The query args sent to the list endpoint.
	 *
	 * The client-side twin of the PHP query-args filter: use it when a filter's request
	 * shape cannot be derived from the view alone.
	 *
	 * @param {object} args    Query args.
	 * @param {object} context `{ view, postType, restPath }`.
	 */
	return applyFilters('adminRedesign.queryArgs', args, {
		view,
		postType: CONFIG.postType,
		restPath: CONFIG.restPath,
	});
}

/**
 * Load the current page of the list.
 *
 * @param {object} view Current DataViews view.
 * @returns {{items: Array, paginationInfo: {totalItems: number, totalPages: number},
 * totalExact: boolean, isLoading: boolean, error: string, refresh: Function,
 * replaceItem: Function}} Query state.
 */
export default function usePosts(view) {
	const [items, setItems] = useState([]);
	const [paginationInfo, setPaginationInfo] = useState({ totalItems: 0, totalPages: 1 });
	const [totalExact, setTotalExact] = useState(true);
	const [isLoading, setIsLoading] = useState(true);
	const [error, setError] = useState('');
	const [version, setVersion] = useState(0);

	const abortRef = useRef(null);

	const refresh = useCallback(() => setVersion((value) => value + 1), []);

	/*
	 * Optimistic replacement after an inline write: the endpoint hands back the reshaped
	 * row, so the cell settles on the server's value without re-reading the page. A refresh
	 * would also work and would also throw away the actor's scroll position.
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
	// Keyed on the serialized args, not the view: toggling a column's visibility or
	// switching layout changes the view without changing the query, and must not refetch.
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
				setTotalExact(response.headers.get('X-Admin-Redesign-Total-Exact') !== 'false');
			})
			.catch((failure) => {
				if (failure?.name === 'AbortError' || controller.signal.aborted) {
					return;
				}

				setItems([]);
				setPaginationInfo({ totalItems: 0, totalPages: 1 });
				setTotalExact(true);
				setError(failure?.message ?? '');
			})
			.finally(() => {
				if (!controller.signal.aborted) {
					setIsLoading(false);
				}
			});

		return () => controller.abort();
	}, [queryKey, version]);

	return { items, paginationInfo, totalExact, isLoading, error, refresh, replaceItem };
}
