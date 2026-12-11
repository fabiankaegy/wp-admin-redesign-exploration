/**
 * DataViews actions for a post list.
 *
 * What the classic list offers on a row, and then some: open it in the editor, edit its fields
 * without leaving the screen, look at it, copy its link, duplicate it, throw it away — and, once
 * it is in the trash, put it back or destroy it.
 *
 * Every write is capability-gated twice: once here, so an actor is never offered a button that
 * would 403, and once by the endpoint, which is the check that actually matters. Every write
 * refreshes the current page and reports its outcome in a snackbar.
 *
 * Bulk writes go through `performBulk`, which uses `allSettled` so a mid-batch failure never
 * discards the writes that already landed, and summarizes the outcome in one notice per outcome
 * rather than one per item.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, Flex, FlexItem } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';
// `pencil`, not `edit`: @wordpress/icons has no `edit` export.
import {
	backup as restoreIcon,
	copy as duplicateIcon,
	external,
	link as linkIcon,
	page as pageIcon,
	pencil as editIcon,
	trash as trashIcon,
} from '@wordpress/icons';

import { CONFIG, canDelete, canEdit, collectionPath, getEditUrl, itemPath } from './config';
import { publicUrl, renderedTitle } from './fields';

/**
 * Run one write per row, tolerating partial failure.
 *
 * @param {Array}    items   Rows.
 * @param {Function} perform Called as `(item)`; returns a promise.
 * @returns {Promise<{succeeded: number, failed: number}>} Outcome counts.
 */
async function performBulk(items, perform) {
	const results = await Promise.allSettled(items.map((item) => perform(item)));
	const failed = results.filter((result) => result.status === 'rejected').length;

	return { succeeded: results.length - failed, failed };
}

/**
 * Confirm-then-write modal for the destructive actions.
 *
 * Generic over the write and over its wording, because "move to trash" and "delete permanently"
 * differ in exactly those two things and in nothing else — the confirm, the busy state, the
 * partial-failure handling and the refresh are the same problem twice.
 *
 * @param {object}   props                     Props supplied by DataViews, plus ours.
 * @param {Array}    props.items               Rows to act on.
 * @param {Function} props.closeModal          Close the modal.
 * @param {Function} [props.onActionPerformed] Tell DataViews the action finished.
 * @param {Function} props.onRefresh           Re-read the current page.
 * @param {Function} props.notifySuccess       Success snackbar dispatcher.
 * @param {Function} props.notifyError         Error snackbar dispatcher.
 * @param {Function} props.prompt              Called as `(items)`; the question to ask.
 * @param {string}   [props.note]              A sentence of consequence, under the question.
 * @param {string}   props.confirmLabel        Label for the confirming button.
 * @param {Function} props.perform             Called as `(item)`; returns a promise.
 * @param {Function} props.successMessage      Called as `(count, items)`.
 * @param {Function} props.failureMessage      Called as `(count)`.
 * @returns {object} The modal body.
 */
function ConfirmModal({
	items,
	closeModal,
	onActionPerformed,
	onRefresh,
	notifySuccess,
	notifyError,
	prompt,
	note,
	confirmLabel,
	perform,
	successMessage,
	failureMessage,
}) {
	const [isBusy, setIsBusy] = useState(false);

	const onConfirm = async () => {
		setIsBusy(true);

		const { succeeded, failed } = await performBulk(items, perform);

		if (succeeded) {
			notifySuccess(successMessage(succeeded, items));
		}

		if (failed) {
			notifyError(failureMessage(failed));
		}

		setIsBusy(false);
		onRefresh?.();
		onActionPerformed?.(items);
		closeModal?.();
	};

	return (
		<div className="admin-redesign__confirm">
			<p>{prompt(items)}</p>
			{!!note && <p>{note}</p>}

			<Flex className="admin-redesign__confirm-actions" justify="flex-end">
				<FlexItem>
					<Button variant="tertiary" onClick={closeModal} disabled={isBusy}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
				<FlexItem>
					<Button
						variant="primary"
						isDestructive
						onClick={onConfirm}
						isBusy={isBusy}
						disabled={isBusy}
					>
						{confirmLabel}
					</Button>
				</FlexItem>
			</Flex>
		</div>
	);
}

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
export default function getActions({ onRefresh, notifySuccess, notifyError, onQuickEdit }) {
	// Row-level rather than post-type-level: `get_edit_post_link()` returns an empty string when
	// the actor cannot edit THAT post, so its presence is the per-row permission signal.
	const canEditItem = (item) => canEdit() && !!item?.editUrl;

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
			id: 'view',
			label: __('View', 'admin-redesign-exploration'),
			icon: external,
			// Primary, like the terms screen's "View archive": looking at the thing is the
			// commonest reason to leave this screen, and behind the overflow menu it was two
			// clicks and a hunt for what the classic list gave you on hover.
			isPrimary: true,
			supportsBulk: false,
			// A published row goes to its permalink; anything unpublished goes to its preview
			// link, which is what makes viewing a draft possible rather than a 404. A trashed
			// row still has a preview link, and it leads to a 404 — so it is excluded rather
			// than offered as a button that cannot work.
			isEligible: (item) => 'trash' !== item?.status && !!publicUrl(item),
			callback: ([item]) => {
				window.open(publicUrl(item), '_blank', 'noopener,noreferrer');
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
		{
			id: 'restore',
			label: __('Restore', 'admin-redesign-exploration'),
			icon: restoreIcon,
			supportsBulk: true,
			isEligible: (item) => canEdit() && 'trash' === item?.status,
			callback: async (items) => {
				// Draft, not the status it had before being trashed: WordPress does not record
				// that, and untrashing straight back to `publish` would republish a page someone
				// deliberately took down.
				const { succeeded, failed } = await performBulk(items, (item) =>
					apiFetch({
						path: itemPath(item.id),
						method: 'POST',
						data: { status: 'draft' },
					}),
				);

				if (succeeded) {
					notifySuccess(
						succeeded === 1
							? sprintf(
									/* translators: %s: item title. */
									__('Restored “%s” as a draft.', 'admin-redesign-exploration'),
									renderedTitle(items[0]),
								)
							: sprintf(
									/* translators: %d: number of items restored. */
									_n(
										'Restored %d item as a draft.',
										'Restored %d items as drafts.',
										succeeded,
										'admin-redesign-exploration',
									),
									succeeded,
								),
					);
				}

				if (failed) {
					notifyError(
						sprintf(
							/* translators: %d: number of items that could not be restored. */
							_n(
								'%d item could not be restored.',
								'%d items could not be restored.',
								failed,
								'admin-redesign-exploration',
							),
							failed,
						),
					);
				}

				onRefresh?.();
			},
		},
		{
			id: 'trash',
			label: __('Move to trash', 'admin-redesign-exploration'),
			icon: trashIcon,
			supportsBulk: true,
			isEligible: (item) => canDelete() && !!item?.id && 'trash' !== item?.status,
			modalHeader: __('Move to trash', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<ConfirmModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
					prompt={(items) =>
						items.length === 1
							? sprintf(
									/* translators: %s: item title. */
									__('Move “%s” to the trash?', 'admin-redesign-exploration'),
									renderedTitle(items[0]),
								)
							: sprintf(
									/* translators: %d: number of items. */
									_n(
										'Move %d item to the trash?',
										'Move %d items to the trash?',
										items.length,
										'admin-redesign-exploration',
									),
									items.length,
								)
					}
					note={__(
						'You can restore items from the trash until it is emptied.',
						'admin-redesign-exploration',
					)}
					confirmLabel={__('Move to trash', 'admin-redesign-exploration')}
					// Trash, not delete: `force: true` would bypass the trash entirely.
					perform={(item) =>
						apiFetch({
							path: itemPath(item.id),
							method: 'DELETE',
							data: { force: false },
						})
					}
					successMessage={(count, items) =>
						count === 1
							? sprintf(
									/* translators: %s: item title. */
									__('Moved “%s” to the trash.', 'admin-redesign-exploration'),
									renderedTitle(items[0]),
								)
							: sprintf(
									/* translators: %d: number of items moved to the trash. */
									_n(
										'Moved %d item to the trash.',
										'Moved %d items to the trash.',
										count,
										'admin-redesign-exploration',
									),
									count,
								)
					}
					failureMessage={(count) =>
						sprintf(
							/* translators: %d: number of items that could not be trashed. */
							_n(
								'%d item could not be moved to the trash.',
								'%d items could not be moved to the trash.',
								count,
								'admin-redesign-exploration',
							),
							count,
						)
					}
				/>
			),
		},
		{
			id: 'delete-permanently',
			label: __('Delete permanently', 'admin-redesign-exploration'),
			icon: trashIcon,
			supportsBulk: true,
			// Only from the trash. Permanent deletion is the one operation on this screen that
			// cannot be undone, so it is reachable only from the place things go to be reviewed
			// before they are gone.
			isEligible: (item) => canDelete() && 'trash' === item?.status,
			modalHeader: __('Delete permanently', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<ConfirmModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
					prompt={(items) =>
						items.length === 1
							? sprintf(
									/* translators: %s: item title. */
									__('Permanently delete “%s”?', 'admin-redesign-exploration'),
									renderedTitle(items[0]),
								)
							: sprintf(
									/* translators: %d: number of items. */
									_n(
										'Permanently delete %d item?',
										'Permanently delete %d items?',
										items.length,
										'admin-redesign-exploration',
									),
									items.length,
								)
					}
					note={__('This cannot be undone.', 'admin-redesign-exploration')}
					confirmLabel={__('Delete permanently', 'admin-redesign-exploration')}
					perform={(item) =>
						apiFetch({
							path: itemPath(item.id),
							method: 'DELETE',
							data: { force: true },
						})
					}
					successMessage={(count, items) =>
						count === 1
							? sprintf(
									/* translators: %s: item title. */
									__('Deleted “%s”.', 'admin-redesign-exploration'),
									renderedTitle(items[0]),
								)
							: sprintf(
									/* translators: %d: number of items deleted. */
									_n('Deleted %d item.', 'Deleted %d items.', count, 'admin-redesign-exploration'),
									count,
								)
					}
					failureMessage={(count) =>
						sprintf(
							/* translators: %d: number of items that could not be deleted. */
							_n(
								'%d item could not be deleted.',
								'%d items could not be deleted.',
								count,
								'admin-redesign-exploration',
							),
							count,
						)
					}
				/>
			),
		},
	];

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
