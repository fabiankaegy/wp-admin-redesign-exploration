/**
 * DataViews field definitions for the Plugins screen.
 *
 * Field ids are the keys `/wp/v2/plugins` sends, so a field reads its value straight off the row
 * with no mapping table. The three things the response does NOT carry — the icon, the available
 * update, the plugin's own row links — come from the config payload, keyed by the row's own
 * `plugin` id.
 *
 * Filtering and sorting happen in the browser: the plugins collection is unpaginated and arrives
 * whole (core-data's `plugin` entity is declared `supportsPagination: false`), so there is no
 * query layer to be honest with. Every field can therefore be sorted and filtered, which is the
 * opposite of the post list's situation.
 */

import { __, sprintf } from '@wordpress/i18n';
import { decodeEntities } from '@wordpress/html-entities';
import { applyFilters } from '@wordpress/hooks';
import { FormToggle } from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { useDispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';

import MediaTile from '../../admin-shared/media-tile';
import useNotices from '../../admin-shared/use-notices';
import { CONFIG, STATUS_ELEMENTS, canActivate, iconFor, updateFor } from './config';
import { QUERY } from './use-plugins';
import { isThisPlugin, syncChrome } from './sync-chrome';

/**
 * Plain text out of one of the REST response's marked-up header strings.
 *
 * `/wp/v2/plugins` runs every header through `_get_plugin_data_markup_translate()`, which `wp_kses`
 * them against an allow-list that includes `a`, `code`, `em` and `strong` — so a header legitimately
 * arrives with markup in it, and a React text node would print the tags literally.
 *
 * @param {*} value Header value.
 * @returns {string} Plain text.
 */
export function headerText(value) {
	return decodeEntities(String(value ?? '').replace(/<[^>]*>/g, ''));
}

/**
 * A plugin's name as plain text.
 *
 * @param {object} item Row.
 * @returns {string} Name.
 */
export const pluginName = (item) => headerText(item?.name);

/**
 * A plugin's description as plain text, WITHOUT the author sentence core appends to it.
 *
 * `description.raw` rather than `description.rendered`, and that is the whole point:
 * `_get_plugin_data_markup_translate()` with `$markup = true` — which is what fills `rendered` —
 * appends `<cite>By {Author}.</cite>` to the Description before returning it. That is right for
 * core's own table, where the author has no column of its own, and wrong here, where it does: the
 * card printed the author inside the description and then again as its own field.
 *
 * `raw` is the same string from the non-markup pass: translated and `wp_kses`'d, but with no author
 * appended and no `wptexturize()`. Tags are stripped rather than rendered, so there is no
 * `dangerouslySetInnerHTML` on this screen at all.
 *
 * @param {object} item Row.
 * @returns {string} Description.
 */
export const pluginDescription = (item) =>
	headerText(item?.description?.raw ?? item?.description?.rendered);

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
 * The switch at the start of every row: it shows whether the plugin is active and changes it.
 *
 * It is the answer to "what is on", which a status column at the far end of the row answered
 * poorly — the eye had to travel across the name, description and version to find it. A switch at
 * the row's leading edge makes the whole list scannable down one line.
 *
 * Optimistic: the switch flips on click and holds that position until the row's own `status`
 * changes. The write goes through core-data's `saveEntityRecord`, like the Activate/Deactivate
 * actions, and then re-reads the collection the same way they do — saving one record does not
 * update the list this screen reads. A refusal flips it back and shows the server's own message.
 * Every write offers an Undo, because activating runs the plugin's code before anyone can look at
 * what they clicked, and every write refreshes the admin chrome (`sync-chrome.ts`), so a menu the
 * plugin adds or removes shows up without a reload.
 *
 * A `network-active` plugin shows as on and cannot be changed here: the transition is a
 * network-admin operation that `/wp/v2/plugins` refuses per site.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Row.
 * @returns {object} The switch.
 */
function StatusToggle({ item }) {
	const { saveEntityRecord, invalidateResolution } = useDispatch(coreStore);
	const { notifySuccess, notifyError } = useNotices();
	const [pending, setPending] = useState(null);

	// The re-read has landed: the row now says what the switch has been showing.
	useEffect(() => setPending(null), [item?.status]);

	const isNetwork = item?.status === 'network-active';
	const isOn = pending ?? (item?.status === 'active' || isNetwork);
	const name = pluginName(item);

	const write = async (status, { offerUndo }) => {
		setPending(status === 'active');

		try {
			await saveEntityRecord(
				'root',
				'plugin',
				{ plugin: item.plugin, status },
				{ throwOnError: true },
			);

			const message = sprintf(
				status === 'active'
					? /* translators: %s: plugin name. */ __('Activated %s.', 'admin-redesign-exploration')
					: /* translators: %s: plugin name. */ __('Deactivated %s.', 'admin-redesign-exploration'),
				name,
			);

			notifySuccess(
				message,
				offerUndo
					? {
							actions: [
								{
									label: __('Undo', 'admin-redesign-exploration'),
									onClick: () =>
										write(status === 'active' ? 'inactive' : 'active', {
											offerUndo: false,
										}),
								},
							],
						}
					: undefined,
			);

			// Turning this plugin off removes the page itself; the classic screen is what is left.
			if (status === 'inactive' && isThisPlugin(item.plugin)) {
				window.location.assign(CONFIG.classicUrl);
				return;
			}

			void invalidateResolution('getEntityRecords', ['root', 'plugin', QUERY]);
			// New menus, admin bar nodes and notices — or the reload that removing them needs.
			syncChrome(notifySuccess);
		} catch (error) {
			setPending(null);
			notifyError(
				error?.message ??
					(status === 'active'
						? __('The plugin could not be activated.', 'admin-redesign-exploration')
						: __('The plugin could not be deactivated.', 'admin-redesign-exploration')),
			);
		}
	};

	return (
		<span
			className={`admin-redesign-screen__status-toggle ${isOn ? 'is-on' : 'is-off'}`}
		>
			<FormToggle
				checked={isOn}
				disabled={isNetwork || !canActivate() || pending !== null}
				role="switch"
				aria-checked={isOn}
				aria-label={sprintf(
					/* translators: %s: plugin name. */
					__('%s active', 'admin-redesign-exploration'),
					name,
				)}
				title={isNetwork ? __('Network active', 'admin-redesign-exploration') : undefined}
				onChange={() => write(isOn ? 'inactive' : 'active', { offerUndo: true })}
			/>
		</span>
	);
}

/**
 * Build the field list.
 *
 * @returns {Array} DataViews field definitions.
 */
export default function getFields() {
	const fields = [
		{
			id: 'icon',
			type: 'media',
			label: __('Icon', 'admin-redesign-exploration'),
			enableSorting: false,
			// Not hideable: the media slot also carries the status switch (see below).
			enableHiding: false,
			filterBy: false,
			getValue: ({ item }) => iconFor(item),
			/*
			 * The switch rides in the media slot because that is the only place a DataViews table
			 * lets a control sit AHEAD of the plugin's name: the primary column (media, title,
			 * description) always renders first, and `view.fields` columns follow it.
			 */
			render: function IconField({ item }) {
				return (
					<span className="admin-redesign-screen__plugin-lead">
						<StatusToggle item={item} />
						<MediaTile
							src={iconFor(item)}
							name={pluginName(item)}
							// An icon is a square mark and wants room around it, not a crop.
							className="admin-redesign-screen__media--contain"
						/>
					</span>
				);
			},
		},
		{
			id: 'name',
			type: 'text',
			label: __('Plugin', 'admin-redesign-exploration'),
			// The name is the row's identity: never hideable, and the field search matches.
			enableHiding: false,
			enableGlobalSearch: true,
			enableSorting: true,
			filterBy: false,
			getValue: ({ item }) => pluginName(item),
			render: function NameField({ item }) {
				const name = pluginName(item);
				const uri = item?.plugin_uri;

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
			// Searchable as well as the name: "the caching one" is how people look for a plugin
			// they cannot name, and the description is the only place that text lives.
			enableGlobalSearch: true,
			filterBy: false,
			getValue: ({ item }) => pluginDescription(item),
			render: function DescriptionField({ item }) {
				const description = pluginDescription(item);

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

				const uri = item?.author_uri;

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
	 * The Plugins screen's DataViews field definitions.
	 *
	 * @param {Array}  fields  Field definitions.
	 * @param {object} context `{ config }`.
	 */
	return applyFilters('adminRedesign.pluginsFields', fields, { config: CONFIG });
}
