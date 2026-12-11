/**
 * DataViews field definitions for the Themes screen.
 *
 * `/wp/v2/themes` sends its text headers as `{ raw, rendered }` pairs — `name`, `description`,
 * `author`, `tags` — because a theme header may legitimately contain markup and a link. `raw` is the
 * plain form (`display( $header, false, true )`) and is what a cell renders into a text node;
 * `rendered` is markup-translated and is only used where the markup is the point.
 *
 * Filtering and sorting happen in the browser: the themes collection is unpaginated and arrives
 * whole (core-data's `theme` entity is declared `supportsPagination: false`), so there is no query
 * layer to be honest with.
 */

import { __, sprintf } from '@wordpress/i18n';
import { decodeEntities } from '@wordpress/html-entities';
import { applyFilters } from '@wordpress/hooks';

import MediaTile from '../../admin-shared/media-tile';
import { CONFIG, STATUS_ELEMENTS, updateFor } from './config';

/**
 * The plain text of one of the REST response's `{ raw, rendered }` header pairs.
 *
 * Falls through `raw` → `rendered` → the value itself, because a `_fields` request or a future core
 * change could hand over any of the three, and a theme with no name is worse than a theme whose
 * name arrived in the shape we did not expect.
 *
 * @param {*} value Header value.
 * @returns {string} Plain text.
 */
export function headerText(value) {
	if (value && typeof value === 'object') {
		return decodeEntities(String(value.raw ?? value.rendered ?? '').replace(/<[^>]*>/g, ''));
	}

	return decodeEntities(String(value ?? '').replace(/<[^>]*>/g, ''));
}

/**
 * A theme's name as plain text.
 *
 * @param {object} item Row.
 * @returns {string} Name.
 */
export const themeName = (item) => headerText(item?.name) || String(item?.stylesheet ?? '');

/**
 * Human label for a status value, falling back to the raw value.
 *
 * @param {string} value Status value.
 * @returns {string} Label.
 */
export function statusLabel(value) {
	return STATUS_ELEMENTS.find((element) => element.value === value)?.label || value || '—';
}

/**
 * Build the field list.
 *
 * @returns {Array} DataViews field definitions.
 */
export default function getFields() {
	const fields = [
		{
			id: 'screenshot',
			type: 'media',
			label: __('Screenshot', 'admin-redesign-exploration'),
			enableSorting: false,
			enableHiding: true,
			filterBy: false,
			getValue: ({ item }) => item?.screenshot ?? '',
			render: function ScreenshotField({ item }) {
				/*
				 * `screenshot` is an empty string for a theme with no `screenshot.png` — which is
				 * every theme built without one, not an error state. The initials tile is the
				 * fallback rather than a grey box: a grid of grey boxes is unreadable, and the
				 * point of the grid layout is to recognize a card at a glance.
				 */
				return <MediaTile src={item?.screenshot} name={themeName(item)} />;
			},
		},
		{
			id: 'name',
			type: 'text',
			label: __('Theme', 'admin-redesign-exploration'),
			// The name is the row's identity: never hideable, and what the search box matches.
			enableHiding: false,
			enableGlobalSearch: true,
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => themeName(item),
			render: function NameField({ item }) {
				const name = themeName(item);
				const uri = headerText(item?.theme_uri);

				return (
					<span className="admin-redesign-screen__name" dir="auto">
						{uri ? (
							<a href={uri} target="_blank" rel="noreferrer noopener">
								{name}
							</a>
						) : (
							name
						)}
					</span>
				);
			},
		},
		{
			id: 'description',
			type: 'text',
			label: __('Description', 'admin-redesign-exploration'),
			enableSorting: false,
			// Searchable as well as the name: "the one with the sidebar" is how people look for a
			// theme they cannot name, and the description is the only place that text lives.
			enableGlobalSearch: true,
			filterBy: false,
			getValue: ({ item }) => headerText(item?.description),
			render: function DescriptionField({ item }) {
				const description = headerText(item?.description);

				// No line at all rather than a lone dash under the name: the description sits in
				// the primary column, where a placeholder reads as content.
				if (!description) {
					return null;
				}

				return (
					<span className="admin-redesign-screen__description" dir="auto">
						{description}
					</span>
				);
			},
		},
		{
			id: 'author',
			type: 'text',
			label: __('Author', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => headerText(item?.author),
			render: function AuthorField({ item }) {
				const author = headerText(item?.author);

				if (!author) {
					return <span className="admin-redesign-screen__empty">—</span>;
				}

				const uri = headerText(item?.author_uri);

				return uri ? (
					<a href={uri} target="_blank" rel="noreferrer noopener">
						{author}
					</a>
				) : (
					<span>{author}</span>
				);
			},
		},
		{
			id: 'version',
			type: 'text',
			label: __('Version', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.version ?? '',
			render: function VersionField({ item }) {
				const update = updateFor(item);

				return (
					<span>
						{item?.version || '—'}
						{!!update && (
							<span className="admin-redesign-screen__update">
								{sprintf(
									/* translators: %s: the version an update would install. */
									__('Update to %s', 'admin-redesign-exploration'),
									update.newVersion,
								)}
							</span>
						)}
					</span>
				);
			},
		},
		{
			id: 'status',
			type: 'text',
			label: __('Status', 'admin-redesign-exploration'),
			elements: STATUS_ELEMENTS,
			filterBy: { operators: ['isAny', 'isNone'], isPrimary: true },
			enableSorting: true,
			getValue: ({ item }) => item?.status ?? '',
			render: function StatusField({ item }) {
				const status = item?.status ?? 'unknown';

				return (
					<span className={`admin-redesign-screen__status is-${status}`}>
						{statusLabel(status)}
					</span>
				);
			},
		},
		{
			id: 'is_block_theme',
			type: 'text',
			label: __('Editing', 'admin-redesign-exploration'),
			/*
			 * Labelled "Editing" rather than "Block theme", because that is the question it
			 * answers: a block theme is edited in the Site Editor and a classic theme in the
			 * Customizer, and which of the two a theme uses is the practical difference between
			 * them.
			 *
			 * `elements` on a derived string rather than a boolean field, so the value the filter
			 * compares and the value the cell renders are the same thing.
			 */
			elements: [
				{ value: 'block', label: __('Site Editor', 'admin-redesign-exploration') },
				{ value: 'classic', label: __('Customizer', 'admin-redesign-exploration') },
			],
			filterBy: { operators: ['isAny'], isPrimary: false },
			enableSorting: true,
			getValue: ({ item }) => (item?.is_block_theme ? 'block' : 'classic'),
			render: function BlockThemeField({ item }) {
				return (
					<span className="admin-redesign-screen__flag">
						{item?.is_block_theme
							? __('Site Editor', 'admin-redesign-exploration')
							: __('Customizer', 'admin-redesign-exploration')}
					</span>
				);
			},
		},
		{
			id: 'requires_wp',
			type: 'text',
			label: __('Requires WordPress', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.requires_wp ?? '',
			render: function RequiresWpField({ item }) {
				return item?.requires_wp ? (
					<span>{item.requires_wp}</span>
				) : (
					<span className="admin-redesign-screen__empty">—</span>
				);
			},
		},
		{
			id: 'requires_php',
			type: 'text',
			label: __('Requires PHP', 'admin-redesign-exploration'),
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => item?.requires_php ?? '',
			render: function RequiresPhpField({ item }) {
				return item?.requires_php ? (
					<span>{item.requires_php}</span>
				) : (
					<span className="admin-redesign-screen__empty">—</span>
				);
			},
		},
	];

	/**
	 * The Themes screen's DataViews field definitions.
	 *
	 * @param {Array}  fields  Field definitions.
	 * @param {object} context `{ config }`.
	 */
	return applyFilters('adminRedesign.themesFields', fields, { config: CONFIG });
}
