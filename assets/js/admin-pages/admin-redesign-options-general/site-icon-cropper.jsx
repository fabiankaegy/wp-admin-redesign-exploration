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
import { useEffect, useRef, useState } from '@wordpress/element';
import { useDispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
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

/** What core's `/edit` route can write; it refuses any other type with a 400. */
const EDITABLE_TYPES = [
	'image/jpeg',
	'image/png',
	'image/gif',
	'image/webp',
	'image/avif',
	'image/heic',
];

/**
 * Why core would refuse to crop this attachment, said before any work goes into the crop.
 *
 * @param {object} attachment The attachment's REST record, with the library's `permissions`.
 * @returns {string} The reason, or empty when it can be cropped.
 */
const whyNotCroppable = (attachment) => {
	if (attachment.permissions?.update === false) {
		return __(
			'You can’t crop this image, because you can’t edit it. Go back and choose one of your own, or upload one.',
			'admin-redesign-exploration',
		);
	}
	if (!EDITABLE_TYPES.includes(attachment.mime_type)) {
		return __(
			'This type of image can’t be cropped. Go back and choose a JPEG, PNG, GIF, WebP, AVIF or HEIC image.',
			'admin-redesign-exploration',
		);
	}
	return '';
};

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
	const { invalidateResolutionForStoreSelector } = useDispatch(coreStore);

	// Closing the modal mid-save cancels the step: a crop that lands afterwards must not set the
	// icon, or close a picker opened since. The server still makes the attachment.
	const isMounted = useRef(true);
	useEffect(() => {
		isMounted.current = true;
		return () => {
			isMounted.current = false;
		};
	}, []);

	const output = getOutputSize(state);
	const side = output ? Math.round(Math.min(output.width, output.height)) : 0;
	const isSmall = side > 0 && side < size;
	const blocked = whyNotCroppable(attachment);
	// Nothing to adjust when it cannot be saved; Back stays.
	const isLocked = isSaving || !!blocked;

	const save = async () => {
		const edit = getImageEdit(state);

		// No image loaded (still loading, or it failed): nothing to judge the crop against.
		if (!edit) {
			return;
		}

		const modifiers = toModifiers(edit);
		const { naturalWidth = 0, naturalHeight = 0 } = state.image ?? {};

		if (!modifiers.length) {
			// The whole image is already the square: nothing to crop.
			if (naturalWidth === naturalHeight) {
				onCropped(attachment);
				return;
			}

			/*
			 * Nearly square, such as 2000 × 1999: the editor reads a crop that close to the whole
			 * image as no crop at all, so ask for the centred square outright.
			 */
			const side = Math.min(naturalWidth, naturalHeight);
			modifiers.push({
				type: 'crop',
				args: {
					left: ((naturalWidth - side) / 2 / naturalWidth) * 100,
					top: ((naturalHeight - side) / 2 / naturalHeight) * 100,
					width: (side / naturalWidth) * 100,
					height: (side / naturalHeight) * 100,
				},
			});
		}

		setIsSaving(true);
		setError('');

		try {
			const cropped = await apiFetch({
				path: `/wp/v2/media/${attachment.id}/edit`,
				method: 'POST',
				data: { src: attachment.source_url, modifiers },
			});

			// A new attachment: every cached library batch is now out of date.
			invalidateResolutionForStoreSelector('getEntityRecords');

			if (isMounted.current) {
				onCropped(cropped);
			}
		} catch (requestError) {
			if (!isMounted.current) {
				return;
			}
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
				disabled={isLocked}
				accessibleWhenDisabled
				onClick={() => controller.snapRotate90(-1)}
			/>
			<Button
				size="compact"
				icon={rotateRight}
				label={__('Rotate 90° clockwise', 'admin-redesign-exploration')}
				showTooltip
				disabled={isLocked}
				accessibleWhenDisabled
				onClick={() => controller.snapRotate90(1)}
			/>
			<Button
				size="compact"
				icon={flipHorizontal}
				label={__('Flip horizontal', 'admin-redesign-exploration')}
				showTooltip
				isPressed={flip.horizontal}
				disabled={isLocked}
				accessibleWhenDisabled
				onClick={() => controller.toggleFlip('horizontal')}
			/>
			<Button
				size="compact"
				icon={flipVertical}
				label={__('Flip vertical', 'admin-redesign-exploration')}
				showTooltip
				isPressed={flip.vertical}
				disabled={isLocked}
				accessibleWhenDisabled
				onClick={() => controller.toggleFlip('vertical')}
			/>
			<span className="admin-redesign-site-icon-cropper__divider" aria-hidden="true" />
			<Button
				size="compact"
				icon={plus}
				label={__('Zoom in', 'admin-redesign-exploration')}
				showTooltip
				disabled={isLocked || zoom >= controller.maxZoom}
				accessibleWhenDisabled
				onClick={() => zoomBy(ZOOM_FACTOR)}
			/>
			<Button
				size="compact"
				icon={lineSolid}
				label={__('Zoom out', 'admin-redesign-exploration')}
				showTooltip
				disabled={isLocked || zoom <= controller.minZoom}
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
					disabled={isLocked}
					onImageError={() =>
						setError(
							__(
								'This image could not be loaded for cropping. Go back and choose another.',
								'admin-redesign-exploration',
							),
						)
					}
				/>
			</div>

			{(error || blocked) && (
				<Notice status={error ? 'error' : 'warning'} isDismissible={false}>
					{error || blocked}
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
							disabled={isLocked || !controller.isDirty}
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
							disabled={isLocked || !output}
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
