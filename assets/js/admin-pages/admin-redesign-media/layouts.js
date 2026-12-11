/**
 * The Media screen's layout registry.
 *
 * Grid-forward, because most of a media library is pictures and a picture is recognised faster than
 * its file name is read. The grid is dense on purpose: small square tiles, a tight gap and no title
 * under each one, so a screen shows a lot of the library at once. A file that has no picture draws
 * its icon and file name inside the tile instead. The title is one click away in the view options.
 *
 * The table is for the questions a thumbnail cannot answer: how big, what dimensions, what format,
 * who uploaded it and what it is attached to.
 */

import createLayoutRegistry from '../../admin-shared/layout-registry';
import { CONFIG } from './config';

/**
 * The layout the screen opens in, and the one the URL codec treats as "no `layout` param".
 */
export const DEFAULT_LAYOUT_TYPE = 'grid';

/**
 * The built-in layouts, before the filter.
 *
 * @returns {object} Registry entries.
 */
function builtInLayouts() {
	return {
		grid: {
			view: {
				titleField: 'title',
				mediaField: 'media_thumbnail',
				showMedia: true,
				showTitle: false,
				layout: {
					// The smallest step the grid's size control offers.
					previewSize: 120,
					density: 'compact',
				},
			},
			fields: () => [],
		},
		table: {
			view: {
				titleField: 'title',
				mediaField: 'media_thumbnail',
				showMedia: true,
				showTitle: true,
				layout: {
					density: 'balanced',
					styles: {
						title: { minWidth: '240px' },
						format: { width: '90px' },
						filesize: { width: '110px' },
						media_dimensions: { width: '130px' },
					},
				},
			},
			fields: () => ['format', 'filesize', 'media_dimensions', 'attached_to', 'date'],
		},
	};
}

const registry = createLayoutRegistry({
	filterName: 'adminRedesign.mediaLayouts',
	defaultType: DEFAULT_LAYOUT_TYPE,
	builtIn: builtInLayouts,
	context: { screen: 'media', config: CONFIG },
});

export const { getLayouts, getLayoutTypes, isLayoutType, getLayoutView, getDefaultLayouts } =
	registry;

export default registry;
