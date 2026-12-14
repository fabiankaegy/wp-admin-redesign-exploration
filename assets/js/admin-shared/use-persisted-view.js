/**
 * Per-user view persistence, on core's preferences store.
 *
 * A DataViews screen has two kinds of view state, and they belong in different places. Which
 * layout you like, which columns you keep, how you sort, how many rows you want — those are
 * working habits: they should follow you to the screen without being in the URL, and they should
 * survive a reload and a new browser. Which page you are on, what you typed in the search box and
 * which filters are active are the opposite: they describe one particular look at the data, they
 * belong in the URL where they can be shared, and persisting them would mean coming back later to
 * a list that is silently narrowed with no visible reason. (Deliberate filter sets are what the
 * saved-filters feature is for.)
 *
 * ## No bootstrap here, on purpose
 *
 * Core already wires the persistence layer for us. `wp-preferences` carries
 * `wp-preferences-persistence` as an automatic dependency (script-loader.php), and core attaches
 * an inline script to that handle which reads the user's `persisted_preferences` meta
 * SERVER-SIDE, hands it to `__unstableCreatePersistenceLayer()`, and dispatches
 * `setPersistenceLayer()`. So any screen that depends on `wp-preferences` gets the whole thing,
 * with the data already inlined — no fetch on first paint, and nothing for us to preload.
 *
 * That is why this module never calls `setPersistenceLayer()` itself. Doing so would replace the
 * layer core installed, re-await a `get()` we do not need, and race any other screen that had the
 * same idea. Importing `@wordpress/preferences` is the entire integration: the build records
 * `wp-preferences` as a classic dependency, the carrier handle pulls it in, and core's bootstrap
 * runs before our module evaluates.
 *
 * Writes go through the store's `set` action. The layer underneath writes `localStorage`
 * synchronously and debounces a `PUT /wp/v2/users/me` with `keepalive`, so a change survives the
 * actor navigating away immediately after making it.
 */

import { useCallback, useEffect, useRef } from '@wordpress/element';
import { select, useDispatch } from '@wordpress/data';
import { store as preferencesStore } from '@wordpress/preferences';

/**
 * The preferences scope every DataViews screen in this plugin shares.
 *
 * One scope, keyed per screen, rather than a scope per screen: the scope is the namespace in the
 * stored object, and a reader that wants to know "what has this plugin persisted" should not have
 * to guess at a list of scope names.
 */
export const PREFERENCES_SCOPE = 'admin-redesign/dataviews';

/**
 * How long a view has to settle before it is written.
 *
 * Dragging a column width or clicking through pagination changes the view several times a second.
 * The layer underneath debounces the network call on its own, but the store write also notifies
 * every subscriber, so settling here keeps the whole chain quiet.
 */
const WRITE_DEBOUNCE_MS = 500;

/**
 * The view keys worth remembering between visits.
 *
 * Everything here is a preference — a choice about how to look at the list. `page`, `search` and
 * `filters` are deliberately absent: they describe one look AT the data rather than a preference
 * about it, and they already round-trip through the URL.
 */
const PERSISTED_KEYS = [
	'type',
	'fields',
	'sort',
	'perPage',
	'showMedia',
	'showTitle',
	'showLevels',
	'layout',
];

/**
 * Whether core's persistence layer is installed.
 *
 * When it is not — an unexpected load order, or a screen that forgot to depend on
 * `wp-preferences` — reads return nothing and writes stay in memory for the session. That is a
 * graceful degradation rather than a broken screen, so nothing here throws on its absence.
 *
 * @returns {boolean} True when preferences will actually persist.
 */
export function isPersistenceAvailable() {
	return !!select(preferencesStore);
}

/**
 * The view a screen last left behind, as stored — unvalidated.
 *
 * Read through the non-hook `select` because the initial view is resolved by a plain function
 * (the URL codec) rather than inside a component. That is safe here: core's bootstrap has already
 * populated the store by the time a boot page's content module evaluates.
 *
 * @param {string} key Per-screen preference key — the page slug or post type.
 * @returns {object|null} The stored view fragment, or null when there is none.
 */
export function readPersistedView(key) {
	if (!key || !isPersistenceAvailable()) {
		return null;
	}

	const stored = select(preferencesStore).get(PREFERENCES_SCOPE, key);

	return stored && typeof stored === 'object' ? stored : null;
}

/**
 * Validate a stored view fragment against what the screen can actually honour.
 *
 * A persisted preference outlives the code that wrote it: a plugin that added a column can be
 * deactivated, a layout can be filtered away, a page-size menu can change. Every value is
 * therefore checked against what exists NOW, and anything unrecognized is dropped rather than
 * applied — a stale preference should quietly stop mattering, not take the screen down or pin it
 * to a layout that no longer exists.
 *
 * Returns an empty object rather than null when nothing survives, so callers can spread it
 * unconditionally.
 *
 * @param {object|null} stored                 Stored view fragment.
 * @param {object}      [known]                What this screen supports. Anything omitted rejects
 * every stored value it would have validated, which is the safe direction for a caller that has
 * not told us what exists.
 * @param {string[]}    [known.layoutTypes]    Registered layout types.
 * @param {string[]}    [known.fieldIds]       Registered field ids.
 * @param {number[]}    [known.perPageSizes]   Page sizes the UI offers.
 * @param {string[]}    [known.sortFields]     Fields the query layer can sort by.
 * @returns {object} The subset of the stored fragment this screen can honour.
 */
export function prunePersistedView(stored, known) {
	if (!stored || typeof stored !== 'object') {
		return {};
	}

	const { layoutTypes = [], fieldIds = [], perPageSizes, sortFields } = known ?? {};
	const view = {};

	if (layoutTypes.includes(stored.type)) {
		view.type = stored.type;
	}

	if (Array.isArray(stored.fields)) {
		const fields = stored.fields.filter((id) => fieldIds.includes(id));

		/*
		 * An empty result is kept, unlike the entity-view-config equivalent: "I hid every column"
		 * is a real choice a persisted view has to be able to express, whereas a configuration
		 * that names only unknown fields is a mistake. Only a wholly unrecognized list falls
		 * through.
		 */
		if (fields.length || stored.fields.length === 0) {
			view.fields = fields;
		}
	}

	if (typeof stored.showMedia === 'boolean') {
		view.showMedia = stored.showMedia;
	}

	if (typeof stored.showTitle === 'boolean') {
		view.showTitle = stored.showTitle;
	}

	if (typeof stored.showLevels === 'boolean') {
		view.showLevels = stored.showLevels;
	}

	const perPage = parseInt(stored.perPage, 10);

	if (
		Number.isInteger(perPage) &&
		perPage > 0 &&
		(!perPageSizes || perPageSizes.includes(perPage))
	) {
		view.perPage = perPage;
	}

	if (stored.sort && typeof stored.sort === 'object') {
		const field = stored.sort.field;
		const direction = stored.sort.direction;

		if ((!sortFields || sortFields.includes(field)) && ['asc', 'desc'].includes(direction)) {
			view.sort = { field, direction };
		}
	}

	if (stored.layout && typeof stored.layout === 'object') {
		const layout = {};

		if (['compact', 'balanced', 'comfortable'].includes(stored.layout.density)) {
			layout.density = stored.layout.density;
		}

		// The grid's tile size. Any positive number: the grid clamps it to what fits.
		if (Number.isFinite(stored.layout.previewSize) && stored.layout.previewSize > 0) {
			layout.previewSize = stored.layout.previewSize;
		}

		if (Array.isArray(stored.layout.badgeFields)) {
			layout.badgeFields = stored.layout.badgeFields.filter((id) => fieldIds.includes(id));
		}

		if (stored.layout.styles && typeof stored.layout.styles === 'object') {
			layout.styles = Object.fromEntries(
				Object.entries(stored.layout.styles).filter(([id]) => fieldIds.includes(id)),
			);
		}

		if (Object.keys(layout).length) {
			view.layout = layout;
		}
	}

	return view;
}

/**
 * The persistable fragment of a view.
 *
 * @param {object} view A DataViews view.
 * @returns {object} Just the keys worth remembering.
 */
function persistableFrom(view) {
	const fragment = {};

	PERSISTED_KEYS.forEach((key) => {
		if (view?.[key] !== undefined) {
			fragment[key] = view[key];
		}
	});

	return fragment;
}

/**
 * A fragment's identity for the "already stored?" check.
 *
 * Stored preferences make a round trip through PHP, which writes an empty object back as an empty
 * array: a view with `layout.styles: {}` comes back as `styles: []`. Compared as plain JSON, the two
 * never match and the screen rewrote an unchanged view on every load. Here an empty array and an
 * empty object read the same. Only the comparison uses this; what is written is the view itself.
 *
 * @param {object} fragment A persistable view fragment.
 * @returns {string} Comparable JSON.
 */
function identityOf(fragment) {
	return JSON.stringify(fragment, (_key, value) =>
		value && typeof value === 'object' && Object.keys(value).length === 0 ? null : value,
	);
}

/**
 * Persist a screen's view preferences as they change.
 *
 * Call it with the live view; it writes the durable subset, debounced, skipping writes that would
 * store what is already stored. The comparison is a JSON round trip, which is exact for the value
 * types a view fragment holds (strings, numbers, booleans, arrays and plain objects) and cheap at
 * this size.
 *
 * @param {string} key    Per-screen preference key — the page slug or post type.
 * @param {object} [view] The current view.
 * @returns {Function} `reset()`, which forgets this screen's stored view.
 */
export default function usePersistedView(key, view) {
	const { set } = useDispatch(preferencesStore);
	const timerRef = useRef(null);
	// What we believe is stored. Seeded from the store so the first render of an unchanged view
	// does not rewrite what it just read.
	const writtenRef = useRef(null);

	/*
	 * What the screen opened as counts as written. Only a change the actor makes is stored: storing
	 * the opening view would freeze today's defaults as everyone's preference, and a better default
	 * later would never reach them.
	 */
	if (writtenRef.current === null) {
		writtenRef.current = identityOf(persistableFrom(readPersistedView(key) ?? view ?? {}));
	}

	useEffect(() => {
		if (!key || !view || !isPersistenceAvailable()) {
			return undefined;
		}

		const next = persistableFrom(view);
		const identity = identityOf(next);

		if (identity === writtenRef.current) {
			return undefined;
		}

		timerRef.current = setTimeout(() => {
			writtenRef.current = identity;
			void set(PREFERENCES_SCOPE, key, JSON.parse(JSON.stringify(next)));
		}, WRITE_DEBOUNCE_MS);

		return () => clearTimeout(timerRef.current);
	}, [key, view, set]);

	return useCallback(() => {
		// `undefined` rather than an empty object: the store's `get` falls back to the scope's
		// defaults when a value is undefined, so this restores the built-in view rather than
		// storing "an empty view".
		writtenRef.current = identityOf({});
		void set(PREFERENCES_SCOPE, key, undefined);
	}, [key, set]);
}
