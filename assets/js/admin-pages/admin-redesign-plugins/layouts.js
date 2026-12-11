/**
 * The Plugins screen's layout registry.
 *
 * Table only, by default: the classic `plugins.php` table is the thing this screen exists to
 * replace, and a table is what answers "which of these needs an update" as well as "where is
 * Akismet" — a row's icon and name are recognizable at a glance without a grid's larger cards. A
 * third party can still add a grid, or anything else, through the
 * `adminRedesign.pluginsLayouts` filter below.
 *
 * No split view: there is nothing to preview. A plugin's own detail view is its `plugin_uri`, and
 * that is a link, not a pane.
 */

import createLayoutRegistry from '../../admin-shared/layout-registry';
import { CONFIG } from './config';

/**
 * The layout the screen opens in, and the one the URL codec treats as "no `layout` param".
 */
export const DEFAULT_LAYOUT_TYPE = 'table';

/**
 * The built-in layouts, before the filter.
 *
 * `requires_wp` and `requires_php` are deliberately in neither layout's default columns: they
 * matter when a plugin will not activate, and never otherwise. Both are still in the field list,
 * so the column-visibility menu offers them.
 *
 * @returns {object} Registry entries.
 */
function builtInLayouts() {
	return {
		table: {
			view: {
				titleField: 'name',
				mediaField: 'icon',
				/*
				 * `description` is deliberately absent from `fields` below: DataViews renders
				 * `descriptionField` IN ADDITION to everything in `view.fields`, drawing it inside
				 * the primary column, so a field that is both would render twice.
				 */
				descriptionField: 'description',
				// A 40px icon per row is recognizable and cheap, and it is the one thing the
				// classic table has that a plain text row does not.
				showMedia: true,
				layout: {
					density: 'balanced',
					styles: {
						name: { minWidth: '280px' },
						status: { width: '110px' },
						version: { width: '160px' },
					},
				},
			},
			// No `status` column: the switch at the start of each row shows it. The field stays
			// in the list, so it still filters, sorts and can be shown from the column menu.
			fields: () => ['version', 'author'],
		},
	};
}

const registry = createLayoutRegistry({
	filterName: 'adminRedesign.pluginsLayouts',
	defaultType: DEFAULT_LAYOUT_TYPE,
	builtIn: builtInLayouts,
	context: { screen: 'plugins', config: CONFIG },
});

export const { getLayouts, getLayoutTypes, isLayoutType, getLayoutView, getDefaultLayouts } =
	registry;

export default registry;
