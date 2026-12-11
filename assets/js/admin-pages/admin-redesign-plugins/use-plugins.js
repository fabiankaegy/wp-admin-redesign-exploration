/**
 * The installed plugins, read through core's own entity store.
 *
 * `/wp/v2/plugins` is not paginated — core-data declares the `plugin` entity
 * `supportsPagination: false` and the controller returns every installed plugin in one response —
 * so the whole set arrives at once and DataViews filters, sorts and paginates it in the browser.
 * That is why this screen has no REST controller of its own for reads.
 */

import { useCallback, useMemo } from '@wordpress/element';
import { useDispatch, useSelect } from '@wordpress/data';
import { store as coreStore, useEntityRecords } from '@wordpress/core-data';

const EMPTY_ARRAY = [];

/**
 * The one query this screen makes.
 *
 * A module constant, not an inline literal: `useEntityRecords` keys its subscription on the query
 * object's identity, so a fresh literal per render re-subscribes on every render.
 *
 * Empty on purpose. Core-data's `plugin` entity already forces `context=edit` on the wire through
 * its `baseURLParams`, so `description.raw` is present without asking — and asking anyway would
 * mean the individual `getEntityRecord` resolutions the write path touches are cached under a
 * different argument set than the collection was fetched with.
 *
 * @type {object}
 */
export const QUERY = {};

/**
 * The installed plugins, and whether they have arrived yet.
 *
 * `refresh()` invalidates the collection's resolution rather than re-fetching by hand:
 * `invalidateResolution` is a metadata action `@wordpress/data` adds to every registered store, and
 * dropping the cached resolution is what makes every subscribed component re-request together
 * instead of each holding its own copy.
 *
 * @returns {{plugins: Array<object>, isLoading: boolean, hasResolved: boolean, error: string, refresh: Function}} The plugins.
 */
export default function usePlugins() {
	const { records, hasResolved } = useEntityRecords('root', 'plugin', QUERY);

	// The resolution's own error, so a 403 from a site whose network disabled plugin management
	// reads as a message rather than as an empty table.
	const error = useSelect((select) => {
		const failure = select(coreStore).getResolutionError?.('getEntityRecords', [
			'root',
			'plugin',
			QUERY,
		]);

		return failure?.message ?? '';
	}, []);

	const { invalidateResolution } = useDispatch(coreStore);

	const refresh = useCallback(() => {
		void invalidateResolution('getEntityRecords', ['root', 'plugin', QUERY]);
	}, [invalidateResolution]);

	const plugins = useMemo(() => records ?? EMPTY_ARRAY, [records]);

	return {
		plugins,
		isLoading: !hasResolved,
		hasResolved,
		error,
		refresh,
	};
}
