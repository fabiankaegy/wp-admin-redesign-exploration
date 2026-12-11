/**
 * Confirm-then-write, for the actions that cannot be undone by clicking again.
 *
 * Generic over the write and over its wording, because "activate this theme" and "delete this
 * plugin" differ in exactly those two things and in nothing else — the confirm, the busy state,
 * the partial-failure handling and the refresh are the same problem several times.
 *
 * Shared by the Plugins and Themes screens. The post list has its own copy, which predates this
 * one and is coupled to that screen's row shape.
 */

import { __ } from '@wordpress/i18n';
import { Button, Flex, FlexItem } from '@wordpress/components';
import { useState } from '@wordpress/element';

/**
 * Run one write per row, tolerating partial failure.
 *
 * `allSettled`, so a mid-batch failure never discards the writes that already landed. The caller
 * summarizes the outcome in one notice per outcome rather than one per item.
 *
 * @param {Array}    items   Rows.
 * @param {Function} perform Called as `(item)`; returns a promise.
 * @returns {Promise<{succeeded: number, failed: number, firstError: string}>} Outcome.
 */
export async function performBulk(items, perform) {
	const results = await Promise.allSettled(items.map((item) => perform(item)));
	const rejected = results.filter((result) => result.status === 'rejected');

	return {
		succeeded: results.length - rejected.length,
		failed: rejected.length,
		// The first failure's own message, so a refusal the server explained ("the active theme
		// cannot be deleted") reaches the actor instead of a generic count.
		firstError: rejected.length ? (rejected[0].reason?.message ?? '') : '',
	};
}

/**
 * The modal body DataViews renders for an action with a `RenderModal`.
 *
 * @param {object}   props                     Props supplied by DataViews, plus ours.
 * @param {Array}    props.items               Rows to act on.
 * @param {Function} props.closeModal          Close the modal.
 * @param {Function} [props.onActionPerformed] Tell DataViews the action finished.
 * @param {Function} [props.onRefresh]         Re-read the collection.
 * @param {Function} props.notifySuccess       Success snackbar dispatcher.
 * @param {Function} props.notifyError         Error snackbar dispatcher.
 * @param {Function} props.prompt              Called as `(items)`; the question to ask.
 * @param {object}   [props.note]              A sentence of consequence, under the question.
 * @param {string}   props.confirmLabel        Label for the confirming button.
 * @param {boolean}  [props.isDestructive]     Whether the confirming button reads as destructive.
 * @param {Function} props.perform             Called as `(item)`; returns a promise.
 * @param {Function} props.successMessage      Called as `(count, items)`.
 * @param {Function} props.failureMessage      Called as `(count, firstError)`.
 * @returns {object} The modal body.
 */
export default function ConfirmModal({
	items,
	closeModal,
	onActionPerformed,
	onRefresh,
	notifySuccess,
	notifyError,
	prompt,
	note,
	confirmLabel,
	isDestructive = true,
	perform,
	successMessage,
	failureMessage,
}) {
	const [isBusy, setIsBusy] = useState(false);

	const onConfirm = async () => {
		setIsBusy(true);

		const { succeeded, failed, firstError } = await performBulk(items, perform);

		if (succeeded) {
			notifySuccess(successMessage(succeeded, items));
		}

		if (failed) {
			notifyError(failureMessage(failed, firstError));
		}

		setIsBusy(false);
		onRefresh?.();
		onActionPerformed?.(items);
		closeModal?.();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			<p>{prompt(items)}</p>
			{!!note && <p>{note}</p>}

			<Flex className="admin-redesign-screen__confirm-actions" justify="flex-end">
				<FlexItem>
					<Button variant="tertiary" onClick={closeModal} disabled={isBusy}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
				<FlexItem>
					<Button
						variant="primary"
						isDestructive={isDestructive}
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
