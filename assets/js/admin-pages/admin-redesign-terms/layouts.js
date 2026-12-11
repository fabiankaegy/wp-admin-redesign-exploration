/**
 * The term screen's layout registry.
 *
 * Two built-in layouts, and the DEFAULT is the split one: a narrow list of terms on the left, the
 * selected term's form filling the pane on the right. That is the shape `edit-tags.php` has always
 * had — the list and the form on one screen — and it is the reason term management feels quick in a
 * way post management does not: a term is four fields, so editing one should not cost a navigation
 * or a modal. Clicking down the list edits term after term with the form never leaving the screen.
 *
 * The table is the other half of the same idea, for when the question is about the whole taxonomy
 * rather than one term — which of these has no posts, which slug is wrong, sort by count. It keeps
 * the slideover for editing, because a full-width table has nowhere to put a form.
 *
 * No grid: a term has no image to recognize it by, so a grid of terms would be a grid of text boxes.
 * The registry runs through the same JS filter every other screen's does, so a consumer whose terms
 * DO have something to look at — a colour swatch, a logo in term meta — can add one.
 *
 * This module is also where WordPress 7.1's entity view configuration lands. Core's
 * `wp_get_entity_view_config( 'taxonomy', … )` answers the same question this registry does, shaped
 * by the CORE `get_entity_view_config_taxonomy_{taxonomy}` filter — so a site can configure this
 * screen through a hook that has nothing to do with this plugin.
 *
 * Every field id in that configuration is validated against the fields the screen actually
 * registered, and here that is not a formality: core's generic default names `author` and `status`
 * and sorts by `title`, none of which is a field on a term screen.
 */

import { applyFilters } from '@wordpress/hooks';

import { CONFIG } from './config';
import getFields from './fields';

/**
 * The layout a term screen opens in, and the one the URL codec treats as "no `layout` param".
 */
export const DEFAULT_LAYOUT_TYPE = 'list';

/**
 * Columns the table shows by default.
 *
 * `name` is deliberately absent: DataViews renders `titleField` in its own primary cell, so listing
 * it here would render the name twice. `description` is absent for the same reason — it is the
 * `descriptionField`, which the table draws inside the primary column IN ADDITION to everything in
 * `fields`.
 *
 * @returns {string[]} Field ids.
 */
function tableFields() {
	const fields = ['slug', 'count'];

	if (CONFIG.hierarchical) {
		// Second-to-last rather than appended: "which parent" is a question about the term's
		// identity, and it reads better beside the slug than after the count.
		fields.splice(1, 0, 'parent');
	}

	return fields;
}

/**
 * The built-in layouts, before the filter.
 *
 * @returns {object} Registry entries.
 */
function builtInLayouts() {
	return {
		list: {
			/*
			 * The form pane. Declared as a flag on the layout rather than checked as
			 * `type === 'list'` in the page, so a plugin's own layout can opt into (or out of) it —
			 * the same contract the post list's `splitPreview` uses for its preview canvas.
			 */
			splitForm: true,
			view: {
				titleField: 'name',
				/*
				 * The slug, not the description: this column is 320px wide and its job is to
				 * identify a term, which "science-fiction" does and two lines of prose do not.
				 * DataViews renders `descriptionField` IN ADDITION to `fields`, so whichever field
				 * is named here has to stay out of the list below or it renders twice.
				 */
				descriptionField: 'slug',
				showMedia: false,
				layout: {
					density: 'balanced',
				},
			},
			fields: () => (CONFIG.hierarchical ? ['parent', 'count'] : ['count']),
		},
		table: {
			view: {
				titleField: 'name',
				/*
				 * The description is the `descriptionField` — the table renders it under the name
				 * in the primary column, which is where a sentence of prose belongs. It must stay
				 * out of `fields` above or it renders twice.
				 */
				descriptionField: 'description',
				showMedia: false,
				layout: {
					density: 'balanced',
					styles: {
						name: { minWidth: '260px' },
						slug: { minWidth: '160px' },
						count: { width: '90px', align: 'end' },
						id: { width: '80px', align: 'end' },
					},
				},
			},
			fields: tableFields,
		},
	};
}

/**
 * The layout registry, filtered.
 *
 * @returns {object} Registry entries keyed by layout type.
 */
export function getLayouts() {
	/**
	 * The term screen's layout registry.
	 *
	 * Add a layout, remove one, or change a layout's default view properties and columns. Keyed by
	 * DataViews layout type; each entry is `{ view, fields }`.
	 *
	 * @param {object} layouts Registry entries keyed by layout type.
	 * @param {object} context `{ taxonomy, config }`.
	 */
	const filtered = applyFilters('adminRedesign.termsLayouts', builtInLayouts(), {
		taxonomy: CONFIG.taxonomy,
		config: CONFIG,
	});

	// A filter that returned something unusable must not take the screen down with it.
	if (!filtered || typeof filtered !== 'object') {
		return builtInLayouts();
	}

	// Nullish entries are how a filter removes a layout — `{ ...layouts, table: undefined }` is the
	// shape people reach for, and it must mean "gone", not "an entry with no view".
	const layouts = Object.fromEntries(
		Object.entries(filtered).filter(([, entry]) => !!entry && typeof entry === 'object'),
	);

	return Object.keys(layouts).length ? layouts : builtInLayouts();
}

/**
 * Field ids the screen actually registered, including any a plugin added through the fields filter.
 * The gate every field id out of the core view configuration — and out of a persisted view
 * preference — has to pass.
 *
 * @returns {string[]} Field ids.
 */
export function getRegisteredFieldIds() {
	return getFields().map((field) => field.id);
}

/**
 * A layout sub-object from the core configuration, with anything field-id-keyed validated.
 *
 * @param {object}   raw   Raw `layout` object.
 * @param {string[]} known Registered field ids.
 * @returns {object} Sanitized layout sub-object.
 */
function sanitizeConfigLayout(raw, known) {
	const layout = {};

	if (['compact', 'balanced', 'comfortable'].includes(raw.density)) {
		layout.density = raw.density;
	}

	if (Array.isArray(raw.badgeFields)) {
		layout.badgeFields = raw.badgeFields.filter((id) => known.includes(id));
	}

	if (raw.styles && typeof raw.styles === 'object') {
		layout.styles = Object.fromEntries(
			Object.entries(raw.styles).filter(([id]) => known.includes(id)),
		);
	}

	return layout;
}

/**
 * The view-shaped keys we accept out of a core view configuration.
 *
 * An allow-list rather than a spread: the configuration carries keys that only mean something to the
 * Site Editor and filters expressed against core's own field ids, and passing an unrecognized key
 * straight into a DataViews view is how a screen renders blank with nothing in the console.
 *
 * @param {*}        raw   Raw configuration fragment.
 * @param {string[]} known Registered field ids.
 * @returns {object} Sanitized view properties.
 */
function sanitizeConfigView(raw, known) {
	if (!raw || typeof raw !== 'object') {
		return {};
	}

	const view = {};

	['titleField', 'descriptionField'].forEach((key) => {
		if (known.includes(raw[key])) {
			view[key] = raw[key];
		}
	});

	if (Array.isArray(raw.fields)) {
		const fields = raw.fields.filter((id) => known.includes(id));

		// An all-unknown field list means the configuration was written against a different set of
		// fields — which is exactly what core's own default is here — so falling through to the
		// layout's own defaults beats an empty table.
		if (fields.length) {
			view.fields = fields;
		}
	}

	if (raw.layout && typeof raw.layout === 'object') {
		view.layout = sanitizeConfigLayout(raw.layout, known);
	}

	return view;
}

/**
 * WordPress 7.1's view configuration for this taxonomy, sanitized.
 *
 * `defaultView` is the field-shaped half of `default_view`, ready to spread into a view. `resting`
 * is the other half — layout type, page size, sort — left UNVALIDATED here on purpose: what counts
 * as a sortable field, an offered page size or a known layout is the URL codec's question, and it
 * owns those allow-lists.
 *
 * `resting` is only published when the configuration named at least one field this screen actually
 * has, and that condition is load-bearing rather than defensive. Core ships NO taxonomy-specific
 * configuration: `wp_get_entity_view_config()` hands back the same generic default it built for post
 * types, which says `titleField: 'title'`, `fields: [ 'author', 'status' ]`, `sort.field: 'title'` —
 * and `type: 'table'`. Every one of those except the layout type fails validation against this
 * screen's fields and falls away on its own; the layout type is the one key that would silently
 * survive, and it would pin every term screen to the table while claiming a site had asked for it.
 *
 * An empty sanitized `default_view` therefore means "this configuration is about some other
 * entity", and the honest response is to ignore the rest of it too. The cost is a real
 * configuration that sets ONLY `type` and no fields, which is ignored — naming `titleField: 'name'`
 * alongside it is both the fix and the thing a taxonomy configuration would say anyway.
 *
 * `view_list` and `form` are both dropped. `view_list` is the Site Editor's saved-views concept,
 * and core's `form` is the POST editor's sidebar layout — a term form has four fields and none of
 * them is `featured_media`.
 *
 * @returns {{defaultView: object, resting: object, defaultLayouts: object}} Sanitized config.
 */
export function getViewConfig() {
	const raw = CONFIG.viewConfig;

	if (!raw) {
		return { defaultView: {}, resting: {}, defaultLayouts: {} };
	}

	const known = getRegisteredFieldIds();
	const layouts = raw.default_layouts;
	const defaultView = sanitizeConfigView(raw.default_view, known);
	const isAboutThisScreen = Object.keys(defaultView).length > 0;

	return {
		defaultView,
		resting: isAboutThisScreen
			? {
					type: raw.default_view?.type,
					perPage: raw.default_view?.perPage,
					sort: raw.default_view?.sort,
				}
			: {},
		defaultLayouts:
			layouts && typeof layouts === 'object'
				? Object.fromEntries(
						Object.entries(layouts).map(([type, entry]) => [
							type,
							sanitizeConfigView(entry, known),
						]),
					)
				: {},
	};
}

/**
 * Merge one set of view properties over another, one level deeper through `layout` and
 * `layout.styles` so a configuration that only sets a column alignment does not drop the layout's
 * density along with it.
 *
 * @param {object} base     Base view properties.
 * @param {object} override Properties to merge over them.
 * @returns {object} Merged view properties.
 */
function mergeViewProps(base, override) {
	const merged = { ...base, ...override };

	if (base.layout || override.layout) {
		merged.layout = { ...base.layout, ...override.layout };

		if (base.layout?.styles || override.layout?.styles) {
			merged.layout.styles = { ...base.layout?.styles, ...override.layout?.styles };
		}
	}

	return merged;
}

/**
 * The layout types the screen offers, in switcher order.
 *
 * @returns {string[]} Layout types.
 */
export function getLayoutTypes() {
	return Object.keys(getLayouts());
}

/**
 * Whether a value names a registered layout.
 *
 * @param {*} type Candidate layout type.
 * @returns {boolean} True when the layout exists.
 */
export function isLayoutType(type) {
	return typeof type === 'string' && Object.prototype.hasOwnProperty.call(getLayouts(), type);
}

/**
 * The view properties one layout wants, including its default visible fields.
 *
 * An unknown layout falls back to the default rather than returning an empty view: a stale bookmark
 * naming a layout a filter has since removed should land on the table, not on a DataViews instance
 * with no `titleField`.
 *
 * @param {string} type Layout type.
 * @returns {object} View properties for that layout.
 */
export function getLayoutView(type) {
	const layouts = getLayouts();
	const entry = layouts[type] ?? layouts[DEFAULT_LAYOUT_TYPE] ?? Object.values(layouts)[0];
	const fields = typeof entry?.fields === 'function' ? entry.fields() : entry?.fields;

	const base = {
		...entry?.view,
		fields: Array.isArray(fields) ? fields : [],
	};

	// Core's `default_layouts` for this entity, merged over ours: the registry is the shape of a
	// layout, the entity configuration is this site's opinion about it.
	return mergeViewProps(base, getViewConfig().defaultLayouts[type] ?? {});
}

/**
 * The `defaultLayouts` prop DataViews reads — the per-layout defaults it applies when the actor
 * switches between layouts.
 *
 * @returns {object} Layout type → view properties.
 */
export function getDefaultLayouts() {
	return Object.fromEntries(getLayoutTypes().map((type) => [type, getLayoutView(type)]));
}

/**
 * Whether a layout wants the form pane: the record list beside the selected term's form.
 *
 * @param {string} type Layout type.
 * @returns {boolean} True when the layout renders a form pane.
 */
export function hasSplitForm(type) {
	return getLayouts()[type]?.splitForm === true;
}
