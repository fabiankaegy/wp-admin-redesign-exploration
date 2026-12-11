/**
 * The Themes screen's layout registry.
 *
 * Grid-forward, because a theme IS its screenshot: the classic `themes.php` is a grid for exactly
 * that reason, and a table of theme names would be a regression. The table is secondary, for the
 * times the question is "which of these needs an update" or "which are block themes".
 *
 * No split view: the theme's own preview is the Customizer or the Site Editor, and both are whole
 * screens rather than a pane.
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
 * `requires_wp` and `requires_php` are deliberately in neither layout's default columns: they matter
 * when a theme will not activate, and never otherwise. Both are still in the field list, so the
 * column-visibility menu offers them.
 *
 * @returns {object} Registry entries.
 */
function builtInLayouts() {
	return {
		grid: {
			view: {
				titleField: 'name',
				mediaField: 'screenshot',
				descriptionField: 'description',
				showMedia: true,
				layout: {
					// The card media box is set to the official 1200x900 (4:3) screenshot ratio in
					// entity-screen.css, so a card reads as a page rather than as a cropped strip.
					// Badge fields must ALSO appear in `fields` — the grid partitions the visible
					// field list into badges and regular fields using this array.
					badgeFields: ['status', 'is_block_theme'],
				},
			},
			/*
			 * The description is the `descriptionField`, which the grid renders in addition to
			 * `fields` rather than instead of one of them — so it must stay out of this list or it
			 * renders twice. See the table entry below for the other half of that rule.
			 */
			fields: () => ['status', 'is_block_theme', 'version', 'author'],
		},
		table: {
			view: {
				titleField: 'name',
				mediaField: 'screenshot',
				/*
				 * `descriptionField` is declared HERE TOO, and `description` is deliberately absent
				 * from `fields` below, for the same reason it is absent from the grid's.
				 *
				 * Two halves of one rule. DataViews renders `descriptionField` IN ADDITION to
				 * everything in `view.fields` — the table draws it inside the primary column and
				 * then draws every id in `fields` as its own column — so a field that is both
				 * renders twice. And a view key a layout does not declare SURVIVES the switch to
				 * that layout: DataViews merges `defaultLayouts[ type ]` over the current view, so
				 * leaving `descriptionField` out here would not clear it, it would inherit the
				 * grid's.
				 *
				 * Declaring it in every layout is the fix that cannot rot: whichever layout the
				 * actor arrives from, the merged view says the same thing.
				 */
				descriptionField: 'description',
				showMedia: true,
				layout: {
					density: 'balanced',
					styles: {
						name: { minWidth: '260px' },
						status: { width: '100px' },
						is_block_theme: { width: '120px' },
						version: { width: '160px' },
					},
				},
			},
			fields: () => ['status', 'is_block_theme', 'version', 'author'],
		},
	};
}

const registry = createLayoutRegistry({
	filterName: 'adminRedesign.themesLayouts',
	defaultType: DEFAULT_LAYOUT_TYPE,
	builtIn: builtInLayouts,
	context: { screen: 'themes', config: CONFIG },
});

export const { getLayouts, getLayoutTypes, isLayoutType, getLayoutView, getDefaultLayouts } =
	registry;

export default registry;
