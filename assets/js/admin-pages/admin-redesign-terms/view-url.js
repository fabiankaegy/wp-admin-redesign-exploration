/**
 * View state <-> URL round-tripping for a term screen.
 *
 * The screen's view is shareable and reload-safe: layout, page, page size, search, sort and the
 * parent filter live in the router's search params. `@wordpress/boot` keeps its router location
 * inside the `p` query arg, so writing through `useNavigate` — rather than touching
 * `window.location` — is what keeps wp-admin's own `page=` arg intact.
 *
 * Only a bounded, named set of keys is read or written; unknown params are ignored rather than
 * trusted, and every value is re-validated on the way in.
 *
 * The generic machinery in `admin-shared/view-url.js` is deliberately NOT reused here. That factory
 * is built for a screen whose whole collection is in the browser and whose filters are all
 * `isAny` over a value list; a term screen queries the server, and its one filter is an `is` over a
 * parent whose `0` means "the top level" rather than "nothing selected" — which the shared codec's
 * empty-value pruning would throw away.
 */

import { CONFIG, getMetaEntries, getParentFilterElements } from './config';
import {
	DEFAULT_LAYOUT_TYPE,
	getLayoutTypes,
	getLayoutView,
	getRegisteredFieldIds,
	getViewConfig,
	isLayoutType,
} from './layouts';
import { prunePersistedView, readPersistedView } from '../../admin-shared/use-persisted-view';

const DIRECTIONS = ['asc', 'desc'];

/**
 * Fields the server can sort by.
 *
 * Exactly what `TermsController::SORTABLE` accepts, with `id` spelled the way the field is — the
 * controller translates it to `term_id`. Anything else is not offered rather than offered and
 * quietly ignored: a table that reorders and shows the same rows reads as broken.
 *
 * `parent` is absent even though `WP_Term_Query` can order by it: sorting by a parent's numeric ID
 * groups siblings in the order their parents happened to be created, which looks like a hierarchy
 * and is not one.
 *
 * The meta half comes from the config payload, so it is exactly the set the SERVER said it can order
 * by: a boolean meta key is not in it, because two buckets in an arbitrary order is not a sort.
 */
export const SORTABLE = [
	'name',
	'slug',
	'count',
	'description',
	'id',
	...getMetaEntries()
		.filter((entry) => entry.sortable)
		.map((entry) => entry.fieldId),
];

/**
 * Page sizes the UI offers. `perPageMax` is the server's ceiling; this is the menu.
 */
export const PER_PAGE_SIZES = [10, 20, 50, 100];

/**
 * The key this screen's view preferences are stored under, inside the shared preferences scope.
 *
 * The page slug rather than the taxonomy, because the slug is what identifies a SCREEN.
 */
export const PREFERENCE_KEY = CONFIG.pageSlug || `terms-${CONFIG.taxonomy}`;

/**
 * The URL and request param the parent filter travels under.
 *
 * The FIELD is `parentOf` and the PARAM is `parent`, and the two differ on purpose: `parent` is
 * already the display column's id (it renders the parent's name), and DataViews keys a filter to a
 * field id, so one name cannot be both a text column and an integer filter. This constant is the
 * one place the translation is written down.
 */
export const PARENT_FILTER_FIELD = 'parentOf';

/**
 * The actor's remembered view choices for this screen, validated against what exists now.
 *
 * A persisted preference outlives the code that wrote it, so the pruning is not optional: a plugin
 * that added a column can be deactivated and a layout can be filtered away, and a stale preference
 * should quietly stop mattering rather than pin the screen to something that no longer exists.
 *
 * @returns {object} A view fragment — possibly empty.
 */
export function getPersistedView() {
	const view = prunePersistedView(readPersistedView(PREFERENCE_KEY), {
		layoutTypes: getLayoutTypes(),
		fieldIds: getRegisteredFieldIds(),
		perPageSizes: PER_PAGE_SIZES,
		sortFields: SORTABLE,
	});

	/*
	 * The list's rows used to show the parent and the count as two fields, at balanced density.
	 * A preference saved then is that old default, not a choice, so it gives way to the summary
	 * line rather than keep the old rows for everyone who has opened the screen before.
	 */
	const isOldListDefault =
		'list' === (view.type ?? DEFAULT_LAYOUT_TYPE) &&
		Array.isArray(view.fields) &&
		view.fields.length > 0 &&
		view.fields.every((id) => ['parent', 'count'].includes(id));

	if (isOldListDefault) {
		delete view.fields;
		delete view.layout;
	}

	return view;
}

/**
 * The resting view: what the screen opens as when the URL says nothing, and therefore also what
 * `searchFromView()` treats as "no param needed".
 *
 * Precedence, most specific first: an explicit URL param (handled by the caller) beats the actor's
 * persisted preference, which beats the site's `default_view` from WordPress 7.1's
 * `get_entity_view_config_taxonomy_{taxonomy}` filter, which beats the built-in default.
 *
 * Terms rest alphabetically, which is what the classic term table does and the only order a list of
 * names reads well in.
 *
 * @returns {{type: string, perPage: number, sortField: string, sortDirection: string}} Defaults.
 */
export function getDefaultView() {
	const resting = getViewConfig().resting;
	const persisted = getPersistedView();

	const type = persisted.type ?? resting.type;
	const perPage = parseInt(persisted.perPage ?? resting.perPage, 10);
	const sortField = persisted.sort?.field ?? resting.sort?.field;
	const sortDirection = persisted.sort?.direction ?? resting.sort?.direction;

	return {
		type: isLayoutType(type) ? type : DEFAULT_LAYOUT_TYPE,
		perPage: PER_PAGE_SIZES.includes(perPage) ? perPage : CONFIG.perPageDefault,
		sortField: SORTABLE.includes(sortField) ? sortField : 'name',
		sortDirection: DIRECTIONS.includes(sortDirection) ? sortDirection : 'asc',
	};
}

/**
 * The parent the URL asked to narrow to, or null.
 *
 * `'0'` is a value, not an absence — it is how the top level is asked for — so the check is against
 * the allowed element list rather than against truthiness.
 *
 * @param {object} search Router search params.
 * @returns {string|null} A validated parent value.
 */
function parentFromSearch(search) {
	const allowed = getParentFilterElements().map((element) => element.value);
	const raw = search?.parent;

	if (raw === undefined || raw === null || raw === '') {
		return null;
	}

	const value = String(raw);

	return allowed.includes(value) ? value : null;
}

/**
 * Meta fields that map onto a URL param of the same name, with their allowed values.
 *
 * A key whose schema declares an `enum` — or a boolean, which has an implicit one — contributes a
 * param whose allowed values are those. A free-text or open-numeric key has no value set to pick
 * from, so it is a column and not a filter, and the server publishes `filterable: false` for it.
 *
 * @returns {Array<{field: string, allowed: string[]}>} Filterable meta fields.
 */
function getFilterableMetaFields() {
	return getMetaEntries()
		.filter((entry) => entry.filterable && entry.elements.length > 0)
		.map((entry) => ({
			field: entry.fieldId,
			allowed: entry.elements.map((element) => String(element.value)),
		}));
}

/**
 * Build the initial view from the router's search params.
 *
 * @param {object} search Router search params (may be empty).
 * @returns {object} A DataViews view object.
 */
export function viewFromSearch(search = {}) {
	// The URL wins wherever it says something; the resting defaults — which the entity view
	// configuration may have moved — fill in the rest.
	const defaults = getDefaultView();

	const type = isLayoutType(search.layout) ? search.layout : defaults.type;
	const page = Math.max(1, parseInt(search.paged ?? '1', 10) || 1);
	const perPage = PER_PAGE_SIZES.includes(parseInt(search.per_page, 10))
		? parseInt(search.per_page, 10)
		: defaults.perPage;

	const sortField = SORTABLE.includes(search.orderby) ? search.orderby : defaults.sortField;
	const sortDirection = DIRECTIONS.includes(search.order) ? search.order : defaults.sortDirection;

	const filters = [];
	const parent = parentFromSearch(search);

	if (null !== parent) {
		filters.push({ field: PARENT_FILTER_FIELD, operator: 'is', value: parent });
	}

	getFilterableMetaFields().forEach(({ field, allowed }) => {
		const values = String(search[field] ?? '')
			.split(',')
			.map((entry) => entry.trim())
			.filter((entry) => entry !== '' && allowed.includes(entry));

		if (values.length) {
			filters.push({ field, operator: 'isAny', value: values });
		}
	});

	const layoutView = getLayoutView(type);
	const configView = getViewConfig().defaultView;
	/*
	 * The field-shaped half of the persisted view only — the three keys destructured away were
	 * already resolved above, where an explicit URL param outranks the preference. Spreading them
	 * again below would put the preference back on top and make `?layout=…` do nothing.
	 */
	const {
		type: _persistedType,
		perPage: _persistedPerPage,
		sort: _persistedSort,
		...persisted
	} = getPersistedView();

	return {
		type,
		page,
		perPage,
		// `s` is the classic term table's own search arg as well as ours, which is what lets the
		// redirect off `edit-tags.php` carry a search straight through.
		search: typeof search.s === 'string' ? search.s : '',
		filters,
		sort: { field: sortField, direction: sortDirection },
		// Everything layout-shaped comes from the registry, so a new layout needs no change here.
		...layoutView,
		// `default_view` is the view the entity OPENS in, so its own field choices win over the
		// layout's generic ones on this first render. Field ids were validated in layouts.js.
		...configView,
		// Last, so the actor's own arrangement wins: which columns they kept is a decision they made
		// about THIS screen, and a site default should not undo it on the next visit.
		...persisted,
		// ...except `layout`, which merges rather than replaces: a persisted `density` must not take
		// the registry's column `styles` with it — those are code, not a preference.
		layout: {
			...layoutView.layout,
			...configView.layout,
			...persisted.layout,
			styles: {
				...layoutView.layout?.styles,
				...configView.layout?.styles,
				...persisted.layout?.styles,
			},
		},
	};
}

/**
 * Serialize a view back into search params, omitting everything at its default so the resting URL
 * stays clean.
 *
 * @param {object} view Current view.
 * @returns {object} Router search params.
 */
export function searchFromView(view) {
	const search = {};
	// The same resting defaults `viewFromSearch()` fills in, so "at its default" means the same
	// thing in both directions.
	const defaults = getDefaultView();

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

	if (view.sort?.field && view.sort.field !== defaults.sortField) {
		search.orderby = view.sort.field;
	}

	if (view.sort?.direction && view.sort.direction !== defaults.sortDirection) {
		search.order = view.sort.direction;
	}

	const allowed = getParentFilterElements().map((element) => element.value);
	const metaFilters = getFilterableMetaFields();

	(view.filters ?? []).forEach((filter) => {
		if (filter.field === PARENT_FILTER_FIELD) {
			const value = String([].concat(filter.value ?? [])[0] ?? '');

			// An empty string is DataViews clearing the filter; `'0'` is the top level, and it
			// survives.
			if (value !== '' && allowed.includes(value)) {
				search.parent = value;
			}

			return;
		}

		const meta = metaFilters.find((entry) => entry.field === filter.field);

		if (!meta) {
			return;
		}

		const values = []
			.concat(filter.value ?? [])
			.map((value) => String(value))
			.filter((value) => value !== '' && meta.allowed.includes(value));

		if (values.length) {
			search[filter.field] = values.join(',');
		}
	});

	return search;
}
