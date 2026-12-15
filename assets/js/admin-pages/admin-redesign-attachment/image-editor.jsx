/**
 * The image editor, in the place of the preview: crop, rotate, flip, zoom and scale.
 *
 * `@wordpress/image-editor` draws the canvas, as it does for the Site Icon's crop. Saving is not
 * the REST `/edit` route, which writes the result to a new attachment: this is the file's own
 * screen, and editing it here edits it, as the classic editor does. So the edit goes to core's
 * own `image-editor` handler, which writes it over the attachment's files and keeps the original
 * for Restore. The canvas's edit is turned into that handler's history: a flip, a rotation and a
 * crop in pixels, applied in that order.
 *
 * Rotation is in quarter turns only. The handler takes any angle, but the crop it applies next
 * is measured against the rotated image, whose size for any other angle is the server's to work
 * out; a quarter turn just swaps the sides.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import {
	Button,
	Dropdown,
	DropdownMenu,
	MenuGroup,
	MenuItemsChoice,
	Notice,
	__experimentalNumberControl as NumberControl,
} from '@wordpress/components';
import { decodeEntities } from '@wordpress/html-entities';
import {
	aspectRatio as aspectRatioIcon,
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
import '@wordpress/image-editor/build-style/style.css';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';

/** Zoom per click, as the Site Icon's crop does it. */
const ZOOM_FACTOR = 1.2;

/**
 * Send one request to core's image editor handler.
 *
 * @param {object} config The page config.
 * @param {object} fields What to do: `do`, and its own fields.
 * @returns {Promise<object>} The handler's answer.
 */
export async function imageEditorRequest(config, fields) {
	const body = new FormData();

	body.append('action', 'image-editor');
	body.append('_ajax_nonce', config.imageEditor.nonce);
	body.append('postid', String(config.id));
	body.append('context', 'edit-attachment');
	Object.entries(fields).forEach(([key, value]) => body.append(key, String(value)));

	const fallback = __('The image could not be saved.', 'admin-redesign-exploration');
	let json;

	try {
		const response = await fetch(config.ajaxUrl, { method: 'POST', body, credentials: 'same-origin' });
		json = await response.json();
	} catch {
		throw new Error(fallback);
	}

	// `save` answers with the message itself; `scale` and `restore` wrap it with the old form.
	const message = json?.data?.message ?? json?.data;

	if (!json?.success || message?.error) {
		throw new Error(message?.error ? decodeEntities(message.error) : fallback);
	}

	return message;
}

/**
 * The canvas's edit as the handler's history.
 *
 * @param {object} edit  From `getImageEdit()`.
 * @param {object} image The loaded image's natural size.
 * @returns {Array<object>} History.
 */
function toHistory(edit, { naturalWidth, naturalHeight }) {
	let isTurned = false;

	return mapImageEdit(edit, {
		// The handler's axis 1 turns the image upside down, and 2 mirrors it.
		flip: ({ horizontal, vertical }) => ({ f: (vertical ? 1 : 0) | (horizontal ? 2 : 0) }),
		// Clockwise here, counter-clockwise there.
		rotation: (angle) => {
			isTurned = angle % 180 !== 0;
			return { r: -angle };
		},
		crop: ({ x, y, width, height }) => {
			const w = isTurned ? naturalHeight : naturalWidth;
			const h = isTurned ? naturalWidth : naturalHeight;

			// `r: 1` says the numbers are the image's own pixels, not the classic preview's.
			return {
				c: {
					x: Math.round(x * w),
					y: Math.round(y * h),
					w: Math.round(width * w),
					h: Math.round(height * h),
					r: 1,
				},
			};
		},
	});
}

/**
 * Scale the saved image down, as the classic editor's "Scale image" does.
 *
 * @param {object}   props          Component props.
 * @param {number}   props.width    The image's width.
 * @param {number}   props.height   The image's height.
 * @param {boolean}  props.disabled Whether it can be used now.
 * @param {Function} props.onScale  Called with the new width and height.
 * @returns {object} The control.
 */
function ScaleControl({ width, height, disabled, onScale }) {
	const [size, setSize] = useState({ width, height });
	const ratio = width / height;
	const isValid =
		size.width > 0 && size.height > 0 && size.width <= width && size.height <= height;
	const isSame = size.width === width && size.height === height;

	return (
		<Dropdown
			popoverProps={{ placement: 'top' }}
			renderToggle={({ isOpen, onToggle }) => (
				<Button
					size="compact"
					variant="tertiary"
					onClick={onToggle}
					aria-expanded={isOpen}
					disabled={disabled}
					accessibleWhenDisabled
				>
					{__('Scale', 'admin-redesign-exploration')}
				</Button>
			)}
			renderContent={({ onClose }) => (
				<form
					className="admin-redesign-attachment__scale"
					onSubmit={(event) => {
						event.preventDefault();
						if (isValid && !isSame) {
							onClose();
							onScale(size);
						}
					}}
				>
					<p>
						{sprintf(
							/* translators: 1: width in pixels, 2: height in pixels. */
							__('Original size: %1$s × %2$s px. An image can be made smaller, not larger.', 'admin-redesign-exploration'),
							width,
							height,
						)}
					</p>
					<div className="admin-redesign-attachment__scale-fields">
						<NumberControl
							__next40pxDefaultSize
							label={__('Width', 'admin-redesign-exploration')}
							min={1}
							max={width}
							value={size.width}
							onChange={(value) => {
								const next = Number(value) || 0;
								setSize({ width: next, height: Math.round(next / ratio) });
							}}
						/>
						<NumberControl
							__next40pxDefaultSize
							label={__('Height', 'admin-redesign-exploration')}
							min={1}
							max={height}
							value={size.height}
							onChange={(value) => {
								const next = Number(value) || 0;
								setSize({ width: Math.round(next * ratio), height: next });
							}}
						/>
					</div>
					<Button
						variant="primary"
						type="submit"
						disabled={!isValid || isSame}
						accessibleWhenDisabled
					>
						{__('Scale image', 'admin-redesign-exploration')}
					</Button>
				</form>
			)}
		/>
	);
}

/**
 * @param {object}   props            Component props.
 * @param {object}   props.config     The page config.
 * @param {object}   props.attachment The attachment's REST record.
 * @param {string}   props.subtitle   What the page header says under the title.
 * @param {Function} props.onCancel   Leave without saving.
 * @param {Function} props.onSaved    Called with a message once the file has changed.
 * @returns {object} The editor, as the left panel's page.
 */
export default function ImageEditor({ config, attachment, subtitle, onCancel, onSaved }) {
	const [state, setState] = useState(() => createImageEditorState());
	const controller = useImageEditor({ state, onChange: setState });
	const [ratio, setRatio] = useState('free');
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState('');

	const output = getOutputSize(state);
	const { width = 0, height = 0 } = attachment.media_details ?? {};
	const isLocked = isSaving;

	const run = async (fields, message) => {
		setIsSaving(true);
		setError('');

		try {
			await imageEditorRequest(config, fields);
			onSaved(message);
		} catch (requestError) {
			setError(requestError.message);
			setIsSaving(false);
		}
	};

	const save = () => {
		const edit = getImageEdit(state);

		if (!edit || !state.image) {
			return;
		}

		const history = toHistory(edit, state.image);

		if (!history.length) {
			onCancel();
			return;
		}

		run(
			{ do: 'save', target: 'all', history: JSON.stringify(history) },
			__('Image saved.', 'admin-redesign-exploration'),
		);
	};

	const ratios = [
		{ value: 'free', label: __('Free', 'admin-redesign-exploration') },
		{ value: 'original', label: __('Original', 'admin-redesign-exploration') },
		{ value: '1', label: __('Square', 'admin-redesign-exploration') },
		{ value: String(16 / 9), label: '16:9' },
		{ value: String(4 / 3), label: '4:3' },
		{ value: String(3 / 2), label: '3:2' },
		{ value: String(9 / 16), label: '9:16' },
	];

	const chooseRatio = (value) => {
		setRatio(value);

		if (value === 'free') {
			controller.setAspectRatio(undefined);
		} else if (value === 'original') {
			const { naturalWidth = width, naturalHeight = height } = state.image ?? {};
			controller.setAspectRatio(naturalWidth / naturalHeight);
		} else {
			controller.setAspectRatio(Number(value));
		}
	};

	const { flip, zoom } = controller.state;
	const zoomBy = (factor) =>
		controller.setZoom(Math.min(controller.maxZoom, Math.max(controller.minZoom, zoom * factor)));
	const tool = (icon, label, onClick, extra = {}) => (
		<Button
			size="compact"
			icon={icon}
			label={label}
			showTooltip
			disabled={isLocked}
			accessibleWhenDisabled
			onClick={onClick}
			{...extra}
		/>
	);

	const canvas = (
		<div className="admin-redesign-attachment__canvas">
			<ImageEditorCanvas
				src={attachment.source_url}
				controller={controller}
				showGrid="interactive"
				focusOnMount
				disabled={isLocked}
				onImageError={() =>
					setError(__('This image could not be loaded for editing.', 'admin-redesign-exploration'))
				}
			/>
			{!!error && (
				<Notice status="error" isDismissible={false} className="admin-redesign-attachment__canvas-notice">
					{error}
				</Notice>
			)}
		</div>
	);

	const tools = (
		<div className="admin-redesign-attachment__tools">
			<div className="admin-redesign-attachment__tools-start">
				<Button variant="tertiary" onClick={onCancel} disabled={isSaving} accessibleWhenDisabled>
					{__('Cancel', 'admin-redesign-exploration')}
				</Button>
				<Button
					variant="tertiary"
					onClick={() => {
						controller.reset();
						setRatio('free');
					}}
					disabled={isLocked || !controller.isDirty}
					accessibleWhenDisabled
				>
					{__('Reset', 'admin-redesign-exploration')}
				</Button>
			</div>
			<div className="admin-redesign-attachment__tools-center">
				{tool(rotateLeft, __('Rotate 90° counter-clockwise', 'admin-redesign-exploration'), () =>
					controller.snapRotate90(-1),
				)}
				{tool(rotateRight, __('Rotate 90° clockwise', 'admin-redesign-exploration'), () =>
					controller.snapRotate90(1),
				)}
				{tool(flipHorizontal, __('Flip horizontal', 'admin-redesign-exploration'), () => controller.toggleFlip('horizontal'), {
					isPressed: flip.horizontal,
				})}
				{tool(flipVertical, __('Flip vertical', 'admin-redesign-exploration'), () => controller.toggleFlip('vertical'), {
					isPressed: flip.vertical,
				})}
				<span className="admin-redesign-attachment__divider" aria-hidden="true" />
				<DropdownMenu
					icon={aspectRatioIcon}
					label={__('Aspect ratio', 'admin-redesign-exploration')}
					toggleProps={{ size: 'compact', disabled: isLocked, accessibleWhenDisabled: true, showTooltip: true }}
					popoverProps={{ placement: 'top' }}
				>
					{({ onClose }) => (
						<MenuGroup label={__('Aspect ratio', 'admin-redesign-exploration')}>
							<MenuItemsChoice
								choices={ratios}
								value={ratio}
								onSelect={(value) => {
									chooseRatio(value);
									onClose();
								}}
							/>
						</MenuGroup>
					)}
				</DropdownMenu>
				{tool(plus, __('Zoom in', 'admin-redesign-exploration'), () => zoomBy(ZOOM_FACTOR), {
					disabled: isLocked || zoom >= controller.maxZoom,
				})}
				{tool(lineSolid, __('Zoom out', 'admin-redesign-exploration'), () => zoomBy(1 / ZOOM_FACTOR), {
					disabled: isLocked || zoom <= controller.minZoom,
				})}
				<span className="admin-redesign-attachment__divider" aria-hidden="true" />
				{width > 0 && height > 0 && (
					<ScaleControl
						width={width}
						height={height}
						disabled={isLocked || controller.isDirty}
						onScale={(size) =>
							run(
								{ do: 'scale', fwidth: size.width, fheight: size.height },
								__('Image scaled.', 'admin-redesign-exploration'),
							)
						}
					/>
				)}
			</div>
			<div className="admin-redesign-attachment__tools-end">
				{!!output && (
					<span className="admin-redesign-attachment__size" aria-live="polite">
						{sprintf(
							/* translators: 1: width in pixels, 2: height in pixels. */
							__('%1$s × %2$s px', 'admin-redesign-exploration'),
							Math.round(output.width),
							Math.round(output.height),
						)}
					</span>
				)}
				<Button
					variant="primary"
					onClick={save}
					isBusy={isSaving}
					disabled={isLocked || !output || !controller.isDirty}
					accessibleWhenDisabled
				>
					{__('Save', 'admin-redesign-exploration')}
				</Button>
			</div>
		</div>
	);

	return (
		<AdminPageLayout
			title={__('Edit image', 'admin-redesign-exploration')}
			subtitle={subtitle}
			contentClassName="admin-redesign-boot-content--flush"
			footer={tools}
		>
			{canvas}
		</AdminPageLayout>
	);
}
