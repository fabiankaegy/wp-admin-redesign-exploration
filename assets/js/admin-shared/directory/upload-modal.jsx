/**
 * Upload a plugin or a theme as a .zip file.
 *
 * Core's own form: the same field and nonce, posted to `update.php?action=upload-plugin` or
 * `upload-theme`. What follows is core's screen, which unpacks the file, asks before replacing
 * what is already installed, and asks for filesystem credentials on a host that needs them.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Button, Modal } from '@wordpress/components';
import { Icon, upload } from '@wordpress/icons';

import './directory.css';

/**
 * @param {object}   props           Component props.
 * @param {object}   props.config    `{ action, nonce }` of core's form.
 * @param {string}   props.field     The name core's handler reads the file from.
 * @param {string}   props.title     The modal's title.
 * @param {string}   props.help      What the form is for.
 * @param {string}   props.fileLabel The file input's accessible name.
 * @param {Function} props.onClose   Close the modal.
 * @returns {object} The modal.
 */
const UploadModal = ({ config, field, title, help, fileLabel, onClose }) => {
	const [fileName, setFileName] = useState('');
	const [isOver, setIsOver] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);

	return (
		<Modal title={title} onRequestClose={onClose} size="medium">
			<form
				className="admin-redesign-directory-upload"
				method="post"
				encType="multipart/form-data"
				action={config.action}
				onSubmit={() => setIsSubmitting(true)}
			>
				<input type="hidden" name="_wpnonce" value={config.nonce} />
				<p className="admin-redesign-directory-upload__help">
					{help}
				</p>
				{/* The file input covers the whole area, so a click or a drop anywhere in it is the browser's own. */}
				<label
					className="admin-redesign-directory-upload__drop"
					data-over={isOver || undefined}
					data-chosen={!!fileName || undefined}
					onDragEnter={() => setIsOver(true)}
					onDragLeave={() => setIsOver(false)}
					onDrop={() => setIsOver(false)}
				>
					<Icon icon={upload} size={32} />
					<span className="admin-redesign-directory-upload__prompt">
						{fileName ||
							__('Drop a .zip file here, or click to choose one', 'admin-redesign-exploration')}
					</span>
					{!!fileName && (
						<span className="admin-redesign-directory-upload__hint">
							{__('Click to choose a different file', 'admin-redesign-exploration')}
						</span>
					)}
					<input
						type="file"
						name={field}
						accept=".zip"
						required
						aria-label={fileLabel}
						onChange={(event) => setFileName(event.target.files?.[0]?.name ?? '')}
					/>
				</label>
				<div className="admin-redesign-directory-upload__actions">
					<Button variant="tertiary" onClick={onClose} disabled={isSubmitting}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
					<Button
						variant="primary"
						type="submit"
						isBusy={isSubmitting}
						disabled={!fileName || isSubmitting}
						accessibleWhenDisabled
						aria-label={
							fileName
								? sprintf(
										/* translators: %s: file name. */
										__('Install %s', 'admin-redesign-exploration'),
										fileName,
									)
								: undefined
						}
					>
						{isSubmitting ? __('Uploading…', 'admin-redesign-exploration') : __('Install', 'admin-redesign-exploration')}
					</Button>
				</div>
			</form>
		</Modal>
	);
};

export default UploadModal;
