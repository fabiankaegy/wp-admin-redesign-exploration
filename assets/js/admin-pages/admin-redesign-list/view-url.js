/**
 * View state <-> URL round-tripping.
 *
 * The list's view is shareable and reload-safe: layout, page, page size, search, sort and
 * every filter live in the router's search params. `@wordpress/boot` keeps its router
 * location inside the `p` query arg, so writing through `useNavigate` — rather than
 * touching `window.location` — is what keeps wp-admin's own `page=` arg intact.
 *
 * Only a bounded, named set of keys is read or written; unknown params are ignored rather
 * than trusted, and every value is re-validated on the way in. There is deliberately no
 * generic filter codec: a param is only recognized if a field the server told us about
 * claims it.
 */

import {
	AUTHOR_ELEMENTS,
	CONFIG,
	DATE_ELEMENTS,
	DEFAULT_STATUSES,
	STATUS_ELEMENTS,
	getCommentStatusElements,
	getMetaEntries,
	getStickyElements,
	getTaxonomyEntries,
	getVisibilityElements,
} from './config';
import {
	DEFAULT_LAYOUT_TYPE,
	getLayoutTypes,
	getLayoutView,
	getRegisteredFieldIds,
	getViewConfig,
	hasLevels,
	isLayoutType,
} from './layouts';
import { prunePersistedView, readPersistedView } from '../../admin-shared/use-persisted-view';

const DIRECTIONS = ['asc', 'desc'];

/**
 * Fields the server can sort by. Anything else is not offered rather than offered and
 * quietly ignored — `ListController` clamps `orderby` to the shell's own five, and
 * `MetaProvider` claims the meta ids it published as sortable.
 *
 * The meta half comes from the config payload, so it is exactly the set the SERVER said it can
 * order by: a boolean meta key is not in it, because two buckets in an arbitrary order is not a
 * sort.
 *
 * A large list offers only the sorts an index serves (`sortLimit`, see
 * `ListScreen::get_sort_limit()`): `date` is date and ID only, `search` adds the orders
 * ElasticPress sorts by and drops author and meta, `all` is everything.
 */
const SEARCH_SORTS = [
	'title',
	'date',
	'modified',
	'id',
	// Only on a hierarchical post type, because that is the only place the field exists — and it
	// is the sort the tree is drawn in; see `isHierarchyView()`.
	...(CONFIG.hierarchical ? ['menu_order'] : []),
];

const SORTS_BY_LIMIT = {
	date: ['date', 'id'],
	search: SEARCH_SORTS,
	all: [
		...SEARCH_SORTS,
		'author',
		'slug',
		...getMetaEntries()
			.filter((entry) => entry.sortable)
			.map((entry) => entry.fieldId),
	],
};

export const SORTABLE = SORTS_BY_LIMIT[CONFIG.sortLimit] ?? SORTS_BY_LIMIT.all;

/**
 * The sort a list opens in when nothing else has an opinion.
 *
 * A hierarchical post type opens in its own order, ascending — the same `menu_order title ASC` the
 * classic pages table used, and the sort that draws the tree. Everything else opens newest-first,
 * which is what a list of articles is for.
 *
 * @returns {{field: string, direction: string}} Sort.
 */
function builtInSort() {
	return CONFIG.hierarchical
		? { field: 'menu_order', direction: 'asc' }
		: { field: 'date', direction: 'desc' };
}

/**
 * Page sizes the UI offers. `perPageMax` is the server's ceiling; this is the menu.
 */
export const PER_PAGE_SIZES = [10, 20, 50, 100];

/**
 * The key this screen's view preferences are stored under, inside the shared preferences scope.
 *
 * The page slug rather than the post type, because the slug is what identifies a SCREEN: two lists
 * of the same post type registered under different slugs are two screens, and they should be able
 * to be arranged differently.
 */
// `:2`: earlier builds stored every list's opening view as a preference, freezing the defaults of
// the day; the new key starts everyone from the current ones.
export const PREFERENCE_KEY = `${CONFIG.pageSlug || CONFIG.postType}:2`;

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
	return prunePersistedView(readPersistedView(PREFERENCE_KEY), {
		layoutTypes: getLayoutTypes(),
		fieldIds: getRegisteredFieldIds(),
		perPageSizes: PER_PAGE_SIZES,
		sortFields: SORTABLE,
	});
}

/**
 * The resting view: what the list opens as when the URL says nothing, and therefore also what
 * `searchFromView()` treats as "no param needed".
 *
 * Both directions read it, so a screen the actor left on the grid gets a clean URL at rest AND
 * round-trips correctly — a resting default that only one direction knew about would either pin a
 * redundant `layout=grid` into every URL or drop a genuinely non-default one.
 *
 * Precedence, most specific first: an explicit URL param (handled by the caller) beats the actor's
 * persisted preference, which beats the site's `default_view` from WordPress 7.1's
 * `get_entity_view_config_posttype_{postType}` filter, which beats the built-in default. A
 * configuration describes how the screen should open for somebody who has never arranged it; once
 * they have, their own choice is the more specific answer.
 *
 * Every value is validated against this module's own allow-lists at the end, so a stale preference
 * or a configuration naming a sort field `WP_Query` cannot order by, a page size the menu does not
 * offer, or a layout no longer in the registry falls through rather than producing a control that
 * does nothing.
 *
 * @returns {{type: string, perPage: number, sortField: string, sortDirection: string}} Defaults.
 */
export function getDefaultView() {
	const resting = getViewConfig().resting;
	// The actor's own remembered choices outrank the site's configured defaults: a configuration
	// says how the screen should open for someone who has never touched it.
	const persisted = getPersistedView();

	const type = persisted.type ?? resting.type;
	const perPage = parseInt(persisted.perPage ?? resting.perPage, 10);

	const sortField = persisted.sort?.field ?? resting.sort?.field;
	const sortDirection = persisted.sort?.direction ?? resting.sort?.direction;

	const builtIn = builtInSort();

	return {
		type: isLayoutType(type) ? type : DEFAULT_LAYOUT_TYPE,
		perPage: PER_PAGE_SIZES.includes(perPage) ? perPage : CONFIG.perPageDefault,
		sortField: SORTABLE.includes(sortField) ? sortField : builtIn.field,
		sortDirection: DIRECTIONS.includes(sortDirection) ? sortDirection : builtIn.direction,
	};
}

/**
 * The suffix an excluding filter's URL param carries.
 *
 * `?author=3` and `?authorExclude=3` rather than `?author=3&author_op=isNone`: the operator is
 * part of the param name, so a URL says what it does without a second key to read alongside it,
 * and the request the endpoint receives has one argument per `WP_Query` argument it will set.
 */
const EXCLUDE_SUFFIX = 'Exclude';

/**
 * Filter fields that map onto a URL param of the same name, with their allowed values.
 *
 * Status and author come from the server's own element lists; each taxonomy contributes its own
 * param whose allowed values are that taxonomy's term slugs. A taxonomy above the element cap has
 * no element list, so it is not filterable and not in this map.
 *
 * Registered meta joins on the same terms: a key whose schema declares an `enum` — or a boolean,
 * which has an implicit one — contributes a param whose allowed values are those. A free-text or
 * open-numeric key has no value set to pick from, so it is a column and not a filter.
 *
 * `excludable` marks the fields whose `isNone` operator the query layer can actually honour, and
 * it is exactly the set whose fields declare that operator (see fields.jsx). The two have to agree:
 * an operator offered here and dropped there reorders nothing and narrows nothing, and the editor
 * concludes the list is broken.
 *
 * This map is the ONE place a filter param is declared. Both directions of the codec read it, so a
 * field listed here round-trips through the URL without another branch anywhere.
 *
 * @returns {Array<{field: string, allowed: string[]|null, excludable: boolean}>} Filterable fields.
 */
function getFilterableFields() {
	const fields = [
		{
			field: 'status',
			allowed: STATUS_ELEMENTS.map((element) => element.value),
			excludable: true,
		},
	];

	if (AUTHOR_ELEMENTS.length) {
		fields.push({
			field: 'author',
			allowed: AUTHOR_ELEMENTS.map((element) => String(element.value)),
			excludable: true,
		});
	}

	if (DATE_ELEMENTS.length) {
		fields.push({
			field: 'dateMonth',
			allowed: DATE_ELEMENTS.map((element) => String(element.value)),
			excludable: false,
		});
	}

	fields.push({
		field: 'visibility',
		allowed: getVisibilityElements().map((element) => element.value),
		excludable: false,
	});

	if (CONFIG.supportsSticky) {
		fields.push({
			field: 'sticky',
			allowed: getStickyElements().map((element) => element.value),
			excludable: false,
		});
	}

	if (CONFIG.supportsComments) {
		fields.push({
			field: 'comment_status',
			allowed: getCommentStatusElements().map((element) => element.value),
			excludable: false,
		});
	}

	getTaxonomyEntries().forEach((entry) => {
		if (entry.elements.length > 0) {
			fields.push({
				field: entry.fieldId,
				allowed: entry.elements.map((element) => element.value),
				excludable: false,
			});
		}
	});

	getMetaEntries().forEach((entry) => {
		if (entry.filterable && entry.elements.length > 0) {
			fields.push({
				field: entry.fieldId,
				allowed: entry.elements.map((element) => String(element.value)),
				excludable: false,
			});
		}
	});

	return fields;
}

/**
 * Whether a view COULD be drawn as a tree.
 *
 * Three things the tree cannot survive, and nothing else:
 *
 * - The post type has to be hierarchical, or there is no tree to draw.
 * - The layout has to be one that draws levels, which is the table — DataViews renders a row's
 *   depth in the primary cell, and only the table has one.
 * - There can be no search. A set of matches is not a branch: nearly every row in it would be
 *   drawn at the top level, and the indentation would communicate nothing. The classic table
 *   flattens on search for the same reason.
 *
 * Filters are deliberately NOT in that list. A filtered tree is still a tree — the endpoint
 * promotes a row whose parent did not match to the top level, so what comes back is the hierarchy
 * of the rows that matched.
 *
 * @param {object} view Current view.
 * @returns {boolean} True when the tree is available in this view.
 */
function canShowLevels(view) {
	return CONFIG.hierarchical && !view?.search && hasLevels(view?.type);
}

/**
 * Whether a view IS the tree.
 *
 * @param {object} view Current view.
 * @returns {boolean} True when the list should be drawn as a tree.
 */
export function isHierarchyView(view) {
	return canShowLevels(view) && view?.showLevels === true;
}

/**
 * A view with its `showLevels` re-derived.
 *
 * `showLevels` is DataViews' own switch for the indent, and this screen owns the answer rather than
 * reading it, for two reasons that pull in opposite directions:
 *
 * - DataViews writes `showLevels: false` into the view whenever the actor changes the sort. That is
 *   the right default — it is what the classic table did — but it is one-way: nothing in the
 *   DataViews UI turns it back on, so a single click on a column header would cost the tree for
 *   good. Sorting by `Order`, the hierarchy's own ordering, is what brings it back.
 * - A view can stop being able to draw levels without anybody touching the switch — switching to
 *   the grid, or typing in the search box — and a `showLevels: true` left over from before would
 *   have the endpoint assembling a tree nothing renders.
 *
 * So: available and not turned off, or available and explicitly asked for by the sort.
 *
 * @param {object} view A DataViews view.
 * @returns {object} The same view, with `showLevels` set.
 */
export function withLevels(view) {
	const available = canShowLevels(view);
	const wanted = view?.showLevels !== false || view?.sort?.field === 'menu_order';

	return { ...view, showLevels: available && wanted };
}

/**
 * Split a comma-separated param into a validated value list.
 *
 * @param {string}        value   Raw param value.
 * @param {string[]|null} allowed Allowed values, or null to accept any non-empty string.
 * @returns {string[]} Allowed values only.
 */
function allowedList(value, allowed) {
	return String(value ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter((entry) => entry !== '' && (allowed === null || allowed.includes(entry)));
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

	getFilterableFields().forEach(({ field, allowed, excludable }) => {
		const values = allowedList(search[field], allowed);

		if (values.length) {
			// A status filter that names every default status is the default view, so it is not
			// a filter — carrying it would put a chip on screen that narrows nothing.
			if (field !== 'status' || values.length !== DEFAULT_STATUSES.length) {
				filters.push({ field, operator: 'isAny', value: values });
			}
		}

		if (!excludable) {
			return;
		}

		const excluded = allowedList(search[field + EXCLUDE_SUFFIX], allowed);

		if (excluded.length) {
			filters.push({ field, operator: 'isNone', value: excluded });
		}
	});

	/*
	 * `post_status` and `author` are not ours: they are the query args wp-admin's own status links
	 * and "Mine" link use, and ScreenManager carries them through the redirect so a bookmark of
	 * "Drafts" or of somebody's own posts lands on the same subset here. Each is only honoured
	 * when no explicit filter of ours already claimed that field.
	 */
	if (!filters.some((filter) => filter.field === 'status')) {
		const legacyStatus = allowedList(
			search.post_status,
			STATUS_ELEMENTS.map((element) => element.value),
		);

		if (legacyStatus.length) {
			filters.push({ field: 'status', operator: 'isAny', value: legacyStatus });
		}
	}

	if (AUTHOR_ELEMENTS.length && !filters.some((filter) => filter.field === 'author')) {
		const legacyAuthor = allowedList(
			search.author,
			AUTHOR_ELEMENTS.map((element) => String(element.value)),
		);

		if (legacyAuthor.length) {
			filters.push({ field: 'author', operator: 'isAny', value: legacyAuthor });
		}
	}

	/*
	 * `m` is the classic list's own month parameter, in the same `YYYYMM` shape this screen's
	 * `dateMonth` filter uses — so a bookmark of "August 2026" needs no translating, only
	 * recognizing.
	 */
	if (DATE_ELEMENTS.length && !filters.some((filter) => filter.field === 'dateMonth')) {
		const legacyMonth = allowedList(
			search.m,
			DATE_ELEMENTS.map((element) => String(element.value)),
		);

		if (legacyMonth.length) {
			filters.push({ field: 'dateMonth', operator: 'isAny', value: legacyMonth });
		}
	}

	const parent = parseInt(search.parent, 10);

	if (CONFIG.hierarchical && Number.isInteger(parent) && parent > 0) {
		filters.push({ field: 'parentFamily', operator: 'is', value: parent });
	}

	const layoutView = getLayoutView(type);
	/*
	 * The configured view and the remembered one each describe one layout: the columns of a table
	 * are not the fields of a list. Each applies only when the view opens in the layout it was
	 * written for; any other layout opens with its own defaults.
	 */
	const configType = getViewConfig().resting.type ?? DEFAULT_LAYOUT_TYPE;
	const configView = type === configType ? getViewConfig().defaultView : {};
	/*
	 * The field-shaped half of the persisted view only — the three keys destructured away were
	 * already resolved above, where an explicit URL param outranks the preference. Spreading them
	 * again below would put the preference back on top and make `?layout=…` do nothing.
	 */
	const {
		type: _persistedType,
		perPage: _persistedPerPage,
		sort: _persistedSort,
		...remembered
	} = getPersistedView();
	const persisted =
		!_persistedType || _persistedType === type ? remembered : {};

	return withLevels({
		type,
		page,
		perPage,
		search: typeof search.s === 'string' ? search.s : '',
		filters,
		sort: { field: sortField, direction: sortDirection },
		// Everything layout-shaped — title/media/description fields, media visibility, the
		// default columns, the layout's own sub-object — comes from the registry, so a new
		// layout needs no change here.
		...layoutView,
		/*
		 * `default_view` is the view the entity OPENS in, so its own field choices win over the
		 * layout's generic ones on this first render. Switching layout afterwards hands over to
		 * `defaultLayouts`, which the registry already merged the per-layout configuration into.
		 * Field ids were validated against the registered fields in layouts.js, so nothing here
		 * can name a column this screen does not have.
		 */
		...configView,
		/*
		 * Last, so the actor's own arrangement wins: which columns they kept and whether they
		 * turned media on are decisions they made about THIS screen, and a site default should not
		 * undo them on the next visit. Only the field-shaped keys reach here; see the destructure
		 * above.
		 */
		...persisted,
		/*
		 * ...except `layout`, which merges rather than replaces. A persisted `density` must not
		 * take the registry's column `styles` with it — those are code, not a preference.
		 */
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
	});
}

/**
 * Serialize a view back into search params, omitting everything at its default so the
 * resting URL stays clean.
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

	const filterable = getFilterableFields();

	(view.filters ?? []).forEach((filter) => {
		const values = []
			.concat(filter.value ?? [])
			.filter((value) => value !== '' && value != null);

		if (!values.length) {
			return;
		}

		if (filter.field === 'parentFamily') {
			search.parent = String(values[0]);
			return;
		}

		const entry = filterable.find((candidate) => candidate.field === filter.field);

		if (!entry) {
			return;
		}

		if (filter.operator === 'isNone') {
			// An excluding filter on a field that cannot honour one is dropped rather than
			// written as an including one, which would narrow to the opposite of what the chip
			// says.
			if (entry.excludable) {
				search[filter.field + EXCLUDE_SUFFIX] = values.join(',');
			}

			return;
		}

		if (filter.field === 'status' && values.length === DEFAULT_STATUSES.length) {
			return;
		}

		search[filter.field] = values.join(',');
	});

	return search;
}
