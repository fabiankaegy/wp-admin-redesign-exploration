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

import {
	AUTHOR_ELEMENTS,
	CONFIG,
	DATE_ELEMENTS,
	STATUS_ELEMENTS,
	getCommentStatusElements,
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
export const renderedTitle = (item) => item?.title?.rendered ?? item?.title?.raw ?? '';

/**
 * The URL that shows a row to a reader: its permalink when published, its preview link
 * otherwise — `get_preview_post_link()` puts `preview=true` on the permalink, which is what
 * makes a draft readable to an authenticated editor.
 *
 * Empty when there is nothing to show, which is the signal both the View action and the split
 * view's preview pane use to stand down rather than open a 404.
 *
 * @param {object} item Row.
 * @returns {string} Public URL, or an empty string.
 */
export const publicUrl = (item) =>
	item?.status === 'publish' ? item?.viewUrl || item?.previewUrl || '' : item?.previewUrl || '';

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
 * Featured image cell — the grid's media field, and an optional table column.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Row.
 * @returns {object} The cell element.
 */
function FeaturedImageField({ item }) {
	const url = item?.featuredImage;

	if (!url) {
		return (
			<div
				className="admin-redesign__thumbnail admin-redesign__thumbnail--empty"
				aria-hidden="true"
			/>
		);
	}

	return (
		<img
			className="admin-redesign__thumbnail"
			src={url}
			// Decorative: the adjacent title field already names the item.
			alt=""
			loading="lazy"
			decoding="async"
		/>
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
 * Human label for a status value, falling back to the raw value.
 *
 * @param {string} value Status value.
 * @returns {string} Label.
 */
function statusLabel(value) {
	return elementLabel(STATUS_ELEMENTS, value);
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
export default function getFields({ onCommitTitle, onCommitMeta, onFilterByParent } = {}) {
	const fields = [
		{
			id: 'featuredImage',
			type: 'media',
			label: __('Featured image', 'admin-redesign-exploration'),
			enableSorting: false,
			enableHiding: true,
			filterBy: false,
			getValue: ({ item }) => item?.featuredImage ?? '',
			render: FeaturedImageField,
		},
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

				return <span className="admin-redesign__title">{title}</span>;
			},
		},
		{
			id: 'status',
			type: 'text',
			label: __('Status', 'admin-redesign-exploration'),
			elements: STATUS_ELEMENTS,
			// Status maps 1:1 onto the endpoint's `status` param, so this filter is fully
			// server-side. Sorting by status is not a `WP_Query` orderby, so it is not offered.
			filterBy: { operators: ['isAny', 'isNone'], isPrimary: true },
			enableSorting: false,
			getValue: ({ item }) => item?.status ?? '',
			render: function StatusField({ item }) {
				return (
					<span
						className={`admin-redesign__status is-${
							item?.status ?? 'unknown'
						}`}
					>
						{statusLabel(item?.status)}
					</span>
				);
			},
		},
		{
			id: 'author',
			type: 'text',
			label: __('Author', 'admin-redesign-exploration'),
			elements: AUTHOR_ELEMENTS.length ? AUTHOR_ELEMENTS : undefined,
			enableSorting: true,
			/*
			 * Primary, so the chip is on screen rather than behind "Add filter": "show me mine" is
			 * the narrowing an editor reaches for most, and it was one click away in the classic
			 * list. `AUTHOR_ELEMENTS` leads with the current user under the label "Mine", which is
			 * that same affordance.
			 *
			 * Falsy only when nobody is logged in, which cannot happen on an admin screen — the
			 * guard is here so a filtered-away element list cannot leave a filter with nothing to
			 * pick from.
			 */
			filterBy: AUTHOR_ELEMENTS.length
				? { operators: ['isAny', 'isNone'], isPrimary: true }
				: false,
			/*
			 * The ID, because that is what the elements above carry and what the endpoint queries.
			 * The NAME is what the cell prints, which is why this field has a `render` at all — a
			 * field with elements and no render would show the raw value in the column and in the
			 * list layout's description line.
			 */
			getValue: ({ item }) => String(item?.author?.id ?? ''),
			render: function AuthorField({ item }) {
				const name = item?.author?.name;

				if (!name) {
					return <span className="admin-redesign__empty">—</span>;
				}

				return <span className="admin-redesign__author">{name}</span>;
			},
		},
		{
			id: 'date',
			type: 'datetime',
			label: __('Date', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.date ?? '',
			render: function DateField({ item }) {
				if (!item?.date) {
					return <span className="admin-redesign__empty">—</span>;
				}

				// The site's own admin date format, not the browser locale's: a list of
				// publication dates should read the way every other date in wp-admin does.
				return (
					<time dateTime={item.date}>
						{dateI18n(getSettings().formats.date, item.date)}
					</time>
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
	if (CONFIG.supportsSticky) {
		fields.push({
			id: 'sticky',
			type: 'text',
			label: __('Sticky', 'admin-redesign-exploration'),
			elements: getStickyElements(),
			filterBy: { operators: ['isAny'], isPrimary: false },
			enableSorting: false,
			getValue: ({ item }) => item?.sticky ?? 'not_sticky',
			render: function StickyField({ item }) {
				if (item?.sticky !== 'sticky') {
					return <span className="admin-redesign__empty">—</span>;
				}

				return <span>{__('Sticky', 'admin-redesign-exploration')}</span>;
			},
		});
	}

	if (CONFIG.supportsComments) {
		fields.push({
			id: 'commentStatus',
			type: 'text',
			label: __('Comments', 'admin-redesign-exploration'),
			elements: getCommentStatusElements(),
			filterBy: { operators: ['isAny'], isPrimary: false },
			enableSorting: false,
			getValue: ({ item }) => item?.commentStatus ?? 'closed',
			render: function CommentStatusField({ item }) {
				return (
					<span>
						{elementLabel(getCommentStatusElements(), item?.commentStatus ?? 'closed')}
					</span>
				);
			},
		});
	}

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
			getValue: ({ item }) => item?.[entry.fieldId] ?? '',
			render: function TaxonomyField({ item }) {
				const value = item?.[entry.fieldId];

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

	// A large list offers only the sorts an index serves; see SORTABLE.
	if (CONFIG.sortLimit && CONFIG.sortLimit !== 'all') {
		fields.forEach((field) => {
			if (!SORTABLE.includes(field.id)) {
				field.enableSorting = false;
			}
		});
	}

	/**
	 * The list's DataViews field definitions.
	 *
	 * Add a field a `shape_row` provider put on the rows, or amend one the shell shipped.
	 *
	 * @param {Array}  fields  Field definitions.
	 * @param {object} context `{ postType, config }`.
	 */
	return applyFilters('adminRedesign.fields', fields, {
		postType: CONFIG.postType,
		config: CONFIG,
	});
}
