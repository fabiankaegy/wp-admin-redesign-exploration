/**
 * Deleting a term, and saying what that costs.
 *
 * Its own module because two places ask: the row's Delete action, and the Delete button in the form
 * pane. One wording, one set of consequences, one write — a confirmation that said something
 * different depending on where it was opened from would be two answers to one question.
 *
 * Not the shared `admin-shared/confirm-modal.jsx`, which is generic over its prompt: a term deletion
 * is not just the term. Every post that had it loses it, and on a hierarchical taxonomy the children
 * are re-parented to the deleted term's own parent — so this counts what is at stake from the rows
 * themselves instead of asking "are you sure".
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, Flex, FlexItem } from '@wordpress/components';
import { useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';

import { CONFIG, itemPath } from './config';
import { termName } from './fields';
import { performBulk } from '../../admin-shared/confirm-modal';

/**
 * Confirm-then-delete.
 *
 * Its own component rather than the shared `ConfirmModal`, for one reason worth a component: a term
 * deletion is not just the term. Every post that had it loses it, and on a hierarchical taxonomy the
 * children are re-parented to the deleted term's own parent — so the modal counts what is at stake
 * from the rows themselves instead of asking "are you sure".
 *
 * @param {object}   props                     Props supplied by DataViews, plus ours.
 * @param {Array}    props.items               Rows to act on.
 * @param {Function} props.closeModal          Close the modal.
 * @param {Function} [props.onActionPerformed] Tell DataViews the action finished.
 * @param {Function} props.onRefresh           Re-read the current page.
 * @param {Function} props.notifySuccess       Success snackbar dispatcher.
 * @param {Function} props.notifyError         Error snackbar dispatcher.
 * @param {Function} [props.onComplete]        Called with `{ succeeded, failed }` once it ran.
 * @returns {object} The modal body.
 */
export default function DeleteModal({
	items,
	closeModal,
	onActionPerformed,
	onRefresh,
	notifySuccess,
	notifyError,
	onComplete,
}) {
	const [isBusy, setIsBusy] = useState(false);

	const assigned = items.reduce((total, item) => total + Number(item?.count ?? 0), 0);

	const onConfirm = async () => {
		setIsBusy(true);

		const { succeeded, failed, firstError } = await performBulk(items, (item) =>
			apiFetch({
				// `force` is not optional: core's term controller refuses a delete without it,
				// because terms have no trash to go to.
				path: addQueryArgs(itemPath(item.id), { force: true }),
				method: 'DELETE',
			}),
		);

		if (succeeded) {
			notifySuccess(
				succeeded === 1
					? sprintf(
							/* translators: %s: term name. */
							__('Deleted “%s”.', 'admin-redesign-exploration'),
							termName(items[0]),
						)
					: sprintf(
							/* translators: %d: number of terms deleted. */
							_n('Deleted %d term.', 'Deleted %d terms.', succeeded, 'admin-redesign-exploration'),
							succeeded,
						),
			);
		}

		if (failed) {
			notifyError(
				firstError ||
					sprintf(
						/* translators: %d: number of terms that could not be deleted. */
						_n(
							'%d term could not be deleted.',
							'%d terms could not be deleted.',
							failed,
							'admin-redesign-exploration',
						),
						failed,
					),
			);
		}

		setIsBusy(false);
		onRefresh?.();
		onActionPerformed?.(items);
		onComplete?.({ succeeded, failed });
		closeModal?.();
	};

	return (
		<div className="admin-redesign__confirm">
			<p>
				{items.length === 1
					? sprintf(
							/* translators: %s: term name. */
							__('Permanently delete “%s”?', 'admin-redesign-exploration'),
							termName(items[0]),
						)
					: sprintf(
							/* translators: %d: number of terms. */
							_n(
								'Permanently delete %d term?',
								'Permanently delete %d terms?',
								items.length,
								'admin-redesign-exploration',
							),
							items.length,
						)}
			</p>

			{assigned > 0 && (
				<p>
					{sprintf(
						/* translators: %d: number of items that will lose the term. */
						_n(
							'%d item is assigned to it and will lose it.',
							'%d items are assigned and will lose it.',
							assigned,
							'admin-redesign-exploration',
						),
						assigned,
					)}
				</p>
			)}

			<p>
				{CONFIG.hierarchical
					? __(
							'Terms have no trash, so this cannot be undone. Any child terms move up to the deleted term’s own parent.',
							'admin-redesign-exploration',
						)
					: __('Terms have no trash, so this cannot be undone.', 'admin-redesign-exploration')}
			</p>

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
						{__('Delete permanently', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
			</Flex>
		</div>
	);
}
