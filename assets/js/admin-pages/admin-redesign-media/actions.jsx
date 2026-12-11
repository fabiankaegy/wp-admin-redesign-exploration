/**
 * The Media screen's actions.
 *
 * Copy URL and download are here because they are what people open the library for most often
 * after picking a file, and the classic screen hides both inside the attachment's details. Edit
 * opens core's own attachment screen, which is where the image editor lives.
 *
 * Core's registered attachment actions are added after these, so an action another plugin registers
 * shows up. Its trash and restore actions are left out: an attachment is not trashed unless the
 * site defines `MEDIA_TRASH`, and this screen lists the library, not its trash. Deleting is
 * permanent, as it is on the classic screen, so it asks first.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { dispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { applyFilters } from '@wordpress/hooks';
import { copy, download, external, pencil, trash } from '@wordpress/icons';

import ConfirmModal from '../../admin-shared/confirm-modal';
import { formatNumber } from '../../admin-shared/format-number';
import { CONFIG, getEditUrl } from './config';
import { titleOf } from './fields';
import { isUpload } from './use-uploads';

/**
 * Core actions this screen replaces or has no use for.
 */
const SKIPPED_CORE_ACTIONS = [
	'move-to-trash',
	'restore',
	'permanently-delete',
	'delete-post',
	'reset-post',
	// The title is a field in the details panel, one click closer than a rename modal.
	'rename-post',
];

/**
 * Put a file's URL on the clipboard, and say so.
 *
 * @param {object}   item          Attachment.
 * @param {Function} notifySuccess Success snackbar dispatcher.
 * @param {Function} notifyError   Error snackbar dispatcher.
 */
export async function copyUrl(item, notifySuccess, notifyError) {
	try {
		await navigator.clipboard.writeText(item.source_url);
		notifySuccess(__('File URL copied to the clipboard.', 'admin-redesign-exploration'));
	} catch {
		notifyError(__('The URL could not be copied.', 'admin-redesign-exploration'));
	}
}

/**
 * The delete action, which the details panel also offers as a button.
 *
 * @param {object}   options               Options.
 * @param {Function} options.onRefresh     Re-read the collection.
 * @param {Function} options.notifySuccess Success snackbar dispatcher.
 * @param {Function} options.notifyError   Error snackbar dispatcher.
 * @returns {object} Action.
 */
export function getDeleteAction({ onRefresh, notifySuccess, notifyError }) {
	return {
		id: 'delete-permanently',
		label: __('Delete permanently', 'admin-redesign-exploration'),
		icon: trash,
		isDestructive: true,
		supportsBulk: true,
		modalHeader: __('Delete permanently', 'admin-redesign-exploration'),
		isEligible: (item) => !isUpload(item) && item?.permissions?.delete !== false,
		RenderModal: (props) => (
			<ConfirmModal
				{...props}
				onRefresh={onRefresh}
				notifySuccess={notifySuccess}
				notifyError={notifyError}
				prompt={(items) =>
					items.length === 1
						? sprintf(
								/* translators: %s: file title. */
								__('Delete “%s”?', 'admin-redesign-exploration'),
								titleOf(items[0]),
							)
						: sprintf(
								/* translators: %s: number of files. */
								_n(
									'Delete %s file?',
									'Delete %s files?',
									items.length,
									'admin-redesign-exploration',
								),
								formatNumber(items.length),
							)
				}
				note={__(
					'The file is removed from the server and from everywhere it is used. This cannot be undone.',
					'admin-redesign-exploration',
				)}
				confirmLabel={__('Delete permanently', 'admin-redesign-exploration')}
				isDestructive
				perform={(item) =>
					dispatch(coreStore).deleteEntityRecord(
						'postType',
						'attachment',
						item.id,
						{ force: true },
						{ throwOnError: true },
					)
				}
				successMessage={(count) =>
					sprintf(
						/* translators: %s: number of files. */
						_n(
							'%s file deleted.',
							'%s files deleted.',
							count,
							'admin-redesign-exploration',
						),
						formatNumber(count),
					)
				}
				failureMessage={(count, firstError) =>
					firstError ||
					sprintf(
						/* translators: %s: number of files. */
						_n(
							'%s file could not be deleted.',
							'%s files could not be deleted.',
							count,
							'admin-redesign-exploration',
						),
						formatNumber(count),
					)
				}
			/>
		),
	};
}

/**
 * Every action the screen offers on a row.
 *
 * @param {object}   options               Options.
 * @param {Array}    options.coreActions   Core's registered attachment actions.
 * @param {Function} options.onRefresh     Re-read the collection.
 * @param {Function} options.notifySuccess Success snackbar dispatcher.
 * @param {Function} options.notifyError   Error snackbar dispatcher.
 * @returns {Array<object>} Actions.
 */
export default function getActions({ coreActions = [], onRefresh, notifySuccess, notifyError }) {
	const isAttachment = (item) => !isUpload(item);

	const actions = [
		{
			id: 'copy-url',
			label: __('Copy URL', 'admin-redesign-exploration'),
			icon: copy,
			isPrimary: true,
			supportsBulk: false,
			isEligible: (item) => isAttachment(item) && !!item?.source_url && !!navigator.clipboard,
			callback: ([item]) => copyUrl(item, notifySuccess, notifyError),
		},
		{
			id: 'download',
			label: __('Download', 'admin-redesign-exploration'),
			icon: download,
			supportsBulk: false,
			isEligible: (item) => isAttachment(item) && !!item?.source_url,
			callback: ([item]) => {
				// `download` is ignored for a cross-origin URL (media on a CDN), where the browser
				// shows the file instead; a new tab keeps that from replacing the library.
				const link = Object.assign(document.createElement('a'), {
					href: item.source_url,
					download: '',
					target: '_blank',
					rel: 'noopener',
				});

				link.click();
			},
		},
		{
			id: 'edit',
			label: __('Edit', 'admin-redesign-exploration'),
			icon: pencil,
			supportsBulk: false,
			isEligible: (item) => isAttachment(item) && item?.permissions?.update !== false,
			callback: ([item]) => window.location.assign(getEditUrl(item.id)),
		},
	];

	coreActions
		.filter((action) => !SKIPPED_CORE_ACTIONS.includes(action.id))
		.filter((action) => !action.context || action.context === 'list')
		.forEach((action) => {
			const done = (items, inner) => {
				inner?.(items);
				onRefresh?.();
			};
			const shared = {
				...action,
				isPrimary: false,
				icon: action.id === 'view-post' ? external : action.icon,
				isEligible: (item) => isAttachment(item) && (action.isEligible?.(item) ?? true),
			};

			if (action.RenderModal) {
				const RenderModal = action.RenderModal;

				actions.push({
					...shared,
					RenderModal: (props) => (
						<RenderModal
							{...props}
							onActionPerformed={(items) => done(items, props.onActionPerformed)}
						/>
					),
				});
				return;
			}

			actions.push({
				...shared,
				callback: (items, args) =>
					action.callback(items, {
						...args,
						onActionPerformed: (performed) => done(performed, args?.onActionPerformed),
					}),
			});
		});

	actions.push(getDeleteAction({ onRefresh, notifySuccess, notifyError }));

	/**
	 * Filters the Media screen's row actions.
	 *
	 * @param {Array<object>} actions Actions.
	 * @param {object}        context `{ config }`.
	 */
	return applyFilters('adminRedesign.mediaActions', actions, { config: CONFIG });
}
