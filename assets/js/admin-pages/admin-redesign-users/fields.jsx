/**
 * Users → All Users: the table's fields.
 *
 * Core's columns, then one per column a plugin adds to the classic list. A plugin column's cells
 * are the HTML the plugin's own `manage_users_custom_column` callback printed, fetched for the
 * rows on screen (see `UsersScreen::ajax_extras()`), so they render exactly as on the classic
 * screen.
 */

import { __, _n, sprintf } from '@wordpress/i18n';

export const CONFIG = window.adminRedesignUsers ?? {};

const ROLES = Array.isArray(CONFIG.roles) ? CONFIG.roles : [];

const roleName = (role) => ROLES.find((entry) => entry.value === role)?.label ?? role;

/**
 * Where a person's account is edited: Profile for yourself, Edit User for anyone else.
 *
 * @param {object} user User record.
 * @returns {string} Admin URL.
 */
export const editUrl = (user) =>
	user.id === CONFIG.currentUserId ? 'profile.php' : `user-edit.php?user_id=${user.id}`;

/**
 * The fields.
 *
 * @param {object} extras Plugin cells and row links, by user id.
 * @returns {Array} DataViews fields.
 */
export default function getFields(extras) {
	const fields = [
		{
			id: 'name',
			label: __('Name', 'admin-redesign-exploration'),
			type: 'text',
			enableHiding: false,
			enableGlobalSearch: true,
			getValue: ({ item }) => item.name || item.username,
			render: ({ item }) => (
				<a className="admin-redesign-users__name" href={editUrl(item)}>
					<span className="admin-redesign-users__display">{item.name || item.username}</span>
					{!!item.username && item.username !== item.name && (
						<span className="admin-redesign-users__login">{item.username}</span>
					)}
				</a>
			),
		},
		{
			id: 'avatar',
			label: __('Avatar', 'admin-redesign-exploration'),
			type: 'media',
			enableSorting: false,
			enableHiding: false,
			render: ({ item }) =>
				item.avatar_urls?.['96'] ? (
					<img className="admin-redesign-users__avatar" src={item.avatar_urls['96']} alt="" />
				) : null,
		},
		{
			id: 'email',
			label: __('Email', 'admin-redesign-exploration'),
			type: 'email',
			render: ({ item }) => (item.email ? <a href={`mailto:${item.email}`}>{item.email}</a> : '—'),
		},
		{
			id: 'roles',
			label: __('Role', 'admin-redesign-exploration'),
			type: 'text',
			enableSorting: false,
			elements: ROLES.map(({ value, label }) => ({ value, label })),
			filterBy: { operators: ['isAny'] },
			getValue: ({ item }) => item.roles?.[0] ?? '',
			render: ({ item }) =>
				item.roles?.length ? item.roles.map(roleName).join(', ') : __('No role', 'admin-redesign-exploration'),
		},
		{
			id: 'posts',
			label: __('Posts', 'admin-redesign-exploration'),
			type: 'integer',
			enableSorting: false,
			getValue: ({ item }) => item[CONFIG.postCountField] ?? 0,
			render: ({ item }) => {
				const count = item[CONFIG.postCountField] ?? 0;

				return count > 0 ? (
					<a
						href={CONFIG.postsUrl.replace('%d', item.id)}
						aria-label={sprintf(
							/* translators: %s: number of posts. */
							_n('%s post by this author', '%s posts by this author', count, 'admin-redesign-exploration'),
							count,
						)}
					>
						{count}
					</a>
				) : (
					'0'
				);
			},
		},
		{
			id: 'registered_date',
			label: __('Registered', 'admin-redesign-exploration'),
			type: 'datetime',
			filterBy: false,
		},
	];

	Object.entries(CONFIG.pluginColumns ?? {}).forEach(([id, label]) => {
		fields.push({
			id: `plugin-${id}`,
			label: label || id,
			type: 'text',
			enableSorting: false,
			filterBy: false,
			render: ({ item }) => {
				const html = extras[item.id]?.columns?.[id];

				// The plugin's own cell markup, as the classic list prints it.
				// eslint-disable-next-line react/no-danger
				return html ? <span dangerouslySetInnerHTML={{ __html: html }} /> : null;
			},
		});
	});

	return fields;
}
