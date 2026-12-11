/**
 * Delete-confirmation modal for a saved filter set.
 *
 * A modal rather than an inline confirm because the shelf lives in a Popover: a confirm
 * rendered inside it would be dismissed by the same outside-click that is trying to reach
 * the confirm button. The shelf's `onFocusOutside` handler knows to leave the popover open
 * while this modal is on screen.
 */

import { Button, Flex, FlexItem, Modal } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

/**
 * Delete-confirmation modal.
 *
 * @param {object}   props            Component props.
 * @param {string}   props.name       The set's name.
 * @param {Function} props.onConfirm  Confirm handler.
 * @param {Function} props.onCancel   Cancel handler.
 * @returns {object} The modal element.
 */
const DeleteSavedFilterModal = ({ name, onConfirm, onCancel }) => (
	<Modal title={__('Delete saved filter', 'admin-redesign-exploration')} onRequestClose={onCancel} size="small">
		<p>
			{name
				? sprintf(
						/* translators: %s: saved filter name. */
						__('Delete “%s”? This cannot be undone.', 'admin-redesign-exploration'),
						name,
					)
				: __('Delete this saved filter? This cannot be undone.', 'admin-redesign-exploration')}
		</p>
		<Flex justify="flex-end">
			<FlexItem>
				<Button variant="tertiary" onClick={onCancel}>
					{__('Cancel', 'admin-redesign-exploration')}
				</Button>
			</FlexItem>
			<FlexItem>
				<Button variant="primary" isDestructive onClick={onConfirm}>
					{__('Delete', 'admin-redesign-exploration')}
				</Button>
			</FlexItem>
		</Flex>
	</Modal>
);

export default DeleteSavedFilterModal;
