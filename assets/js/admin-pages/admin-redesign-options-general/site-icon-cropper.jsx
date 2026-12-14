/**
 * The Site Icon's crop step: a square crop on the image just picked.
 *
 * `@wordpress/image-editor` draws the canvas, the same one core's new media editor is built on,
 * with the crop locked to 1:1. Saving goes to core's `/wp/v2/media/{id}/edit`, which writes the
 * crop to a new attachment and leaves the original alone, as the classic cropper does.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Button, Notice } from '@wordpress/components';
import {
	ImageEditorCanvas,
	createImageEditorState,
	getImageEdit,
	getOutputSize,
	mapImageEdit,
	useImageEditor,
} from '@wordpress/image-editor';

import '@wordpress/image-editor/build-style/style.css';

/**
 * The image editor's edit as `/edit` modifiers, in the order the server applies them.
 *
 * @param {object} edit From `getImageEdit()`.
 * @returns {Array<object>} Modifiers.
 */
const toModifiers = (edit) =>
	mapImageEdit(edit, {
		flip: (flip) => ({ type: 'flip', args: { flip } }),
		rotation: (angle) => ({ type: 'rotate', args: { angle } }),
		crop: ({ x, y, width, height }) => ({
			type: 'crop',
			args: {
				left: x * 100,
				top: y * 100,
				width: width * 100,
				height: height * 100,
			},
		}),
	});

/**
 * @param {object}   props            Component props.
 * @param {object}   props.attachment The picked attachment's REST record.
 * @param {number}   props.size       The icon's size in pixels.
 * @param {Function} props.onBack     Go back to the library.
 * @param {Function} props.onCropped  Called with the attachment to use: the crop, or the original.
 * @returns {object} The crop step.
 */
export default function SiteIconCropper({ attachment, size, onBack, onCropped }) {
	const [state, setState] = useState(() => createImageEditorState({ aspectRatio: 1 }));
	const controller = useImageEditor({ state, onChange: setState });
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState('');

	const output = getOutputSize(state);
	const side = output ? Math.round(Math.min(output.width, output.height)) : 0;
	const isSmall = side > 0 && side < size;

	const save = async () => {
		const edit = getImageEdit(state);
		const modifiers = edit ? toModifiers(edit) : [];

		// The whole image is already the square: nothing to crop.
		if (!modifiers.length) {
			onCropped(attachment);
			return;
		}

		setIsSaving(true);
		setError('');

		try {
			const cropped = await apiFetch({
				path: `/wp/v2/media/${attachment.id}/edit`,
				method: 'POST',
				data: { src: attachment.source_url, modifiers },
			});

			onCropped(cropped);
		} catch (requestError) {
			setError(
				requestError?.message ||
					__('The image could not be cropped.', 'admin-redesign-exploration'),
			);
			setIsSaving(false);
		}
	};

	return (
		<div className="admin-redesign-site-icon-cropper">
			<div className="admin-redesign-site-icon-cropper__canvas">
				<ImageEditorCanvas
					src={attachment.source_url}
					controller={controller}
					showGrid="interactive"
					focusOnMount
					disabled={isSaving}
				/>
			</div>

			{error && (
				<Notice status="error" isDismissible={false}>
					{error}
				</Notice>
			)}

			<div className="admin-redesign-media-picker__footer">
				<div className="admin-redesign-media-picker__footer-start">
					<Button variant="tertiary" onClick={onBack} disabled={isSaving}>
						{__('Back to the library', 'admin-redesign-exploration')}
					</Button>
					{side > 0 && (
						<span className={`admin-redesign-site-icon-cropper__size${isSmall ? ' is-small' : ''}`}>
							{isSmall
								? sprintf(
										/* translators: 1: crop size in pixels. 2: recommended size in pixels. */
										__(
											'%1$s × %1$s px: smaller than the %2$s px a Site Icon should be.',
											'admin-redesign-exploration',
										),
										side,
										size,
									)
								: sprintf(
										/* translators: %s: crop size in pixels. */
										__('%1$s × %1$s px', 'admin-redesign-exploration'),
										side,
									)}
						</span>
					)}
				</div>
				<div className="admin-redesign-media-picker__footer-end">
					<Button
						variant="primary"
						onClick={save}
						isBusy={isSaving}
						disabled={isSaving || !output}
						accessibleWhenDisabled
					>
						{__('Crop and use', 'admin-redesign-exploration')}
					</Button>
				</div>
			</div>
		</div>
	);
}
