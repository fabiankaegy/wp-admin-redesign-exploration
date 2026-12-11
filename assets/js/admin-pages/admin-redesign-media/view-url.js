/**
 * The Media screen's view <-> URL codec.
 *
 * Which layout, which columns, the sort, the page size and the tile size are habits: they are read
 * from the actor's stored preferences and never put in the URL unless they differ from them. The
 * page, the search and the filters describe one look at the library, so they live in the URL, where
 * a reload keeps them and a link shares them.
 *
 * Everything here is server-side: a filter is a REST query argument, see `use-media.js`.
 */

import { prunePersistedView, readPersistedView } from '../../admin-shared/use-persisted-view';
import { allowedList } from '../../admin-shared/view-url';
import { CONFIG, KIND_ELEMENTS } from './config';
import { DEFAULT_LAYOUT_TYPE, getLayoutTypes, getLayoutView, isLayoutType } from './layouts';

const DIRECTIONS = ['asc', 'desc'];

/**
 * Fields the REST route can order by. Not file size, dimensions or type: `/wp/v2/media` has no
 * `orderby` for them, and a sort the server ignores is worse than no sort.
 */
export const SORTABLE = ['date', 'title', 'modified', 'author'];

/**
 * A library is read newest first, as the classic one is.
 */
const DEFAULT_SORT = { field: 'date', direction: 'desc' };

/**
 * 48 fills a laptop screen of small tiles without a second request; 96 is one short of the REST
 * route's ceiling.
 */
export const PER_PAGE_SIZES = [24, 48, 96];
const DEFAULT_PER_PAGE = 48;

export const PREFERENCE_KEY = CONFIG.pageSlug;

/**
 * Filter-only field ids. Neither is a column: they exist so the filter bar has something to hang
 * the control on.
 */
export const KIND_FIELD = 'media_kind';
export const ATTACHED_FIELD = 'attached';

/**
 * The URL param a taxonomy's filter travels under. Prefixed, so a taxonomy whose REST base is
 * `author` or `s` cannot shadow one of the screen's own params.
 *
 * @param {string} restBase Taxonomy REST base.
 * @returns {string} Param name.
 */
const taxonomyParam = (restBase) => `tax_${restBase}`;

/**
 * A list of positive integer IDs out of a comma-separated param.
 *
 * @param {*} value Raw param value.
 * @returns {number[]} IDs.
 */
function idList(value) {
	return allowedList(value, null)
		.map((entry) => parseInt(entry, 10))
		.filter((id) => Number.isInteger(id) && id > 0);
}

/**
 * What the actor's stored preferences say about this screen, limited to what still exists.
 *
 * @param {string[]} fieldIds Registered field ids.
 * @returns {object} View fragment.
 */
function getPersistedView(fieldIds) {
	return prunePersistedView(readPersistedView(PREFERENCE_KEY), {
		layoutTypes: getLayoutTypes(),
		fieldIds,
		perPageSizes: PER_PAGE_SIZES,
		sortFields: SORTABLE,
	});
}

/**
 * The view at rest: the built-in defaults with the actor's preferences over them.
 *
 * @param {string[]} fieldIds Registered field ids.
 * @returns {{type: string, perPage: number, sort: object}} Resting values.
 */
function getDefaults(fieldIds) {
	const persisted = getPersistedView(fieldIds);

	return {
		type: persisted.type ?? DEFAULT_LAYOUT_TYPE,
		perPage: persisted.perPage ?? DEFAULT_PER_PAGE,
		sort: persisted.sort ?? DEFAULT_SORT,
	};
}

/**
 * Router search params -> a DataViews view.
 *
 * @param {object}   search   Router search params (may be empty).
 * @param {string[]} fieldIds Registered field ids.
 * @returns {object} View.
 */
export function viewFromSearch(search = {}, fieldIds = []) {
	const defaults = getDefaults(fieldIds);
	const type = isLayoutType(search.layout) ? search.layout : defaults.type;
	const perPage = PER_PAGE_SIZES.includes(parseInt(search.per_page, 10))
		? parseInt(search.per_page, 10)
		: defaults.perPage;

	const filters = [];

	const kinds = allowedList(
		search.kind,
		KIND_ELEMENTS.map((element) => element.value),
	);
	if (kinds.length) {
		filters.push({ field: KIND_FIELD, operator: 'isAny', value: kinds });
	}

	if (['yes', 'no'].includes(search.attached)) {
		filters.push({ field: ATTACHED_FIELD, operator: 'isAny', value: [search.attached] });
	}

	[
		['author', 'isAny'],
		['author_exclude', 'isNone'],
	].forEach(([param, operator]) => {
		const ids = idList(search[param]);
		if (ids.length) {
			filters.push({ field: 'author', operator, value: ids });
		}
	});

	[
		['after', 'date', 'after'],
		['before', 'date', 'before'],
		['modified_after', 'modified', 'after'],
		['modified_before', 'modified', 'before'],
	].forEach(([param, field, operator]) => {
		if (typeof search[param] === 'string' && search[param] !== '') {
			filters.push({ field, operator, value: search[param] });
		}
	});

	CONFIG.taxonomies.forEach(({ restBase }) => {
		// As strings, which is how the taxonomy's field carries its term IDs.
		const ids = idList(search[taxonomyParam(restBase)]).map(String);
		if (ids.length) {
			filters.push({ field: restBase, operator: 'isAny', value: ids });
		}
	});

	const layoutView = getLayoutView(type);
	const stored = getPersistedView(fieldIds);
	// A stored column list or tile size belongs to the layout it was chosen in.
	const {
		type: _type,
		perPage: _perPage,
		sort: _sort,
		layout: storedLayout,
		...persisted
	} = type === (stored.type ?? DEFAULT_LAYOUT_TYPE) ? stored : {};

	return {
		type,
		page: Math.max(1, parseInt(search.paged ?? '1', 10) || 1),
		perPage,
		search: typeof search.s === 'string' ? search.s : '',
		filters,
		sort: {
			field: SORTABLE.includes(search.orderby) ? search.orderby : defaults.sort.field,
			direction: DIRECTIONS.includes(search.order) ? search.order : defaults.sort.direction,
		},
		...layoutView,
		...persisted,
		layout: { ...layoutView.layout, ...storedLayout },
	};
}

/**
 * A DataViews view -> router search params. Only what differs from the view at rest is written.
 *
 * @param {object}   view     Current view.
 * @param {string[]} fieldIds Registered field ids.
 * @returns {object} Flat search params.
 */
export function searchFromView(view, fieldIds = []) {
	const defaults = getDefaults(fieldIds);
	const search = {};

	if (view.type && view.type !== defaults.type) {
		search.layout = view.type;
	}
	if ((view.page ?? 1) > 1) {
		search.paged = String(view.page);
	}
	if (view.perPage && view.perPage !== defaults.perPage) {
		search.per_page = String(view.perPage);
	}
	if (view.search) {
		search.s = view.search;
	}
	if (view.sort?.field && view.sort.field !== defaults.sort.field) {
		search.orderby = view.sort.field;
	}
	if (view.sort?.direction && view.sort.direction !== defaults.sort.direction) {
		search.order = view.sort.direction;
	}

	const taxonomyBases = CONFIG.taxonomies.map((taxonomy) => taxonomy.restBase);

	(view.filters ?? []).forEach(({ field, operator, value }) => {
		const values = [].concat(value ?? []).filter((entry) => entry !== '' && entry != null);

		if (!values.length) {
			return;
		}

		if (field === KIND_FIELD) {
			search.kind = values.join(',');
		} else if (field === ATTACHED_FIELD) {
			// Attached and unattached together is every file: nothing to carry.
			if (values.length === 1) {
				search.attached = String(values[0]);
			}
		} else if (field === 'author') {
			search[operator === 'isNone' ? 'author_exclude' : 'author'] = values.join(',');
		} else if (field === 'date' && ['before', 'after'].includes(operator)) {
			search[operator] = String(values[0]);
		} else if (field === 'modified' && ['before', 'after'].includes(operator)) {
			search[`modified_${operator}`] = String(values[0]);
		} else if (taxonomyBases.includes(field)) {
			search[taxonomyParam(field)] = values.join(',');
		}
	});

	return search;
}
