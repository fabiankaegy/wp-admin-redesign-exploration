/**
 * The Themes screen's view <-> URL codec.
 *
 * The generic machinery is in `admin-shared/view-url.js`; this is the screen's own answer to the four
 * questions it asks — which layout is at rest, what it sorts by, what it can sort by, and which
 * fields map onto a URL param.
 */

import createViewCodec, { PER_PAGE_SIZES } from '../../admin-shared/view-url';
import registry, { DEFAULT_LAYOUT_TYPE } from './layouts';
import { STATUS_ELEMENTS } from './config';

export { PER_PAGE_SIZES };

/**
 * Fields the screen can sort by.
 *
 * Everything but the description, which is a paragraph of prose — sorting a theme list by its first
 * sentence is a control nobody wants.
 */
export const SORTABLE = [
	'name',
	'author',
	'version',
	'status',
	'is_block_theme',
	'requires_wp',
	'requires_php',
];

/**
 * A theme list is read alphabetically. The ACTIVE theme is pinned to the front of the default view
 * separately, in `content.jsx` — a sort cannot express "this one first, then alphabetically", and
 * expressing it as a sort field would put a meaningless column in the sort menu.
 */
const DEFAULT_SORT = { field: 'name', direction: 'asc' };

/**
 * The default page size.
 *
 * An install has a handful of themes, so the whole set fits on one page and paginating it would be
 * busywork.
 */
const DEFAULT_PER_PAGE = 24;

/**
 * The filter fields that map onto a URL param of the same name.
 *
 * @returns {Array<{field: string, allowed: string[]}>} Filterable fields.
 */
function getFilterable() {
	return [
		{ field: 'status', allowed: STATUS_ELEMENTS.map((element) => element.value) },
		{ field: 'is_block_theme', allowed: ['block', 'classic'] },
	];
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
