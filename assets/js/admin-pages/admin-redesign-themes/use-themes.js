/**
 * The installed themes, read through core's own entity store.
 *
 * `/wp/v2/themes` is not paginated — core-data declares the `theme` entity
 * `supportsPagination: false` and the controller returns every installed theme in one response — so
 * the whole set arrives at once and DataViews filters, sorts and paginates it in the browser.
 *
 * Reads only. The endpoint registers no writable routes at all, so activate, update and delete go
 * through this plugin's own controller and then invalidate the resolution below.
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
 * Empty on purpose — core-data's `theme` entity already forces `context=edit` on the wire through its
 * `baseURLParams`, and `status` is deliberately unset so INACTIVE themes are in the response too.
 * Core defaults that filter to the active theme only when the actor cannot `switch_themes`, which is
 * a case this screen is not registered for.
 *
 * @type {object}
 */
const QUERY = {};

/**
 * The installed themes, and whether they have arrived yet.
 *
 * `refresh()` invalidates the collection's resolution rather than re-fetching by hand:
 * `invalidateResolution` is a metadata action `@wordpress/data` adds to every registered store, and
 * dropping the cached resolution is what makes every subscribed component re-request together
 * instead of each holding its own copy. It matters more here than on the Plugins screen — activating
 * a theme changes the `status` of TWO rows, and only a re-read of the collection knows that.
 *
 * @returns {{themes: Array<object>, isLoading: boolean, hasResolved: boolean, error: string, refresh: Function}} The themes.
 */
export default function useThemes() {
	const { records, hasResolved } = useEntityRecords('root', 'theme', QUERY);

	const error = useSelect((select) => {
		const failure = select(coreStore).getResolutionError?.('getEntityRecords', [
			'root',
			'theme',
			QUERY,
		]);

		return failure?.message ?? '';
	}, []);

	const { invalidateResolution } = useDispatch(coreStore);

	const refresh = useCallback(() => {
		void invalidateResolution('getEntityRecords', ['root', 'theme', QUERY]);
	}, [invalidateResolution]);

	const themes = useMemo(() => records ?? EMPTY_ARRAY, [records]);

	return {
		themes,
		isLoading: !hasResolved,
		hasResolved,
		error,
		refresh,
	};
}
