/**
 * The Site Icon's crop step: a square crop on the image just picked.
 *
 * `@wordpress/image-editor` draws the canvas, the same one core's new media editor is built on,
 * with the crop locked to 1:1. Saving goes to core's `/wp/v2/media/{id}/edit`, which writes the
 * crop to a new attachment and leaves the original alone, as the classic cropper does.
 *
 * The layout follows that media editor modal: the canvas on a light grey ground across the full
 * width, and one bar below it with back and reset on the left, the media editor's own rotate, flip
 * and zoom buttons in the middle, and the output size and the primary action on the right. The
 * aspect ratio is not offered: a Site Icon is square.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Button, Notice } from '@wordpress/components';
import {
	arrowLeft,
	flipHorizontal,
	flipVertical,
	lineSolid,
	plus,
	rotateLeft,
	rotateRight,
} from '@wordpress/icons';
import {
	ImageEditorCanvas,
	createImageEditorState,
	getImageEdit,
	getOutputSize,
	mapImageEdit,
	useImageEditor,
} from '@wordpress/image-editor';

import { PickerFooter, PickerHeader } from '../admin-redesign-media/picker-frame';
import '@wordpress/image-editor/build-style/style.css';

/**
 * Zoom per click, as the media editor does it: a factor rather than a step, so each click is the
 * same amount of zoom at any level.
 */
const ZOOM_FACTOR = 1.2;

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
 * @param {string}   props.title      The modal's title.
 * @param {object}   props.attachment The picked attachment's REST record.
 * @param {number}   props.size       The icon's size in pixels.
 * @param {Function} props.onBack     Go back to the library.
 * @param {Function} props.onCropped  Called with the attachment to use: the crop, or the original.
 * @param {Function} props.onClose    Close the modal.
 * @returns {object} The crop step.
 */
export default function SiteIconCropper({ title, attachment, size, onBack, onCropped, onClose }) {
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

	const { flip, zoom } = controller.state;
	const zoomBy = (factor) =>
		controller.setZoom(Math.min(controller.maxZoom, Math.max(controller.minZoom, zoom * factor)));

	const tools = (
		<>
			<Button
				size="compact"
				icon={rotateLeft}
				label={__('Rotate 90° counter-clockwise', 'admin-redesign-exploration')}
				showTooltip
				disabled={isSaving}
				accessibleWhenDisabled
				onClick={() => controller.snapRotate90(-1)}
			/>
			<Button
				size="compact"
				icon={rotateRight}
				label={__('Rotate 90° clockwise', 'admin-redesign-exploration')}
				showTooltip
				disabled={isSaving}
				accessibleWhenDisabled
				onClick={() => controller.snapRotate90(1)}
			/>
			<Button
				size="compact"
				icon={flipHorizontal}
				label={__('Flip horizontal', 'admin-redesign-exploration')}
				showTooltip
				isPressed={flip.horizontal}
				disabled={isSaving}
				accessibleWhenDisabled
				onClick={() => controller.toggleFlip('horizontal')}
			/>
			<Button
				size="compact"
				icon={flipVertical}
				label={__('Flip vertical', 'admin-redesign-exploration')}
				showTooltip
				isPressed={flip.vertical}
				disabled={isSaving}
				accessibleWhenDisabled
				onClick={() => controller.toggleFlip('vertical')}
			/>
			<span className="admin-redesign-site-icon-cropper__divider" aria-hidden="true" />
			<Button
				size="compact"
				icon={plus}
				label={__('Zoom in', 'admin-redesign-exploration')}
				showTooltip
				disabled={isSaving || zoom >= controller.maxZoom}
				accessibleWhenDisabled
				onClick={() => zoomBy(ZOOM_FACTOR)}
			/>
			<Button
				size="compact"
				icon={lineSolid}
				label={__('Zoom out', 'admin-redesign-exploration')}
				showTooltip
				disabled={isSaving || zoom <= controller.minZoom}
				accessibleWhenDisabled
				onClick={() => zoomBy(1 / ZOOM_FACTOR)}
			/>
		</>
	);

	return (
		<div className="admin-redesign-media-picker admin-redesign-site-icon-cropper">
			<PickerHeader title={title} onClose={onClose} />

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

			<PickerFooter
				start={
					<>
						<Button
							variant="tertiary"
							icon={arrowLeft}
							onClick={onBack}
							disabled={isSaving}
							accessibleWhenDisabled
						>
							{__('Back', 'admin-redesign-exploration')}
						</Button>
						<Button
							variant="tertiary"
							onClick={() => controller.reset()}
							disabled={isSaving || !controller.isDirty}
							accessibleWhenDisabled
						>
							{__('Reset', 'admin-redesign-exploration')}
						</Button>
					</>
				}
				center={tools}
				end={
					<>
						{side > 0 && (
							<span
								className={`admin-redesign-site-icon-cropper__size${isSmall ? ' is-small' : ''}`}
								aria-live="polite"
							>
								{isSmall
									? sprintf(
											/* translators: 1: crop size in pixels. 2: recommended size in pixels. */
											__(
												'%1$s × %1$s px, under the %2$s px a Site Icon should be',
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
						<Button
							variant="primary"
							onClick={save}
							isBusy={isSaving}
							disabled={isSaving || !output}
							accessibleWhenDisabled
						>
							{__('Crop and use', 'admin-redesign-exploration')}
						</Button>
					</>
				}
			/>
		</div>
	);
}
