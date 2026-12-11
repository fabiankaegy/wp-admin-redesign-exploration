/**
 * DataViews actions for a term screen.
 *
 * What the classic term table offers on a row, and then some: edit it in the panel without leaving
 * the screen, open the full term editor, look at its archive, copy its link, delete it.
 *
 * Every write is capability-gated twice: once here, so an actor is never offered a button that would
 * 403, and once by core's term endpoint, which is the check that actually matters.
 *
 * There is no trash. Terms have none — core's REST controller refuses a delete without
 * `force=true` and says so — so the confirmation is the only thing standing between a click and a
 * permanent deletion, and it says what it means.
 */

import { __ } from '@wordpress/i18n';
import { applyFilters } from '@wordpress/hooks';
import {
	external,
	link as linkIcon,
	page as pageIcon,
	pencil as editIcon,
	trash as trashIcon,
} from '@wordpress/icons';

import { CONFIG, canDelete, canEdit, getEditUrl } from './config';
import DeleteModal from './delete-modal';

/**
 * Build the action list.
 *
 * @param {object}   props                Builder props.
 * @param {Function} props.onRefresh      Re-read the current page after a mutation.
 * @param {Function} props.notifySuccess  Success snackbar dispatcher.
 * @param {Function} props.notifyError    Error snackbar dispatcher.
 * @param {Function} [props.onQuickEdit]  Open the edit panel on a row.
 * @param {boolean}  [props.isSplitForm] Whether the form is already on screen beside the list.
 * @returns {Array} DataViews actions.
 */
export default function getActions({
	onRefresh,
	notifySuccess,
	notifyError,
	onQuickEdit,
	isSplitForm = false,
}) {
	// Row-level rather than taxonomy-level: `get_edit_term_link()` returns null when the actor cannot
	// edit THAT term, so an empty `editUrl` is the per-row permission signal.
	const canEditItem = (item) => canEdit() && !!item?.editUrl;

	const actions = [
		{
			id: 'quick-edit',
			label: __('Edit', 'admin-redesign-exploration'),
			icon: editIcon,
			isPrimary: true,
			supportsBulk: false,
			/*
			 * Absent in the split layout, where the form is already beside the list and selecting a
			 * row is what points it at that row. An "Edit" button whose whole effect is to select
			 * the thing the actor just clicked is a button that says nothing, and in a 380px column
			 * it says nothing loudly.
			 */
			isEligible: (item) => !isSplitForm && !!onQuickEdit && canEditItem(item),
			callback: ([item]) => onQuickEdit?.(item),
		},
		{
			id: 'edit-full',
			label: __('Open term editor', 'admin-redesign-exploration'),
			icon: pageIcon,
			supportsBulk: false,
			isEligible: canEditItem,
			callback: ([item]) => {
				// The same URL the name cell links to, way-back arg included — see
				// `config.js`'s `getEditUrl()`.
				const url = getEditUrl(item);

				if (url) {
					window.location.assign(url);
				}
			},
		},
		{
			id: 'view',
			label: __('View archive', 'admin-redesign-exploration'),
			icon: external,
			isPrimary: true,
			supportsBulk: false,
			// Empty for a taxonomy that is not publicly queryable, which is the honest signal that
			// there is no archive to open.
			isEligible: (item) => !!item?.viewUrl,
			callback: ([item]) => {
				window.open(item.viewUrl, '_blank', 'noopener,noreferrer');
			},
		},
		{
			id: 'copy-link',
			label: __('Copy link', 'admin-redesign-exploration'),
			icon: linkIcon,
			supportsBulk: false,
			// The Clipboard API needs a secure context, so a plain-HTTP admin does not get an action
			// that silently does nothing.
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
			id: 'delete',
			label: __('Delete', 'admin-redesign-exploration'),
			icon: trashIcon,
			supportsBulk: true,
			/*
			 * The default term is excluded because `wp_delete_term()` refuses it: a taxonomy keeps
			 * one term it will not let go of (`default_category`, or `default_term_{taxonomy}` for a
			 * taxonomy registered with one), and offering a delete that returns false without
			 * explaining itself is worse than not offering it.
			 */
			isEligible: (item) => canDelete() && !!item?.id && item?.isDefault !== true,
			modalHeader: __('Delete term', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<DeleteModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
				/>
			),
		},
	];

	/**
	 * The term screen's DataViews actions.
	 *
	 * @param {Array}  actions Action definitions.
	 * @param {object} context `{ taxonomy, config }`.
	 */
	return applyFilters('adminRedesign.termActions', actions, {
		taxonomy: CONFIG.taxonomy,
		config: CONFIG,
	});
}
