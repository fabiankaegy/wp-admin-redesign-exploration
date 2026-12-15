/**
 * DataViews field definitions for a post list.
 *
 * Field ids are the row keys the server sends, so a provider that adds `readingTime` to a
 * row can add a `readingTime` field through the JS filter and the two halves meet without a
 * mapping table.
 *
 * A field that the server cannot sort or filter declares `enableSorting: false` /
 * `filterBy: false`. Offering an interaction the query layer drops is worse than not
 * offering it: the table reorders, nothing changes, and the editor concludes the list is
 * broken.
 */

import { __, _x, sprintf } from '@wordpress/i18n';
import { TextControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { dateI18n, getSettings } from '@wordpress/date';
import { decodeEntities } from '@wordpress/html-entities';

import {
	AUTHOR_ELEMENTS,
	CONFIG,
	DATE_ELEMENTS,
	STATUS_ELEMENTS,
	getLegacyColumnEntries,
	getMetaEntries,
	getStickyElements,
	getTaxonomyEntries,
	getVisibilityElements,
} from './config';
import {
	buildMetaEdit,
	buildMetaRender,
	metaMedia,
	metaValue,
	stopRowInteraction,
} from '../../admin-shared/meta-fields';
import CardPreview, { LIVE_PREVIEW_FIELD_ID } from './card-preview';
import { SORTABLE } from './view-url';

/**
 * The title as stored, which is what an edit control and a comparison need.
 *
 * @param {object} item Row.
 * @returns {string} Raw title.
 */
export const rawTitle = (item) => item?.title?.raw ?? '';

/**
 * The title as displayed, entities already resolved by the server.
 *
 * @param {object} item Row.
 * @returns {string} Rendered title.
 */
/*
 * `title.rendered` is HTML: texturized (`&#038;`, curly quotes) and possibly marked up. React
 * prints a string as text, so it is stripped of tags and decoded once, here, for every caller.
 */
export const renderedTitle = (item) => {
	const rendered = item?.title?.rendered;

	if (typeof rendered === 'string') {
		return decodeEntities(rendered.replace(/<[^>]*>/g, ''));
	}

	return item?.title?.raw ?? '';
};

/**
 * Inline title editor.
 *
 * Local state while typing, one write on blur or Enter — not one per keystroke. DataViews
 * calls `onChange` with a partial item, so the field's `setValue` shape is what decides
 * what the row looks like optimistically; the write itself goes through `onCommit`, which
 * owns the request and the rollback.
 *
 * @param {object}   props            Control props supplied by DataViews.
 * @param {object}   props.data       The row.
 * @param {object}   props.field      Normalized field definition.
 * @param {Function} props.onChange   Optimistic edit callback.
 * @param {boolean}  [props.hideLabelFromVision] Whether the label is visually hidden.
 * @returns {object} The editor element.
 */
function TitleEdit({ data, field, onChange, hideLabelFromVision }) {
	const stored = rawTitle(data);
	const [value, setValue] = useState(stored);

	const commit = () => {
		if (value === stored) {
			return;
		}

		onChange({ [field.id]: { ...data?.title, raw: value, rendered: value } });
		field.onCommit?.(data, value, stored);
	};

	return (
		<div onClick={stopRowInteraction} onKeyDown={stopRowInteraction} role="presentation">
			<TextControl
				__nextHasNoMarginBottom
				__next40pxDefaultSize
				label={field.label}
				hideLabelFromVision={hideLabelFromVision}
				value={value}
				onChange={setValue}
				onBlur={commit}
				onKeyDown={(event) => {
					if (event.key === 'Enter') {
						event.preventDefault();
						commit();
					}
				}}
			/>
		</div>
	);
}

/**
 * Human label for a value, falling back to the raw value.
 *
 * @param {Array}  elements Field elements.
 * @param {string} value    Stored value.
 * @returns {string} Label.
 */
function elementLabel(elements, value) {
	return elements.find((element) => element.value === value)?.label || value || '—';
}

/**
 * Build the field list.
 *
 * @param {object}   [options]            Options.
 * @param {Function} [options.onCommitTitle] Called as `(item, nextValue, previousValue)`
 * when an inline title edit should be written.
 * @param {Function} [options.onCommitMeta] Called as `(item, fieldId, nextValue, previousValue)`
 * when an inline meta edit should be written.
 * @param {Function} [options.onFilterByParent] Narrow the list to one parent's family.
 * @returns {Array} DataViews field definitions.
 */
/**
 * A field whose cell reads "—" when the row has no value, like the list's own cells, rather than
 * rendering nothing. Core's author cell is empty for a post with no author.
 *
 * @param {object} field Field definition.
 * @returns {object} The field.
 */
function withEmptyDash(field) {
	const Render = field.render;

	return {
		...field,
		render: (props) =>
			props.item?.[field.id] && Render ? (
				<Render {...props} />
			) : (
				<span className="admin-redesign__empty">—</span>
			),
	};
}

/**
 * Core's featured image cell, with a placeholder when the image cannot load. Core renders a bare
 * `<img>`, so a file deleted from disk showed the browser's broken-image glyph as the row's
 * thumbnail. An image's `error` event does not bubble in the DOM, but React re-dispatches it
 * through the component tree, so a capture handler on the wrapper sees it.
 *
 * @param {object} field Core's `featured_media` field.
 * @returns {object} The field.
 */
function withImageFallback(field) {
	const Render = field.render;

	function FeaturedMediaWithFallback(props) {
		const [failedId, setFailedId] = useState(null);
		const mediaId = props.item?.featured_media;

		if (!Render || (mediaId && failedId === mediaId)) {
			return (
				<span className="admin-redesign__card-preview-placeholder" aria-hidden="true" />
			);
		}

		return (
			<span className="admin-redesign__media-fallback" onErrorCapture={() => setFailedId(mediaId)}>
				<Render {...props} />
			</span>
		);
	}

	return { ...field, render: FeaturedMediaWithFallback };
}

/**
 * Core's registered fields for this post type, once loaded (see `admin-shared/entity-config.js`).
 * Module state because `getFields()` also runs outside React, where the URL codec and the view
 * configuration read the set of known field ids.
 *
 * @type {object[]}
 */
let registeredCoreFields = [];

/**
 * Set the post type's registered fields. The list renders only after this has run.
 *
 * @param {object[]} fields Resolved field definitions.
 */
export function setCoreFields(fields) {
	registeredCoreFields = Array.isArray(fields) ? fields : [];
}

export default function getFields({
	coreFields = registeredCoreFields,
	onCommitTitle,
	onCommitMeta,
	onFilterByParent,
} = {}) {
	const fields = [
		{
			// The grid layout's media slot when it opts into live previews (see `layouts.js`'s
			// `livePreviews` flag) — a separate field from `featuredImage` above so the table's
			// column, the split view's row thumbnail, and this stay independently addressable.
			id: LIVE_PREVIEW_FIELD_ID,
			type: 'media',
			label: __('Preview', 'admin-redesign-exploration'),
			enableSorting: false,
			// Not a column in its own right — it exists to be pointed at as a layout's
			// `mediaField`, not to be toggled on and off in the column-visibility menu.
			enableHiding: false,
			filterBy: false,
			getValue: ({ item }) => item?.featuredImage ?? '',
			render: CardPreview,
		},
		{
			id: 'title',
			type: 'text',
			label: __('Title', 'admin-redesign-exploration'),
			// The title is the row's identity: never hideable, and the only field core's
			// `search` genuinely matches (title and content), so claiming more would be a lie.
			enableHiding: false,
			enableGlobalSearch: true,
			enableSorting: true,
			filterBy: false,
			Edit: TitleEdit,
			onCommit: onCommitTitle,
			getValue: ({ item }) => rawTitle(item),
			setValue: ({ value }) => ({ title: { raw: value, rendered: value } }),
			render: function TitleField({ item }) {
				const title = renderedTitle(item);
				const empty = _x('(no title)', 'post with an empty title', 'admin-redesign-exploration');
				const body = title || <em className="admin-redesign__empty">{empty}</em>;

				/*
				 * A real anchor, not a button: clicking the title opens the full block editor, the
				 * same destination the row's Edit action and the split view's preview overlay use
				 * (see preview-pane.jsx) — a real `href` gets middle-click, modifier-click and the
				 * browser's own focus handling for free. Quick edit is still one click away in the
				 * row's actions dropdown. Only offered where the actor can actually edit that row —
				 * `editUrl` is that signal.
				 */
				if (item?.editUrl) {
					return (
						<a
							className="admin-redesign__title admin-redesign__title-link"
							dir="auto"
							title={title || undefined}
							href={item.editUrl}
							onClick={stopRowInteraction}
							onKeyDown={stopRowInteraction}
						>
							{body}
						</a>
					);
				}

				if (!title) {
					return body;
				}

				return (
					<span className="admin-redesign__title" dir="auto" title={title}>
						{title}
					</span>
				);
			},
			// The list layout's title: text, not a link (see admin-shared/plain-titles.js).
			renderPlain: function PlainTitleField({ item }) {
				const title = renderedTitle(item);

				return title ? (
					<span className="admin-redesign__title" dir="auto" title={title}>
						{title}
					</span>
				) : (
					<em className="admin-redesign__empty">
						{_x('(no title)', 'post with an empty title', 'admin-redesign-exploration')}
					</em>
				);
			},
		},
		{
			id: 'modified',
			type: 'datetime',
			label: __('Last modified', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.modified ?? '',
			render: function ModifiedField({ item }) {
				if (!item?.modified) {
					return <span className="admin-redesign__empty">—</span>;
				}

				return (
					<time dateTime={item.modified}>
						{dateI18n(getSettings().formats.date, item.modified)}
					</time>
				);
			},
		},
		{
			id: 'visibility',
			type: 'text',
			label: __('Visibility', 'admin-redesign-exploration'),
			elements: getVisibilityElements(),
			// Status cannot say this on its own: a password-protected post reads as `publish`,
			// and "what did we leave locked" is the question this column exists to answer.
			filterBy: { operators: ['isAny'], isPrimary: false },
			// Neither a `WP_Query` orderby nor a meaningful ordering — three buckets with no order
			// between them.
			enableSorting: false,
			getValue: ({ item }) => item?.visibility ?? 'public',
			render: function VisibilityField({ item }) {
				const value = item?.visibility ?? 'public';

				return (
					<span className={`admin-redesign__visibility is-${value}`}>
						{elementLabel(getVisibilityElements(), value)}
					</span>
				);
			},
		},
	];

	/*
	 * The month filter, which is the classic list's "All dates" dropdown. Filter-only, like
	 * `parentFamily` below: the `date` column already prints the date, and a second visible column
	 * saying "August 2026" would be the same information one resolution coarser.
	 *
	 * Absent when the site short-circuited core's own months query — a common thing to do on a
	 * table with a hundred million rows in it — because a dropdown with nothing in it is worse
	 * than no dropdown.
	 */
	if (DATE_ELEMENTS.length) {
		fields.push({
			id: 'dateMonth',
			type: 'text',
			label: __('Date', 'admin-redesign-exploration'),
			elements: DATE_ELEMENTS,
			enableSorting: false,
			enableHiding: false,
			filterBy: { operators: ['isAny'], isPrimary: false },
			// The row's own month, so the field can answer for a row at all. Nothing reads it —
			// every filter on this screen is applied by the server, and this field renders
			// nothing — but a DataViews field with no value is a field that cannot describe its
			// own chip.
			getValue: ({ item }) =>
				String(item?.date ?? '')
					.slice(0, 7)
					.replace('-', ''),
			render: () => null,
		});
	}

	// Stickiness is a `post` feature in wp-admin, so a `not_sticky` column on every row of a
	// custom post type is a column that says nothing — see Providers\PostAttributesProvider.


	getTaxonomyEntries().forEach((entry) => {
		fields.push({
			id: entry.fieldId,
			type: 'text',
			label: entry.label,
			elements: entry.elements,
			// A taxonomy above the server's element cap ships no elements, so it is a column
			// and not a filter — a filter with nothing to pick from is a dead control.
			filterBy:
				entry.elements.length > 0 ? { operators: ['isAny'], isPrimary: false } : false,
			enableSorting: false,
			getValue: ({ item }) => item?.admin_redesign?.[entry.fieldId] ?? '',
			render: function TaxonomyField({ item }) {
				const value = item?.admin_redesign?.[entry.fieldId];

				if (!value) {
					return <span className="admin-redesign__empty">—</span>;
				}

				return <span className="admin-redesign__terms">{value}</span>;
			},
		});
	});

	/*
	 * Registered post meta. This is what makes a custom post type's list its own: a `recipe` list
	 * showing title, status, author and date is a list of rows you cannot tell apart, and the same
	 * list showing prep time, course and difficulty is the screen somebody wanted.
	 *
	 * Never in a layout's default visible fields (see `layouts.js`) — a post type with thirty
	 * registered keys must not open as a thirty-column table, and registration order is not
	 * significance order, so there is no honest way to pick three. Naming the ones that matter is
	 * the site's call, through WordPress 7.1's entity view configuration.
	 */
	getMetaEntries().forEach((entry) => {
		const isAttachment = entry.subtype === 'attachment';

		fields.push({
			id: entry.fieldId,
			/*
			 * `media` for an attachment, which is what makes it eligible to BE a layout's
			 * `mediaField` — the grid's large treatment is the media slot, and DataViews only puts a
			 * media-typed field in it. `text` wherever a value set exists, so the filter's elements
			 * and the cell's value compare as the same type. Otherwise the real schema type, which
			 * is what gives an integer column a numeric sort rather than an alphabetical one.
			 */
			type: isAttachment
				? 'media'
				: entry.elements.length > 0
					? 'text'
					: (entry.type ?? 'text'),
			label: entry.label,
			description: entry.description || undefined,
			elements: entry.elements.length > 0 ? entry.elements : undefined,
			/*
			 * The primary image is exempt from the column-visibility menu for the same reason the
			 * live-preview field is: it exists to be pointed AT as a layout's media slot, not to be
			 * toggled on and off as a column of its own.
			 */
			enableHiding: entry.fieldId !== CONFIG.primaryImageField,
			// Both halves are the server's answer, not a guess: `MetaProvider` publishes
			// `sortable` false for a boolean (two buckets in an arbitrary order is not an
			// ordering), false for an attachment (upload order dressed up as an ordering), and
			// `filterable` false for a key with no declared value set (a filter with nothing to
			// pick from is a dead control).
			enableSorting: entry.sortable,
			filterBy: entry.filterable ? { operators: ['isAny'], isPrimary: false } : false,
			/*
			 * A media field's value is its URL — that is what the layouts' media slots consume.
			 * Everything else hands over the scalar the row carries, which is also what the inline
			 * editor and the field endpoint address.
			 */
			getValue: ({ item }) =>
				isAttachment
					? (metaMedia(item, entry.fieldId)?.url ?? '')
					: metaValue(item, entry.fieldId),
			/*
			 * No inline editor for an attachment, even though the field IS editable: the control is
			 * a media modal, and launching one from a table cell puts a full-screen library over a
			 * 120px column. Picking an image happens in the quick-edit panel, which has room for a
			 * thumbnail and two buttons — see `media-control.jsx`.
			 */
			...(entry.editable && !isAttachment
				? { Edit: buildMetaEdit(entry, onCommitMeta) }
				: {}),
			render: buildMetaRender(entry),
		});
	});

	/*
	 * Legacy admin columns: classic `manage_*_columns` third-party columns the server's
	 * `LegacyColumnsProvider` discovered and diffed against the columns this screen already
	 * models. Never in a layout's default visible fields (see `layouts.js`'s `fields()`
	 * functions) — a column a classic table happened to register is not necessarily one an
	 * editor wants taking up space here, so it's an opt-in through View options instead.
	 */
	getLegacyColumnEntries().forEach((entry) => {
		fields.push({
			id: `legacy_${entry.id}`,
			type: 'text',
			label: entry.label,
			// Display-only: the value is captured HTML from a classic column callback that was
			// never written to answer "does this row match" or "how should these sort" — see
			// `LegacyColumnsProvider` for why that stays a server-side, filter-shaped decision.
			enableSorting: false,
			enableHiding: true,
			filterBy: false,
			getValue: ({ item }) => item?.legacy?.[entry.id] ?? '',
			render: function LegacyColumnField({ item }) {
				const html = item?.legacy?.[entry.id];

				if (!html) {
					return <span className="admin-redesign__empty">—</span>;
				}

				// Safe here, and only here: the server ran this through `wp_kses_post()`
				// before it ever reached the row payload — see
				// `LegacyColumnsProvider::capture_column_output()`.
				// Legacy column output, run through wp_kses_post() on the server.
				return <span dangerouslySetInnerHTML={{ __html: html }} />;
			},
		});
	});

	if (CONFIG.hierarchical) {
		fields.push({
			id: 'parent',
			type: 'text',
			label: __('Parent', 'admin-redesign-exploration'),
			enableSorting: false,
			// Filtering happens through `parentFamily` below, which takes an ID; this column
			// shows a name and cannot be filtered by one.
			filterBy: false,
			getValue: ({ item }) => item?.parentTitle ?? '',
			render: function ParentField({ item }) {
				const parentId = Number(item?.parentId ?? 0);

				if (!parentId) {
					return <span className="admin-redesign__empty">—</span>;
				}

				const label = item?.parentTitle || `#${parentId}`;

				if (!onFilterByParent) {
					return <span>{label}</span>;
				}

				return (
					<button
						type="button"
						className="admin-redesign__parent-link"
						onClick={(event) => {
							stopRowInteraction(event);
							onFilterByParent(parentId);
						}}
						onKeyDown={stopRowInteraction}
						aria-label={sprintf(
							/* translators: %s: parent item title. */
							__('Show “%s” and its children', 'admin-redesign-exploration'),
							label,
						)}
					>
						{label}
					</button>
				);
			},
		});

		fields.push({
			id: 'menu_order',
			type: 'integer',
			label: __('Order', 'admin-redesign-exploration'),
			/*
			 * The reason this field exists: it is the hierarchy's own ordering, and sorting by it
			 * is what puts the list back into the tree (see `isHierarchyView()` in view-url.js).
			 * DataViews only offers a sort for a field that is registered, so the tree needs a
			 * column to hang off even though most sites never show it.
			 */
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.menuOrder ?? 0,
		});

		fields.push({
			id: 'parentFamily',
			type: 'integer',
			label: __('Parent ID', 'admin-redesign-exploration'),
			enableSorting: false,
			// Filter-only: it exists so the chip and the URL param have a field to belong to,
			// and it renders nothing because the `parent` column already shows the name.
			enableHiding: false,
			filterBy: { operators: ['is'] },
			getValue: ({ item }) => item?.parentId ?? 0,
			render: () => null,
		});
	}

	fields.push({
		id: 'id',
		type: 'integer',
		label: __('ID', 'admin-redesign-exploration'),
		enableSorting: true,
		filterBy: false,
		getValue: ({ item }) => item?.id ?? 0,
	});

	/*
	 * Overrides of core's own fields: what this list does on top of core's definition. Applied only
	 * where core registers the field for this post type, so a type without author support gets no
	 * author column.
	 */
	const overrides = {
		// The date alone. Core's cell prefixes it with the status ("Published: Dec 1, 2026 8:00 am"),
		// which the Status column already says, and the width pushes the last columns off the table.
		date: {
			render: ({ item }) =>
				item?.date ? (
					<time dateTime={item.date}>{dateI18n(getSettings().formats.date, item.date)}</time>
				) : (
					<span className="admin-redesign__empty">—</span>
				),
		},
		// The server filters statuses both ways, and knows every registered status.
		status: {
			elements: STATUS_ELEMENTS,
			filterBy: { operators: ['isAny', 'isNone'], isPrimary: true },
		},
		// "Mine" first, and excluding as well as including. Typed `text`: core types it `integer`
		// (the user ID), which right-aligns a column of names.
		author: AUTHOR_ELEMENTS.length
			? {
					type: 'text',
					// String values, as the URL carries them; the server reads them as ids. Core's
					// own `getElements` loads the users with numeric ids, which would not match.
					elements: AUTHOR_ELEMENTS,
					getElements: undefined,
					filterBy: { operators: ['isAny', 'isNone'], isPrimary: true },
				}
			: { type: 'text' },
		...(CONFIG.supportsSticky
			? {
					sticky: {
						// `sticky` / `not_sticky`, the values the server's sticky filter reads.
						elements: getStickyElements(),
						filterBy: { operators: ['isAny'] },
					},
				}
			: {}),
		...(CONFIG.supportsComments
			? { comment_status: { filterBy: { operators: ['isAny'] } } }
			: {}),
	};

	const own = new Map(fields.map((field) => [field.id, field]));

	const merged = [
		// Core's fields, and any other plugin's, minus the meta fields this plugin mirrors into the
		// registry (`CoreEntityFields`): the list's own meta fields render them richer.
		...coreFields
			.filter((field) => field.origin?.registeredBy !== 'admin-redesign')
			.map((field) => ({ ...field, ...overrides[field.id], ...own.get(field.id) }))
			.map((field) => (field.id === 'author' ? withEmptyDash(field) : field))
			.map((field) => (field.id === 'featured_media' ? withImageFallback(field) : field)),
		// This list's own fields core does not have.
		...fields.filter((field) => !coreFields.some((core) => core.id === field.id)),
	];

	// Filters the server reads: core's date range and the overrides above, and this list's own.
	const filterable = new Set([
		'date',
		...Object.keys(overrides),
		...fields.filter((field) => field.filterBy).map((field) => field.id),
	]);

	merged.forEach((field) => {
		// A sort or filter the server cannot run is not offered rather than offered and ignored.
		if (field.enableSorting !== false && !SORTABLE.includes(field.id)) {
			field.enableSorting = false;
		}

		if (field.filterBy !== false && !filterable.has(field.id)) {
			field.filterBy = false;
		}
	});

	/**
	 * The list's DataViews field definitions.
	 *
	 * Add a field a `shape_row` provider put on the rows, or amend one the shell shipped.
	 *
	 * @param {Array}  fields  Field definitions.
	 * @param {object} context `{ postType, config }`.
	 */
	return applyFilters('adminRedesign.fields', merged, {
		postType: CONFIG.postType,
		config: CONFIG,
	});
}
