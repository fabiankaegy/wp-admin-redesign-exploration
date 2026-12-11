/**
 * The layout registry — one place that knows what each layout looks like.
 *
 * A layout is three decisions: which view properties it sets (`titleField`, `mediaField`,
 * `descriptionField`, `showMedia`, its own `layout` sub-object), which fields it shows by
 * default, and what it is called in the URL. Those decisions used to live in scattered
 * branches — `DEFAULT_LAYOUTS` in content.jsx, a `LAYOUTS` allow-list plus
 * `showMedia: type === 'grid'` plus a pair of `getXFields()` helpers in view-url.js — which
 * meant adding a third layout touched five expressions in two files and it was easy to update
 * four of them.
 *
 * Now `getLayoutView()` is the single answer to "what does this layout want the view to look
 * like", and both the `defaultLayouts` prop DataViews reads and the URL codec's view builder
 * are derived from it.
 *
 * The registry runs through a JS filter, so a plugin can add a layout, drop one, or change
 * which columns a layout starts with.
 *
 * This module is also where WordPress 7.1's entity view configuration lands. Core's
 * `wp_get_entity_view_config( 'postType', … )` answers the same question this registry does, for
 * any entity, shaped by the CORE `get_entity_view_config_posttype_{postType}` filter — so a site
 * can configure these screens through a hook that has nothing to do with this plugin. Its
 * `default_layouts` merge over the registry entries and its `default_view` supplies the resting
 * view (see view-url.js).
 *
 * Every field id in that configuration is validated against the fields the screen actually
 * registered, because core names CORE field ids: its own `page` configuration sets
 * `mediaField: 'featured_media'`, which is not a field on this screen and would leave the list
 * with no media at all if it were trusted.
 */

import { applyFilters } from '@wordpress/hooks';

import { CONFIG, getTaxonomyEntries } from './config';
import getFields from './fields';
import { LIVE_PREVIEW_FIELD_ID } from './card-preview';

/**
 * The layout a list opens in, and the one the URL codec treats as "no `layout` param".
 */
export const DEFAULT_LAYOUT_TYPE = 'table';

/**
 * Columns the table shows by default.
 *
 * `title` is deliberately absent: DataViews renders `titleField` in its own primary cell, so
 * listing it here would render the title twice. `featuredImage` is absent for the same reason
 * wherever it is the `mediaField`.
 *
 * @returns {string[]} Field ids.
 */
function tableFields() {
	// Who wrote it, where it is filed, where it stands, when. Tags are one click away in the view
	// options; as a default column they are mostly dashes, and the table runs out of width.
	const fields = [
		'author',
		...getTaxonomyEntries()
			.filter((entry) => entry.fieldId === 'category')
			.map((entry) => entry.fieldId),
		'status',
		'date',
	];

	if (CONFIG.hierarchical) {
		fields.push('parent');
	}

	return fields.filter((id) => !isMediaSlot(id));
}

/**
 * Whether a field id is this screen's primary media slot, and therefore must not also appear as one
 * of a layout's default columns — DataViews renders `mediaField` in its own cell, so listing it
 * again renders the same image twice.
 *
 * @param {string} id Field id.
 * @returns {boolean} True when the field is the media slot.
 */
function isMediaSlot(id) {
	return id === CONFIG.primaryImageField;
}

/**
 * The built-in layouts, before the filter.
 *
 * Keyed by the DataViews layout type, which is also the `layout` URL param value. Insertion
 * order is the order the layout switcher offers them in.
 *
 * @returns {object} Registry entries.
 */
function builtInLayouts() {
	return {
		table: {
			/*
			 * The only layout that can draw a tree: DataViews renders a row's level as the
			 * classic `— —` indent in front of its title, and only the table has that primary
			 * cell. Declared as a flag rather than checked as `type === 'table'` in the page, so
			 * a plugin's own tabular layout can opt in.
			 */
			showsLevels: true,
			// `mediaField` is declared even though the table hides media by default, so the
			// view-config menu's "Show media" toggle has something to turn on.
			view: {
				titleField: 'title',
				mediaField: 'featured_media',
				showMedia: false,
				layout: {
					density: 'balanced',
					styles: {
						title: { minWidth: '260px' },
						author: { align: 'start' },
						status: { width: '110px' },
						date: { width: '130px' },
						id: { width: '80px', align: 'end' },
					},
				},
			},
			fields: tableFields,
		},
		grid: {
			/*
			 * Live per-card previews for items without a featured image (an item with one still
			 * shows it — see card-preview.jsx). `getLayoutView()` is what actually points
			 * `mediaField` at `card-preview.jsx`'s field when this is true. A consumer can turn it off through
			 * the `adminRedesign.layouts` filter (`{ ...layouts.grid, livePreviews:
			 * false }`) to fall back to `featuredImage`, or override `mediaField` directly
			 * through the core view configuration's `default_layouts.grid` — either one wins
			 * over this flag.
			 */
			livePreviews: true,
			view: {
				titleField: 'title',
				mediaField: 'featured_media',
				showMedia: true,
				layout: {
					// Badge fields must ALSO appear in `fields` — the grid partitions the
					// visible field list into badges and regular fields using this array.
					badgeFields: ['status'],
				},
			},
			fields: () => ['status', 'author', 'date'],
		},
		list: {
			/*
			 * A split view, like the Site Editor's Pages screen: the record list is a narrow
			 * left column and the selected item is previewed full-size on the right. Declared
			 * as a flag on the layout rather than checked as `type === 'list'` in the page, so a
			 * plugin's own layout can opt into (or out of) the preview pane.
			 */
			splitPreview: true,
			/*
			 * The description line is the author, not the date: the list layout renders
			 * `descriptionField` verbatim and does NOT exclude it from `fields`, so a field used
			 * as the description must stay out of the default column list or it renders twice.
			 * Between the two candidates the author reads as a description ("Jane Doe" under a
			 * headline) while the date belongs with status as a metadata column.
			 */
			view: {
				titleField: 'title',
				mediaField: 'featured_media',
				descriptionField: 'author',
				showMedia: true,
				layout: {
					density: 'balanced',
				},
			},
			fields: () => ['status', 'date'],
		},
	};
}

/**
 * The layout registry, filtered.
 *
 * An entry is `{ view, fields }`: `view` is the view properties the layout sets, and `fields`
 * is either an array of field ids or a function returning one (so a layout's default columns
 * can depend on the post type).
 *
 * @returns {object} Registry entries keyed by layout type.
 */
export function getLayouts() {
	/**
	 * The list's layout registry.
	 *
	 * Add a layout, remove one, or change a layout's default view properties and columns.
	 * Keyed by DataViews layout type; each entry is `{ view, fields }`.
	 *
	 * @param {object} layouts Registry entries keyed by layout type.
	 * @param {object} context `{ postType, config }`.
	 */
	const filtered = applyFilters('adminRedesign.layouts', builtInLayouts(), {
		postType: CONFIG.postType,
		config: CONFIG,
	});

	// A filter that returned something unusable must not take the screen down with it.
	if (!filtered || typeof filtered !== 'object') {
		return builtInLayouts();
	}

	// Nullish entries are how a filter removes a layout — `{ ...layouts, grid: undefined }` is
	// the shape people reach for, and it must mean "gone", not "an entry with no view".
	const layouts = Object.fromEntries(
		Object.entries(filtered).filter(([, entry]) => !!entry && typeof entry === 'object'),
	);

	return Object.keys(layouts).length ? layouts : builtInLayouts();
}

/**
 * Field ids the screen actually registered, including any a plugin added through the fields
 * filter. The gate every field id out of the core view configuration — and out of a persisted
 * view preference — has to pass.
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

	if (typeof raw.aspectRatio === 'string') {
		layout.aspectRatio = raw.aspectRatio;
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
 * An allow-list rather than a spread: the configuration carries filters expressed against core's
 * field ids, and passing an unrecognized key straight into a DataViews view is how a screen renders
 * blank with nothing in the console.
 *
 * `showLevels` IS accepted, now that this screen supplies a `getItemLevel` — core's own `page`
 * configuration sets it, and it is how a site says whether a hierarchical post type opens as a tree
 * or as a flat list. What the view opens with is only the starting point: `withLevels()` in
 * view-url.js re-derives it on every change, because a view can stop being able to draw levels
 * without anybody touching the switch.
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

	['titleField', 'mediaField', 'descriptionField'].forEach((key) => {
		if (known.includes(raw[key])) {
			view[key] = raw[key];
		}
	});

	if (Array.isArray(raw.fields)) {
		const fields = raw.fields.filter((id) => known.includes(id));

		// An all-unknown field list means the configuration was written against a different set
		// of fields; falling through to the layout's own defaults beats an empty table.
		if (fields.length) {
			view.fields = fields;
		}
	}

	if (typeof raw.showMedia === 'boolean') {
		view.showMedia = raw.showMedia;
	}

	if (typeof raw.showLevels === 'boolean') {
		view.showLevels = raw.showLevels;
	}

	if (raw.layout && typeof raw.layout === 'object') {
		view.layout = sanitizeConfigLayout(raw.layout, known);
	}

	return view;
}

/**
 * WordPress 7.1's view configuration for this post type, sanitized.
 *
 * `view_list` is deliberately absent: it is the Site Editor's saved-views concept, and this
 * screen has its own per-user saved filter sets. `form` is passed through untouched for the
 * quick-edit panel, which validates it against its own field set.
 *
 * `defaultView` is the field-shaped half of `default_view`, ready to spread into a view.
 * `resting` is the other half — layout type, page size, sort — left UNVALIDATED here on purpose:
 * what counts as a sortable field, an offered page size or a known layout is the URL codec's
 * question, and it owns those allow-lists.
 *
 * @returns {{defaultView: object, resting: object, defaultLayouts: object, form: object|null}} Sanitized config.
 */
export function getViewConfig() {
	const raw = CONFIG.viewConfig;

	if (!raw) {
		return { defaultView: {}, resting: {}, defaultLayouts: {}, form: null };
	}

	const known = getRegisteredFieldIds();
	const layouts = raw.default_layouts;

	const defaultView = sanitizeConfigView(raw.default_view, known);

	/*
	 * Core gives every post type the same two columns (`author`, `status`), which leaves the table
	 * without the date and the terms the classic list shows. The table's own columns come first,
	 * and any other column the configuration names is kept after them.
	 */
	// Whenever the list opens as the table, which includes a config that asked for `list` (above).
	if (Array.isArray(defaultView.fields) && raw.default_view?.type !== 'grid') {
		const columns = tableFields();
		defaultView.fields = [
			...columns,
			...defaultView.fields.filter((id) => !columns.includes(id)),
		];
	}

	return {
		defaultView,
		resting: {
			// Not `list`: in core's config that is the Site Editor's page list, and here it would
			// open the split view, which is a place to preview one item rather than a way to scan
			// the set. The table stays the resting layout.
			type: raw.default_view?.type === 'list' ? undefined : raw.default_view?.type,
			perPage: raw.default_view?.perPage,
			sort: raw.default_view?.sort,
		},
		defaultLayouts:
			layouts && typeof layouts === 'object'
				? Object.fromEntries(
						Object.entries(layouts).map(([type, entry]) => [
							type,
							sanitizeConfigView(entry, known),
						]),
					)
				: {},
		form: raw.form && typeof raw.form === 'object' ? raw.form : null,
	};
}

/**
 * Merge one set of view properties over another, one level deeper through `layout` and
 * `layout.styles` so a configuration that only sets a column alignment does not drop the
 * layout's density along with it.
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
 * The layout types the list offers, in switcher order.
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
 * Unknown layouts fall back to the default rather than returning an empty view: a stale
 * bookmark naming a layout a filter has since removed should land on the table, not on a
 * DataViews instance with no `titleField`.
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

	/*
	 * A meta image standing in for the featured one. This post type's real lead image lives in
	 * meta — see MetaProvider::get_primary_image_field() — so every layout's media slot points at
	 * it, which is what gives it the grid's large treatment instead of an empty featured-image box.
	 *
	 * Applied BEFORE `livePreviews` on purpose: the grid's live card preview is a render of the
	 * post's CONTENT, which is a better card than a thumbnail in the general case and a worse one
	 * when the site has told us where the real image is.
	 *
	 * Only the media FIELD is set, never `showMedia`. Whether a layout shows media at all is that
	 * layout's own decision — the table hides it, the grid and list show it — and promoting a meta
	 * image is about WHICH image, not about turning the table into a gallery.
	 */
	if (CONFIG.primaryImageField) {
		base.mediaField = CONFIG.primaryImageField;
	} else if (entry?.livePreviews) {
		// A layout opts into live per-card previews by naming the field the shell renders them
		// under as its media slot, rather than the plain featured-image thumbnail.
		base.mediaField = LIVE_PREVIEW_FIELD_ID;
	}

	// Core's `default_layouts` for this entity, merged over ours: the registry is the shape of a
	// layout, the entity configuration is this site's opinion about it. Applied LAST, so an
	// explicit `mediaField` there (core names its own `page` config `featured_media`, which this
	// screen doesn't have, but a site's own patch can still ask for `featuredImage` — or for one of
	// the meta image fields, which are registered ids like any other) wins over both defaults
	// above.
	return mergeViewProps(base, getViewConfig().defaultLayouts[type] ?? {});
}

/**
 * The `defaultLayouts` prop DataViews reads — the per-layout defaults it applies when the
 * actor switches between layouts.
 *
 * @returns {object} Layout type → view properties.
 */
export function getDefaultLayouts() {
	return Object.fromEntries(getLayoutTypes().map((type) => [type, getLayoutView(type)]));
}

/**
 * Whether a layout wants the split view: the record list beside a preview of the selected item.
 *
 * @param {string} type Layout type.
 * @returns {boolean} True when the layout renders a preview pane.
 */
export function hasSplitPreview(type) {
	return getLayouts()[type]?.splitPreview === true;
}

/**
 * Whether a layout can draw hierarchy levels.
 *
 * @param {string} type Layout type.
 * @returns {boolean} True when the layout indents child rows.
 */
export function hasLevels(type) {
	return getLayouts()[type]?.showsLevels === true;
}
