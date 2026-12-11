/**
 * Comments: the table's fields. Core's columns, then one per column a plugin adds to the
 * classic list, its cells the plugin's own markup (see `CommentsScreen::ajax_extras()`).
 */

import { __ } from '@wordpress/i18n';

export const CONFIG = window.adminRedesignComments ?? {};

export const STATUSES = [
	{ value: 'approved', label: __('Approved', 'admin-redesign-exploration') },
	{ value: 'hold', label: __('Pending', 'admin-redesign-exploration') },
	{ value: 'spam', label: __('Spam', 'admin-redesign-exploration') },
	{ value: 'trash', label: __('Trash', 'admin-redesign-exploration') },
];

/**
 * A comment's text, as plain text.
 *
 * @param {object} comment Comment record.
 * @returns {string} Text.
 */
export const commentText = (comment) => {
	const raw = comment.content?.raw ?? '';

	if (raw) {
		return raw;
	}

	const div = document.createElement('div');
	div.innerHTML = comment.content?.rendered ?? '';
	return div.textContent ?? '';
};

/**
 * The fields.
 *
 * @param {object} extras Posts, plugin cells and row links, by comment id.
 * @returns {Array} DataViews fields.
 */
export default function getFields(extras) {
	const fields = [
		{
			id: 'author_name',
			label: __('Author', 'admin-redesign-exploration'),
			type: 'text',
			enableHiding: false,
			enableSorting: false,
			render: ({ item }) => (
				<span className="admin-redesign-comments__author">
					<span className="admin-redesign-comments__author-name">
						{item.author_name || __('Anonymous', 'admin-redesign-exploration')}
					</span>
					{!!item.author_email && <span className="admin-redesign-comments__author-meta">{item.author_email}</span>}
					{!!item.author_url && <span className="admin-redesign-comments__author-meta">{item.author_url}</span>}
				</span>
			),
		},
		{
			id: 'avatar',
			label: __('Avatar', 'admin-redesign-exploration'),
			type: 'media',
			enableSorting: false,
			enableHiding: false,
			render: ({ item }) =>
				item.author_avatar_urls?.['96'] ? (
					<img className="admin-redesign-comments__avatar" src={item.author_avatar_urls['96']} alt="" />
				) : null,
		},
		{
			id: 'content',
			label: __('Comment', 'admin-redesign-exploration'),
			type: 'text',
			enableSorting: false,
			getValue: ({ item }) => commentText(item),
			render: ({ item }) => <span className="admin-redesign-comments__text">{commentText(item)}</span>,
		},
		{
			id: 'post',
			label: __('In response to', 'admin-redesign-exploration'),
			type: 'text',
			enableSorting: false,
			render: ({ item }) => {
				const post = extras[item.id]?.post;

				if (!post) {
					return null;
				}

				return (
					<a className="admin-redesign-comments__post" href={post.editUrl || post.viewUrl} title={post.title}>
						{post.title}
					</a>
				);
			},
		},
		{
			id: 'status',
			label: __('Status', 'admin-redesign-exploration'),
			type: 'text',
			enableSorting: false,
			elements: STATUSES,
			filterBy: { operators: ['isAny'] },
			render: ({ item }) => (
				<span className={`admin-redesign-comments__status is-${item.status}`}>
					{STATUSES.find((status) => status.value === item.status)?.label ?? item.status}
				</span>
			),
		},
		{
			id: 'author',
			label: __('Commenter', 'admin-redesign-exploration'),
			type: 'integer',
			enableHiding: false,
			enableSorting: false,
			elements: [{ value: CONFIG.currentUserId, label: __('Me', 'admin-redesign-exploration') }],
			filterBy: { operators: ['isAny'], isPrimary: false },
			render: () => null,
		},
		{
			id: 'date',
			label: __('Submitted on', 'admin-redesign-exploration'),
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
