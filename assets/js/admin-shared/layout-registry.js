/**
 * A layout registry, for a screen whose data is already in the browser.
 *
 * The same idea as the post list's `layouts.js` — a layout is "which view properties it sets and
 * which fields it shows by default", declared in one place so the `defaultLayouts` prop and the
 * URL codec are both derived from it rather than kept in step by hand — factored out for the
 * screens that need the machinery without the post list's WordPress 7.1 entity view configuration
 * and live-preview machinery.
 *
 * The registry runs through a JS filter, so a plugin can add a layout, drop one, or change which
 * columns a layout starts with, on any screen built with this.
 */

import { applyFilters } from '@wordpress/hooks';

/**
 * Build a registry from a screen's built-in layouts.
 *
 * @param {object}   options            Options.
 * @param {string}   options.filterName Hook name the registry runs through, e.g.
 * `adminRedesign.pluginsLayouts`.
 * @param {string}   options.defaultType Layout the screen opens in, and the one the URL codec
 * treats as "no `layout` param".
 * @param {Function} options.builtIn    Called with no arguments; returns the entries, keyed by
 * DataViews layout type. A function rather than an object so the entries are built after any
 * `addFilter` has run and can read a config global that PHP printed.
 * @param {object}   [options.context]  Second argument handed to the filter, for a consumer that
 * needs to know which screen it is looking at.
 * @returns {{getLayouts: Function, getLayoutTypes: Function, isLayoutType: Function, getLayoutView: Function, getDefaultLayouts: Function}} The registry.
 */
export default function createLayoutRegistry({ filterName, defaultType, builtIn, context = {} }) {
	/**
	 * The registry, filtered.
	 *
	 * An entry is `{ view, fields }`: `view` is the view properties the layout sets, and `fields`
	 * is either an array of field ids or a function returning one.
	 *
	 * @returns {object} Registry entries keyed by layout type.
	 */
	function getLayouts() {
		const filtered = applyFilters(filterName, builtIn(), context);

		// A filter that returned something unusable must not take the screen down with it.
		if (!filtered || typeof filtered !== 'object') {
			return builtIn();
		}

		// Nullish entries are how a filter removes a layout — `{ ...layouts, grid: undefined }` is
		// the shape people reach for, and it must mean "gone", not "an entry with no view".
		const layouts = Object.fromEntries(
			Object.entries(filtered).filter(([, entry]) => !!entry && typeof entry === 'object'),
		);

		return Object.keys(layouts).length ? layouts : builtIn();
	}

	/**
	 * The layout types the screen offers, in switcher order.
	 *
	 * @returns {string[]} Layout types.
	 */
	function getLayoutTypes() {
		return Object.keys(getLayouts());
	}

	/**
	 * Whether a value names a registered layout.
	 *
	 * @param {*} type Candidate layout type.
	 * @returns {boolean} True when the layout exists.
	 */
	function isLayoutType(type) {
		return typeof type === 'string' && Object.prototype.hasOwnProperty.call(getLayouts(), type);
	}

	/**
	 * The view properties one layout wants, including its default visible fields.
	 *
	 * An unknown layout falls back to the default rather than returning an empty view: a stale
	 * bookmark naming a layout a filter has since removed should land on the default one, not on a
	 * DataViews instance with no `titleField`.
	 *
	 * @param {string} type Layout type.
	 * @returns {object} View properties for that layout.
	 */
	function getLayoutView(type) {
		const layouts = getLayouts();
		const entry = layouts[type] ?? layouts[defaultType] ?? Object.values(layouts)[0];
		const fields = typeof entry?.fields === 'function' ? entry.fields() : entry?.fields;

		return {
			...entry?.view,
			fields: Array.isArray(fields) ? fields : [],
		};
	}

	/**
	 * The `defaultLayouts` prop DataViews reads — the per-layout defaults it applies when the
	 * actor switches between layouts.
	 *
	 * @returns {object} Layout type → view properties.
	 */
	function getDefaultLayouts() {
		return Object.fromEntries(getLayoutTypes().map((type) => [type, getLayoutView(type)]));
	}

	return { getLayouts, getLayoutTypes, isLayoutType, getLayoutView, getDefaultLayouts };
}
