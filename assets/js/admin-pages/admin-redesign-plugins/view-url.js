/**
 * The Plugins screen's view <-> URL codec.
 *
 * The generic machinery is in `admin-shared/view-url.js`; this is the screen's own answer to the
 * four questions it asks — which layout is at rest, what it sorts by, what it can sort by, and
 * which fields map onto a URL param.
 */

import createViewCodec, { PER_PAGE_SIZES } from '../../admin-shared/view-url';
import registry, { DEFAULT_LAYOUT_TYPE } from './layouts';
import { STATUS_ELEMENTS } from './config';

export { PER_PAGE_SIZES };

/**
 * Fields the screen can sort by.
 *
 * Everything, because sorting is client-side: the plugins collection is unpaginated and arrives
 * whole, so there is no query layer to be honest with. The one exception is `description`, which is
 * a paragraph of prose — sorting a plugin list alphabetically by its first sentence is a control
 * nobody wants.
 */
export const SORTABLE = ['name', 'author', 'version', 'status', 'requires_wp', 'requires_php'];

/**
 * A plugin list is read alphabetically, which is also how the classic table orders it.
 */
const DEFAULT_SORT = { field: 'name', direction: 'asc' };

/**
 * The default page size.
 *
 * 48 rather than the post list's 20: an install has tens of plugins, not thousands, so the whole
 * set usually fits on one page and paginating it would be busywork.
 */
const DEFAULT_PER_PAGE = 48;

/**
 * The filter fields that map onto a URL param of the same name.
 *
 * @returns {Array<{field: string, allowed: string[]}>} Filterable fields.
 */
function getFilterable() {
	return [{ field: 'status', allowed: STATUS_ELEMENTS.map((element) => element.value) }];
}

const codec = createViewCodec({
	registry,
	defaultType: DEFAULT_LAYOUT_TYPE,
	sortable: SORTABLE,
	defaultSort: DEFAULT_SORT,
	defaultPerPage: DEFAULT_PER_PAGE,
	getFilterable,
});

export const { viewFromSearch, searchFromView } = codec;
