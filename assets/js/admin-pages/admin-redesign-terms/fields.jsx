/**
 * DataViews field definitions for a term screen.
 *
 * Field ids are the row keys the server sends, so a provider that adds `colour` to a row through
 * the PHP term-row filter can add a `colour` field through the JS filter and the two halves meet
 * without a mapping table.
 *
 * A field the server cannot sort or filter declares `enableSorting: false` / `filterBy: false`.
 * Offering an interaction the query layer drops is worse than not offering it: the table reorders,
 * nothing changes, and the editor concludes the screen is broken.
 */

import { __, _n, _x, sprintf } from '@wordpress/i18n';
import { TextControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';

import {
	CONFIG,
	getEditUrl,
	getLegacyColumnEntries,
	getMetaEntries,
	getParentFilterElements,
} from './config';
import {
	buildMetaEdit,
	buildMetaRender,
	metaValue,
	stopRowInteraction,
} from '../../admin-shared/meta-fields';
import { PARENT_FILTER_FIELD } from './view-url';
import { formatNumber } from '../../admin-shared/format-number';

/**
 * A term's name, as stored.
 *
 * One form, not the post list's `{ raw, rendered }` pair: a term name has no display filter of its
 * own, so the value the cell prints and the value the editor edits are the same string. See
 * `TermsController::shape_row()`.
 *
 * @param {object} item Row.
 * @returns {string} Name.
 */
export const termName = (item) => item?.name ?? '';

/**
 * Inline name editor.
 *
 * Local state while typing, one write on blur or Enter — not one per keystroke. DataViews calls
 * `onChange` with a partial item, so the field's `setValue` shape is what decides what the row looks
 * like optimistically; the write itself goes through `onCommit`, which owns the request and the
 * rollback.
 *
 * @param {object}   props                       Control props supplied by DataViews.
 * @param {object}   props.data                  The row.
 * @param {object}   props.field                 Normalized field definition.
 * @param {Function} props.onChange              Optimistic edit callback.
 * @param {boolean}  [props.hideLabelFromVision] Whether the label is visually hidden.
 * @returns {object} The editor element.
 */
function NameEdit({ data, field, onChange, hideLabelFromVision }) {
	const stored = termName(data);
	const [value, setValue] = useState(stored);

	const commit = () => {
		if (value === stored) {
			return;
		}

		onChange({ [field.id]: value });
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
 * Build the field list.
 *
 * @param {object}   [options]                  Options.
 * @param {Function} [options.onCommitName]     Called as `(item, nextValue, previousValue)` when an
 * inline name edit should be written.
 * @param {Function} [options.onCommitMeta]     Called as `(item, fieldId, nextValue, previousValue)`
 * when an inline meta edit should be written.
 * @param {Function} [options.onFilterByParent] Narrow the screen to one parent's children.
 * @returns {Array} DataViews field definitions.
 */
export default function getFields({ onCommitName, onCommitMeta, onFilterByParent } = {}) {
	const fields = [
		{
			id: 'name',
			type: 'text',
			label: _x('Name', 'term name', 'admin-redesign-exploration'),
			// The name is the row's identity: never hideable, and the only field the endpoint's
			// `search` genuinely matches (`get_terms()` searches name and slug), so claiming more
			// would be a lie.
			enableHiding: false,
			enableGlobalSearch: true,
			enableSorting: true,
			filterBy: false,
			Edit: NameEdit,
			onCommit: onCommitName,
			getValue: ({ item }) => termName(item),
			setValue: ({ value }) => ({ name: value }),
			render: function NameField({ item }) {
				const name = termName(item);
				const empty = _x('(no name)', 'term with an empty name', 'admin-redesign-exploration');
				const body = name || <em className="admin-redesign__empty">{empty}</em>;

				/*
				 * A real anchor, not a button: clicking the name opens the full term editor at
				 * `term.php`, the same destination the row's Edit action uses — and a real `href`
				 * gets middle-click, modifier-click and the browser's own focus handling for free.
				 * The quick-edit panel is one click away in the row's actions. Only offered where
				 * the actor can actually edit that term: `editUrl` is empty when
				 * `get_edit_term_link()` said no, which is the per-row permission signal.
				 *
				 * `getEditUrl()`, not the row's raw `editUrl`: it puts this view's URL on the link
				 * so `term.php` can offer a way back to exactly the page and filters being left.
				 */
				if (item?.editUrl) {
					return (
						<a
							className="admin-redesign__title admin-redesign__title-link"
							dir="auto"
							title={name || undefined}
							href={getEditUrl(item)}
							onClick={stopRowInteraction}
							onKeyDown={stopRowInteraction}
						>
							{body}
						</a>
					);
				}

				if (!name) {
					return body;
				}

				return (
					<span className="admin-redesign__title" dir="auto" title={name}>
						{name}
					</span>
				);
			},
			// The list layout's name: text, not a link (see admin-shared/plain-titles.js).
			renderPlain: function PlainNameField({ item }) {
				const name = termName(item);

				return name ? (
					<span className="admin-redesign__title" dir="auto" title={name}>
						{name}
					</span>
				) : (
					<em className="admin-redesign__empty">
						{_x('(no name)', 'term with an empty name', 'admin-redesign-exploration')}
					</em>
				);
			},
		},
		{
			id: 'description',
			type: 'text',
			label: __('Description', 'admin-redesign-exploration'),
			// `get_terms()` orders by description, so the sort is real. It is not searchable,
			// though: `search` matches name and slug only, and offering it here would be a search
			// box that misses the field it says it covers.
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.description ?? '',
			render: function DescriptionField({ item }) {
				const description = item?.description;

				/*
				 * Nothing at all when empty, not the em dash every other cell on this screen uses
				 * for "no value". This field is the table's `descriptionField`, so it renders as a
				 * second line UNDER the name rather than in a column of its own — and most terms
				 * have no description, so a placeholder here would put a dash under almost every
				 * row and say nothing with it.
				 */
				if (!description) {
					return null;
				}

				return (
					<span className="admin-redesign__term-description">
						{description}
					</span>
				);
			},
		},
		{
			id: 'slug',
			type: 'text',
			label: __('Slug', 'admin-redesign-exploration'),
			enableSorting: true,
			enableGlobalSearch: true,
			filterBy: false,
			getValue: ({ item }) => item?.slug ?? '',
			render: function SlugField({ item }) {
				if (!item?.slug) {
					return <span className="admin-redesign__empty">—</span>;
				}

				return <code className="admin-redesign__term-slug">{item.slug}</code>;
			},
		},
		{
			id: 'count',
			type: 'integer',
			label: _x('Count', 'number of posts with a term', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.count ?? 0,
			render: function CountField({ item }) {
				const count = Number(item?.count ?? 0);

				/*
				 * Zero is not a link. The post list filtered to a term with no posts is an empty
				 * table, and offering it as the answer to "what is in here" wastes a click to say
				 * nothing.
				 */
				if (!count || !item?.postsUrl) {
					return <span className="admin-redesign__count">{formatNumber(count)}</span>;
				}

				return (
					<a
						className="admin-redesign__count"
						href={item.postsUrl}
						onClick={stopRowInteraction}
						onKeyDown={stopRowInteraction}
						aria-label={sprintf(
							/* translators: 1: number of items, 2: term name. */
							_n(
								'Show the %1$s item in “%2$s”',
								'Show the %1$s items in “%2$s”',
								count,
								'admin-redesign-exploration',
							),
							formatNumber(count),
							termName(item),
						)}
					>
						{formatNumber(count)}
					</a>
				);
			},
		},
	];

	if (CONFIG.hierarchical) {
		fields.push({
			id: 'parent',
			type: 'text',
			label: __('Parent', 'admin-redesign-exploration'),
			// `WP_Term_Query` can order by `parent`, but that orders by the parent's numeric ID —
			// siblings grouped in the order their parents happened to be created, which looks like a
			// hierarchy and is not one.
			enableSorting: false,
			// Filtering happens through the field below, which takes an ID; this column shows a name
			// and cannot be filtered by one.
			filterBy: false,
			getValue: ({ item }) => item?.parentName ?? '',
			render: function ParentField({ item }) {
				const parentId = Number(item?.parentId ?? 0);

				if (!parentId) {
					return <span className="admin-redesign__empty">—</span>;
				}

				const label = item?.parentName || `#${parentId}`;

				if (!onFilterByParent) {
					return <span>{label}</span>;
				}

				return (
					<button
						type="button"
						className="admin-redesign__parent-link"
						onClick={(event) => {
							stopRowInteraction(event);
							onFilterByParent(String(parentId));
						}}
						onKeyDown={stopRowInteraction}
						aria-label={sprintf(
							/* translators: %s: parent term name. */
							__('Show the children of “%s”', 'admin-redesign-exploration'),
							label,
						)}
					>
						{label}
					</button>
				);
			},
		});

		const parentElements = getParentFilterElements();

		/*
		 * Filter-only, and present only when the whole term list is in the payload: a select with
		 * nothing to pick from is a dead control, and a taxonomy above the server's element cap
		 * ships no elements at all. The column above still shows the parent either way.
		 */
		if (parentElements.length > 0) {
			fields.push({
				id: PARENT_FILTER_FIELD,
				type: 'text',
				label: __('Shows children of', 'admin-redesign-exploration'),
				elements: parentElements,
				// `is`, not `isAny`: a term has exactly one parent, so "any of these two parents"
				// is a question the endpoint cannot answer and the chip should not offer.
				filterBy: { operators: ['is'], isPrimary: true },
				enableSorting: false,
				// It exists so the chip and the URL param have a field to belong to, not to be
				// toggled on and off as a column.
				enableHiding: false,
				getValue: ({ item }) => String(item?.parentId ?? 0),
				render: () => null,
			});
		}
	}

	/*
	 * The list layout's one line under the name: where the term sits and how much is in it,
	 * "In Travel · 13 items". The parent is still the button that filters to its children, and the
	 * count still the link to the posts. List-only (see layouts.js): the table has a column each.
	 */
	const byId = Object.fromEntries(fields.map((field) => [field.id, field]));

	fields.push({
		id: 'summary',
		type: 'text',
		label: __('Parent and count', 'admin-redesign-exploration'),
		enableSorting: false,
		enableHiding: false,
		filterBy: false,
		getValue: ({ item }) => item?.parentName ?? '',
		render: function SummaryField({ item }) {
			const count = Number(item?.count ?? 0);
			const Parent = byId.parent?.render;
			const hasParent = !!Parent && Number(item?.parentId ?? 0) > 0;
			const countText = sprintf(
				/* translators: %s: number of items with a term. */
				_n('%s item', '%s items', count, 'admin-redesign-exploration'),
				formatNumber(count),
			);

			return (
				<span className="admin-redesign__term-summary">
					{hasParent && (
						<span className="admin-redesign__term-summary-parent">
							{/* translators: Precedes a parent term's name, as in "In Travel". */}
							{_x('In', 'term parent', 'admin-redesign-exploration')} <Parent item={item} />
						</span>
					)}
					{count && item?.postsUrl ? (
						<a
							className="admin-redesign__count"
							href={item.postsUrl}
							onClick={stopRowInteraction}
							onKeyDown={stopRowInteraction}
						>
							{countText}
						</a>
					) : (
						<span className="admin-redesign__count">{countText}</span>
					)}
				</span>
			);
		},
	});

	/*
	 * Registered term meta. This is what makes a project's own taxonomy its own: a `topic` screen
	 * showing name, slug and count is a list of words, and the same screen showing the topic's
	 * colour, its lead image and whether it is featured is the screen somebody wanted.
	 *
	 * Never in a layout's default visible fields (see `layouts.js`) — a taxonomy with a dozen
	 * registered keys must not open as a dozen-column table, and registration order is not
	 * significance order. Naming the ones that matter is the site's call, through WordPress 7.1's
	 * entity view configuration.
	 */
	getMetaEntries().forEach((entry) => {
		const isAttachment = entry.subtype === 'attachment';

		fields.push({
			id: entry.fieldId,
			/*
			 * `text` wherever a value set exists, so the filter's elements and the cell's value
			 * compare as the same type; otherwise the real schema type, which is what gives an
			 * integer column a numeric sort rather than an alphabetical one.
			 *
			 * An attachment is `text` too, and that is the one place this differs from the post
			 * list. There it is `media`, because a media-typed field is what a layout points its
			 * `mediaField` at and the grid's large card treatment is the whole point. No term layout
			 * has a media slot — a term is a name, not a picture — and DataViews keeps a media-typed
			 * field OUT of the column list on the assumption that a layout is rendering it, so
			 * typing it `media` here would hide the column and put it nowhere. The cell draws the
			 * thumbnail either way: that is the SUBTYPE's job, not the type's.
			 */
			type:
				entry.elements.length > 0 ? 'text' : isAttachment ? 'text' : (entry.type ?? 'text'),
			label: entry.label,
			description: entry.description || undefined,
			elements: entry.elements.length > 0 ? entry.elements : undefined,
			// Both halves are the server's answer, not a guess: `TermMetaProvider` publishes
			// `sortable` false for a boolean and for an attachment, and `filterable` false for a key
			// with no declared value set.
			enableSorting: entry.sortable,
			filterBy: entry.filterable ? { operators: ['isAny'], isPrimary: false } : false,
			// The scalar the row carries, which is also what the inline editor and the write address.
			// An attachment's is its ID; the resolved image lives beside it under `metaMedia`, and
			// only the cell reads that.
			getValue: ({ item }) => metaValue(item, entry.fieldId),
			/*
			 * No inline editor for an attachment, even though the field IS editable: the control is
			 * a media modal, and launching one from a table cell puts a full-screen library over a
			 * 120px column. Picking an image happens in the form, which has room for a thumbnail
			 * and two buttons — see `admin-shared/media-control.jsx`.
			 */
			...(entry.editable && !isAttachment
				? { Edit: buildMetaEdit(entry, onCommitMeta) }
				: {}),
			render: buildMetaRender(entry),
		});
	});

	/*
	 * Legacy admin columns: classic `manage_edit-{taxonomy}_columns` third-party columns the
	 * server's `TermLegacyColumnsProvider` discovered and diffed against the columns this screen
	 * already models. Never in a layout's default visible fields (see `layouts.js`) — a column a
	 * classic table happened to register is not necessarily one an editor wants taking up space
	 * here, so it is an opt-in through View options instead.
	 */
	getLegacyColumnEntries().forEach((entry) => {
		fields.push({
			id: `legacy_${entry.id}`,
			type: 'text',
			label: entry.label,
			// Display-only: the value is captured output from a classic column callback that was
			// never written to answer "does this row match" or "how should these sort" — see
			// `TermLegacyColumnsProvider` for why that stays a server-side, filter-shaped decision.
			enableSorting: false,
			enableHiding: true,
			filterBy: false,
			getValue: ({ item }) => item?.legacy?.[entry.id] ?? '',
			render: function LegacyColumnField({ item }) {
				const html = item?.legacy?.[entry.id];

				if (!html) {
					return <span className="admin-redesign__empty">—</span>;
				}

				// Safe here, and only here: the server ran this through `wp_kses_post()` before it
				// ever reached the row payload — see
				// `TermLegacyColumnsProvider::capture_column_output()`.
				// Legacy column output, run through wp_kses_post() on the server.
				return <span dangerouslySetInnerHTML={{ __html: html }} />;
			},
		});
	});

	fields.push({
		id: 'id',
		type: 'integer',
		label: __('ID', 'admin-redesign-exploration'),
		enableSorting: true,
		filterBy: false,
		getValue: ({ item }) => item?.id ?? 0,
	});

	/**
	 * The term screen's DataViews field definitions.
	 *
	 * Add a field a `term_shape_row` provider put on the rows, or amend one the shell shipped.
	 *
	 * @param {Array}  fields  Field definitions.
	 * @param {object} context `{ taxonomy, config }`.
	 */
	return applyFilters('adminRedesign.termFields', fields, {
		taxonomy: CONFIG.taxonomy,
		config: CONFIG,
	});
}
