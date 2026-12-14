/**
 * The header and footer every step of a media picker modal shares.
 *
 * Gutenberg's media modal design (WordPress/gutenberg#73085) puts the upload action in the
 * modal's header, beside the close button, and keeps a footer with a count on the left and the one
 * primary action on the right. The modal's own header cannot hold the picker's upload button,
 * because the upload queue lives inside the picker, so the caller hides that header
 * (`__experimentalHideHeader`, which keeps the title as the dialog's accessible name) and each step
 * draws this one instead.
 */

import { __ } from '@wordpress/i18n';
import { Button } from '@wordpress/components';
import { close as closeIcon } from '@wordpress/icons';

/**
 * @param {object}   props          Component props.
 * @param {string}   props.title    The step's title.
 * @param {object}   [props.children] Actions drawn before the close button.
 * @param {Function} props.onClose  Close the modal.
 * @returns {object} The header.
 */
export function PickerHeader({ title, children, onClose }) {
	return (
		<div className="admin-redesign-media-picker__header">
			<h1 className="admin-redesign-media-picker__title">{title}</h1>
			<div className="admin-redesign-media-picker__header-actions">
				{children}
				<Button
					icon={closeIcon}
					label={__('Close', 'admin-redesign-exploration')}
					onClick={onClose}
				/>
			</div>
		</div>
	);
}

/**
 * @param {object} props        Component props.
 * @param {object} props.start  What sits on the left: a count, the upload status, back.
 * @param {object} [props.center] Tools between the two ends, such as the cropper's.
 * @param {object} props.end    What sits on the right: the primary action.
 * @returns {object} The footer.
 */
export function PickerFooter({ start, center, end }) {
	return (
		<div className="admin-redesign-media-picker__footer">
			<div className="admin-redesign-media-picker__footer-start">{start}</div>
			{center && <div className="admin-redesign-media-picker__footer-center">{center}</div>}
			<div className="admin-redesign-media-picker__footer-end">{end}</div>
		</div>
	);
}
