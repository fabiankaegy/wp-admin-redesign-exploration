/**
 * DataViews actions for a post list: what the list adds to the actions registered for the post type.
 *
 * The actions on a record (view, revisions, rename, trash, restore, delete) are core's, from the
 * entity actions registry, along with any other plugin's (see `admin-shared/entity-config.js`).
 * The list adds what only a list screen has: quick edit in the drawer, opening the editor, copying
 * the link and duplicating.
 */

import { __, sprintf } from '@wordpress/i18n';
import { applyFilters } from '@wordpress/hooks';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';
// `pencil`, not `edit`: @wordpress/icons has no `edit` export.
import {
	copy as duplicateIcon,
	link as linkIcon,
	page as pageIcon,
	pencil as editIcon,
} from '@wordpress/icons';

import { CONFIG, canEdit, collectionPath, getEditUrl, itemPath } from './config';
import { renderedTitle } from './fields';

/**
 * Duplicate one row as a draft.
 *
 * The list row carries a rendered title and no content at all, so the source is re-read with
 * `context=edit` first: duplicating from the row would copy an HTML-entity-encoded title and an
 * empty body. Fields the post type does not support are absent from its REST schema and ignored,
 * so one payload shape works for every post type.
 *
 * @param {object} item Row.
 * @returns {Promise<object>} The created post.
 */
async function duplicateItem(item) {
	const source = await apiFetch({
		path: addQueryArgs(itemPath(item.id), { context: 'edit' }),
	});

	return apiFetch({
		path: collectionPath(),
		method: 'POST',
		data: {
			title: sprintf(
				/* translators: %s: title of the item being duplicated. */
				__('Copy of %s', 'admin-redesign-exploration'),
				source?.title?.raw ?? '',
			),
			content: source?.content?.raw ?? '',
			excerpt: source?.excerpt?.raw ?? '',
			// Always a draft, never the source's status: a duplicate that published itself would
			// put an unreviewed copy of a live page on the site.
			status: 'draft',
		},
	});
}

/**
 * Build the action list.
 *
 * @param {object}   props                Builder props.
 * @param {Function} props.onRefresh      Re-read the current page after a mutation.
 * @param {Function} props.notifySuccess  Success snackbar dispatcher.
 * @param {Function} props.notifyError    Error snackbar dispatcher.
 * @param {Function} [props.onQuickEdit]  Open the quick-edit panel on a row.
 * @returns {Array} DataViews actions.
 */
export default function getActions({
	coreActions = [],
	onRefresh,
	notifySuccess,
	notifyError,
	onQuickEdit,
}) {
	// Row-level rather than post-type-level: `get_edit_post_link()` returns an empty string when
	// the actor cannot edit THAT post, so its presence is the per-row permission signal.
	// Not in the trash: a trashed row is restored or deleted, not edited, as in the classic list.
	const canEditItem = (item) => canEdit() && !!item?.editUrl && 'trash' !== item?.status;

	const actions = [
		{
			id: 'quick-edit',
			label: __('Quick edit', 'admin-redesign-exploration'),
			icon: editIcon,
			isPrimary: true,
			supportsBulk: false,
			isEligible: (item) => !!onQuickEdit && canEditItem(item),
			callback: ([item]) => onQuickEdit?.(item),
		},
		{
			id: 'edit',
			label: __('Edit', 'admin-redesign-exploration'),
			icon: pageIcon,
			isPrimary: true,
			supportsBulk: false,
			isEligible: canEditItem,
			callback: ([item]) => {
				if (item?.editUrl) {
					window.location.assign(item.editUrl);
				}
			},
		},
		{
			id: 'copy-link',
			label: __('Copy link', 'admin-redesign-exploration'),
			icon: linkIcon,
			supportsBulk: false,
			// The Clipboard API needs a secure context, so a plain-HTTP admin does not get an
			// action that silently does nothing.
			isEligible: (item) => !!item?.viewUrl && !!navigator.clipboard,
			callback: async ([item]) => {
				try {
					await navigator.clipboard.writeText(item.viewUrl);
					notifySuccess(__('Link copied to the clipboard.', 'admin-redesign-exploration'));
				} catch {
					notifyError(__('The link could not be copied.', 'admin-redesign-exploration'));
				}
			},
		},
		{
			id: 'duplicate',
			label: __('Duplicate', 'admin-redesign-exploration'),
			icon: duplicateIcon,
			// One at a time: each duplicate is two requests, and a bulk duplicate of fifty rows
			// is a hundred writes behind one click with no way to stop it.
			supportsBulk: false,
			isEligible: (item) => canEdit() && !!item?.id && 'trash' !== item?.status,
			callback: async ([item]) => {
				try {
					const created = await duplicateItem(item);

					notifySuccess(
						sprintf(
							/* translators: %s: item title. */
							__('Duplicated “%s” as a draft.', 'admin-redesign-exploration'),
							renderedTitle(item),
						),
						// The copy is a draft somewhere in the list; the snackbar is the only
						// thing that knows where, so it carries the way in.
						created?.id
							? {
									actions: [
										{
											label: __('Edit', 'admin-redesign-exploration'),
											url: getEditUrl(created.id),
										},
									],
								}
							: undefined,
					);

					onRefresh?.();
				} catch (error) {
					notifyError(
						error?.message ?? __('The item could not be duplicated.', 'admin-redesign-exploration'),
					);
				}
			},
		},
	];

	/*
	 * The actions registered for the post type: core's (view, revisions, rename, trash, restore,
	 * delete…) and any other plugin's. Each is wrapped so the list re-reads its page once the
	 * action has run, the way core's own lists wrap them; core-data already updated or dropped the
	 * row, but a move to the trash also changes the counts and can pull the next row in.
	 */
	const registered = coreActions
		.filter((action) => !action.context || action.context === 'list')
		// Two row buttons, not four: Quick edit and Edit stay on the row, and View and Trash go to
		// its menu with the rest. Restore stays a button, since it is the trash's one move.
		.map((action) =>
			['view-post', 'move-to-trash'].includes(action.id) ? { ...action, isPrimary: false } : action,
		)
		.map((action) => {
			const done = (items, inner) => {
				inner?.(items);
				onRefresh?.();
			};

			if (action.RenderModal) {
				const RenderModal = action.RenderModal;

				return {
					...action,
					RenderModal: (props) => (
						<RenderModal
							{...props}
							onActionPerformed={(items) => done(items, props.onActionPerformed)}
						/>
					),
				};
			}

			const callback = action.callback;

			return {
				...action,
				callback: (items, args) =>
					callback(items, {
						...args,
						onActionPerformed: (performed) => done(performed, args?.onActionPerformed),
					}),
			};
		});

	actions.push(...registered);

	/**
	 * The list's DataViews actions.
	 *
	 * @param {Array}  actions Action definitions.
	 * @param {object} context `{ postType, config }`.
	 */
	return applyFilters('adminRedesign.actions', actions, {
		postType: CONFIG.postType,
		config: CONFIG,
	});
}
