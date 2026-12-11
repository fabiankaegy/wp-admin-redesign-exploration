/**
 * View state <-> URL round-tripping, for a screen whose data is already in the browser.
 *
 * The post list's own codec is the reference implementation; this is the same contract for the
 * screens that read an unpaginated core-data collection and filter it client-side. Layout, page,
 * page size, search, sort and every filter live in the router's search params, so a view is
 * shareable and survives a reload.
 *
 * `@wordpress/boot` keeps its router location inside the `p` query arg, so writing through
 * `useNavigate` — rather than touching `window.location` — is what keeps wp-admin's own `page=`
 * arg intact.
 *
 * Only a bounded, named set of keys is read or written, and every value is re-validated on the way
 * in. There is deliberately no generic filter codec: a param is only recognized if a field the
 * screen declared claims it.
 */

const DIRECTIONS = ['asc', 'desc'];

/**
 * Page sizes the UI offers.
 */
export const PER_PAGE_SIZES = [12, 24, 48, 96];

/**
 * Split a comma-separated param into a validated value list.
 *
 * @param {string}        value   Raw param value.
 * @param {string[]|null} allowed Allowed values, or null to accept any non-empty string.
 * @returns {string[]} Allowed values only.
 */
export function allowedList(value, allowed) {
	return String(value ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter((entry) => entry !== '' && (allowed === null || allowed.includes(entry)));
}

/**
 * Build a codec for one screen.
 *
 * @param {object}   options                Options.
 * @param {object}   options.registry       A `createLayoutRegistry()` result.
 * @param {string}   options.defaultType    Layout the screen opens in.
 * @param {string[]} options.sortable       Field ids the screen can sort by.
 * @param {object}   options.defaultSort    `{ field, direction }` at rest.
 * @param {number}   options.defaultPerPage Page size at rest.
 * @param {Function} options.getFilterable  Called with no arguments; returns
 * `[ { field, allowed } ]` — the filter fields that map onto a URL param of the same name, with
 * their allowed values. A function, not an array, because the allowed values come from a config
 * global and a screen may add a field through a filter.
 * @returns {{viewFromSearch: Function, searchFromView: Function}} The codec.
 */
export default function createViewCodec({
	registry,
	defaultType,
	sortable,
	defaultSort,
	defaultPerPage,
	getFilterable,
}) {
	/**
	 * Build the initial view from the router's search params.
	 *
	 * @param {object} search Router search params (may be empty).
	 * @returns {object} A DataViews view object.
	 */
	function viewFromSearch(search = {}) {
		const type = registry.isLayoutType(search.layout) ? search.layout : defaultType;
		const page = Math.max(1, parseInt(search.paged ?? '1', 10) || 1);
		const perPage = PER_PAGE_SIZES.includes(parseInt(search.per_page, 10))
			? parseInt(search.per_page, 10)
			: defaultPerPage;

		const sortField = sortable.includes(search.orderby) ? search.orderby : defaultSort.field;
		const sortDirection = DIRECTIONS.includes(search.order)
			? search.order
			: defaultSort.direction;

		const filters = [];

		getFilterable().forEach(({ field, allowed }) => {
			const values = allowedList(search[field], allowed);

			if (values.length) {
				filters.push({ field, operator: 'isAny', value: values });
			}
		});

		return {
			type,
			page,
			perPage,
			search: typeof search.s === 'string' ? search.s : '',
			filters,
			sort: { field: sortField, direction: sortDirection },
			// Everything layout-shaped — title/media/description fields, media visibility, the
			// default columns, the layout's own sub-object — comes from the registry, so a new
			// layout needs no change here.
			...registry.getLayoutView(type),
		};
	}

	/**
	 * Serialize a view back into search params, omitting everything at its default so the
	 * resting URL stays clean.
	 *
	 * @param {object} view Current view.
	 * @returns {object} Router search params.
	 */
	function searchFromView(view) {
		const search = {};

		if (view.type && view.type !== defaultType) {
			search.layout = view.type;
		}

		if ((view.page ?? 1) > 1) {
			search.paged = String(view.page);
		}

		if (view.perPage && view.perPage !== defaultPerPage) {
			search.per_page = String(view.perPage);
		}

		if (view.search) {
			search.s = view.search;
		}

		if (view.sort?.field && view.sort.field !== defaultSort.field) {
			search.orderby = view.sort.field;
		}

		if (view.sort?.direction && view.sort.direction !== defaultSort.direction) {
			search.order = view.sort.direction;
		}

		const filterable = getFilterable().map((entry) => entry.field);

		(view.filters ?? []).forEach((filter) => {
			const values = []
				.concat(filter.value ?? [])
				.filter((value) => value !== '' && value != null);

			if (!values.length || !filterable.includes(filter.field)) {
				return;
			}

			search[filter.field] = values.join(',');
		});

		return search;
	}

	return { viewFromSearch, searchFromView };
}
