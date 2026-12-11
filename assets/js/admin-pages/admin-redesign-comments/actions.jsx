/**
 * Comments: moderation, editing in place, and the links plugins add to rows.
 *
 * Every status change goes through `/wp/v2/comments` with core's own status names, so it runs
 * the same functions as the classic links (`wp_set_comment_status()`, `wp_spam_comment()`,
 * `wp_untrash_comment()`, …) and fires the same hooks.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Button, Flex, FlexItem, TextControl, TextareaControl } from '@wordpress/components';
import { check, close, pencil, seen, trash } from '@wordpress/icons';

import { performBulk } from '../../admin-shared/confirm-modal';
import { CONFIG, commentText } from './fields';

/**
 * Edit a comment in place: who wrote it and what it says.
 *
 * @param {object} props Modal props, plus the screen's dispatchers.
 * @returns {object} Modal content.
 */
const EditModal = ({ items, closeModal, onActionPerformed, saveEntityRecord, notifySuccess, notifyError }) => {
	const [comment] = items;
	const [values, setValues] = useState({
		author_name: comment.author_name ?? '',
		author_email: comment.author_email ?? '',
		author_url: comment.author_url ?? '',
		content: commentText(comment),
	});
	const [isBusy, setIsBusy] = useState(false);

	const set = (key) => (value) => setValues((current) => ({ ...current, [key]: value }));

	const onSave = async () => {
		setIsBusy(true);

		try {
			await saveEntityRecord('root', 'comment', { id: comment.id, ...values }, { throwOnError: true });
			notifySuccess(__('Comment updated.', 'admin-redesign-exploration'));
			onActionPerformed?.(items);
			closeModal();
		} catch (error) {
			notifyError(error?.message || __('The comment could not be updated.', 'admin-redesign-exploration'));
			setIsBusy(false);
		}
	};

	return (
		<div className="admin-redesign-screen__confirm admin-redesign-comments__edit">
			<TextControl __next40pxDefaultSize label={__('Name', 'admin-redesign-exploration')} value={values.author_name} onChange={set('author_name')} />
			<TextControl
				__next40pxDefaultSize
				type="email"
				label={__('Email', 'admin-redesign-exploration')}
				value={values.author_email}
				onChange={set('author_email')}
			/>
			<TextControl __next40pxDefaultSize type="url" label={__('URL', 'admin-redesign-exploration')} value={values.author_url} onChange={set('author_url')} />
			<TextareaControl label={__('Comment', 'admin-redesign-exploration')} rows={6} value={values.content} onChange={set('content')} />
			<Flex className="admin-redesign-screen__confirm-actions" justify="flex-end">
				<FlexItem>
					<Button variant="tertiary" onClick={closeModal} disabled={isBusy}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
				<FlexItem>
					<Button variant="primary" onClick={onSave} isBusy={isBusy} disabled={isBusy || !values.content.trim()} accessibleWhenDisabled>
						{__('Update comment', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
			</Flex>
		</div>
	);
};

/**
 * The actions.
 *
 * @param {object}   deps                    Screen dependencies.
 * @param {object}   deps.extras             Posts, plugin cells and row links, by comment id.
 * @param {Function} deps.saveEntityRecord   core-data dispatcher.
 * @param {Function} deps.deleteEntityRecord core-data dispatcher.
 * @param {Function} deps.notifySuccess      Snackbar.
 * @param {Function} deps.notifyError        Snackbar.
 * @param {Function} deps.onChanged          Called after comments change status or go away.
 * @returns {Array} DataViews actions.
 */
export default function getActions({ extras, saveEntityRecord, deleteEntityRecord, notifySuccess, notifyError, onChanged }) {
	/**
	 * A status change for one comment or several.
	 *
	 * @param {object}   args           Arguments.
	 * @param {string}   args.id        Action id.
	 * @param {string}   args.label     Action label.
	 * @param {object}   args.icon      Icon.
	 * @param {string}   args.status    Status to send.
	 * @param {string[]} args.from      Statuses it applies to.
	 * @param {Function} args.done      Success message for a count.
	 * @param {boolean}  args.isPrimary Whether it shows in the row.
	 * @returns {object} The action.
	 */
	const moderate = ({ id, label, icon, status, from, done, isPrimary = false }) => ({
		id,
		label,
		icon,
		isPrimary,
		supportsBulk: true,
		isEligible: (comment) => CONFIG.canModerate && from.includes(comment.status),
		callback: async (comments, { onActionPerformed } = {}) => {
			const { succeeded, failed, firstError } = await performBulk(comments, (comment) =>
				saveEntityRecord('root', 'comment', { id: comment.id, status }, { throwOnError: true }),
			);

			if (succeeded) {
				notifySuccess(done(succeeded));
			}

			if (failed) {
				notifyError(firstError || __('The comment could not be changed.', 'admin-redesign-exploration'));
			}

			onChanged();
			onActionPerformed?.(comments);
		},
	});


	const actions = [
		moderate({
			id: 'approve',
			label: __('Approve', 'admin-redesign-exploration'),
			icon: check,
			status: 'approve',
			from: ['hold'],
			isPrimary: true,
			done: (number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment approved.', '%d comments approved.', number, 'admin-redesign-exploration'),
					number,
				),
		}),
		moderate({
			id: 'unapprove',
			label: __('Unapprove', 'admin-redesign-exploration'),
			icon: close,
			status: 'hold',
			from: ['approved'],
			done: (number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment unapproved.', '%d comments unapproved.', number, 'admin-redesign-exploration'),
					number,
				),
		}),
		{
			id: 'edit',
			label: __('Edit', 'admin-redesign-exploration'),
			icon: pencil,
			isEligible: (comment) => comment.status !== 'trash',
			modalHeader: __('Edit comment', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<EditModal {...props} saveEntityRecord={saveEntityRecord} notifySuccess={notifySuccess} notifyError={notifyError} />
			),
		},
		{
			id: 'view',
			label: __('View', 'admin-redesign-exploration'),
			icon: seen,
			isEligible: (comment) => comment.status === 'approved' && !!extras[comment.id]?.link,
			callback: ([comment]) => {
				window.open(extras[comment.id].link, '_blank', 'noopener');
			},
		},
		moderate({
			id: 'spam',
			label: __('Mark as spam', 'admin-redesign-exploration'),
			status: 'spam',
			from: ['approved', 'hold'],
			done: (number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment marked as spam.', '%d comments marked as spam.', number, 'admin-redesign-exploration'),
					number,
				),
		}),
		moderate({
			id: 'unspam',
			label: __('Not spam', 'admin-redesign-exploration'),
			status: 'unspam',
			from: ['spam'],
			isPrimary: true,
			done: (number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment restored from the spam.', '%d comments restored from the spam.', number, 'admin-redesign-exploration'),
					number,
				),
		}),
		moderate({
			id: 'untrash',
			label: __('Restore', 'admin-redesign-exploration'),
			status: 'untrash',
			from: ['trash'],
			isPrimary: true,
			done: (number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment restored from the trash.', '%d comments restored from the trash.', number, 'admin-redesign-exploration'),
					number,
				),
		}),
	];

	// One action per link plugins add to rows, offered on the rows that have it.
	const links = new Map();
	Object.values(extras).forEach((extra) =>
		(extra.actions ?? []).forEach((link) => {
			if (!links.has(link.id)) {
				links.set(link.id, link.label);
			}
		}),
	);

	links.forEach((label, id) => {
		actions.push({
			id: `plugin-${id}`,
			label,
			isEligible: (comment) => (extras[comment.id]?.actions ?? []).some((link) => link.id === id),
			callback: ([comment]) => {
				const link = extras[comment.id]?.actions?.find((entry) => entry.id === id);

				if (link) {
					window.location.href = link.url;
				}
			},
		});
	});

	actions.push(
		moderate({
			id: 'trash',
			label: __('Move to trash', 'admin-redesign-exploration'),
			icon: trash,
			status: 'trash',
			from: ['approved', 'hold'],
			done: (number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment moved to the trash.', '%d comments moved to the trash.', number, 'admin-redesign-exploration'),
					number,
				),
		}),
		{
			id: 'delete',
			label: __('Delete permanently', 'admin-redesign-exploration'),
			icon: trash,
			isDestructive: true,
			supportsBulk: true,
			isEligible: (comment) => CONFIG.canModerate && ['spam', 'trash'].includes(comment.status),
			callback: async (comments, { onActionPerformed } = {}) => {
				const { succeeded, failed, firstError } = await performBulk(comments, (comment) =>
					deleteEntityRecord('root', 'comment', comment.id, { force: true }, { throwOnError: true }),
				);

				if (succeeded) {
					notifySuccess((number) =>
				sprintf(
					/* translators: %d: number of comments. */
					_n('%d comment permanently deleted.', '%d comments permanently deleted.', number, 'admin-redesign-exploration'),
					number,
				)(succeeded));
				}

				if (failed) {
					notifyError(firstError || __('The comment could not be deleted.', 'admin-redesign-exploration'));
				}

				onChanged();
				onActionPerformed?.(comments);
			},
		},
	);

	return actions;
}
