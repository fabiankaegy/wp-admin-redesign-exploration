/**
 * Site Icon for the General form.
 *
 * The classic screen draws this field in PHP and wires it to wp-admin's Backbone media frame. Here
 * the button opens the boot Media Library instead, as a picker in a modal (`MediaPicker`), locked
 * to images. A pick that is not already a square of the icon's size goes on to a crop step in the
 * same modal, and the result is written as the attachment ID into `site_icon` on the
 * `root/site` entity.
 */

import { __, sprintf } from '@wordpress/i18n';
import {
	Suspense,
	createInterpolateElement,
	lazy,
	useCallback,
	useState,
} from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import { BaseControl, Button, Modal, Spinner } from '@wordpress/components';

import { PickerHeader } from '../admin-redesign-media/picker-frame';
import './site-icon-control.css';

const IMAGE_KINDS = ['image'];

/**
 * The smallest square size of an attachment that still covers the 64px preview on a 2x screen:
 * WordPress's own thumbnail, which is a square crop. The original only when there is none, since a
 * cropped icon can be thousands of pixels across.
 *
 * @param {object} attachment REST attachment record.
 * @returns {string} Image URL.
 */
const previewUrl = (attachment) =>
	attachment?.media_details?.sizes?.thumbnail?.source_url ?? attachment?.source_url ?? '';

/*
 * The picker and the cropper are most of the library and an image editor, and the form needs
 * neither until the button is pressed. They load on first use, and a hover or focus on the button
 * starts that early.
 */
const loadPicker = () => import('../admin-redesign-media/media-picker');
const loadCropper = () => import('./site-icon-cropper');
const preload = () => {
	loadPicker();
	loadCropper();
};
const MediaPicker = lazy(loadPicker);
const SiteIconCropper = lazy(loadCropper);

/**
 * Build the control. A factory, so the first preview can come from the server config instead
 * of a media request.
 *
 * @param {object} config `{ canEdit, size, url }` from the screen config.
 * @returns {Function} A DataForm `Edit` component.
 */
export default function buildSiteIconControl(config = {}) {
	const size = Number(config.size) || 512;

	return function SiteIconControl({ data, field, onChange, hideLabelFromVision }) {
		const iconId = parseInt(field.getValue({ item: data }), 10) || 0;
		const [picked, setPicked] = useState(null);
		// `null` while closed, then `{ step: 'library', initialId? }` or `{ step: 'crop', attachment }`.
		const [modal, setModal] = useState(null);

		// Once the icon changes in this session the server's URL is stale; ask core-data.
		const mediaUrl = useSelect(
			(select) => {
				if (!iconId || picked?.id === iconId) {
					return null;
				}
				return previewUrl(select('core').getMedia(iconId, { context: 'view' })) || null;
			},
			[iconId, picked],
		);

		let preview = '';
		if (iconId) {
			preview = picked?.id === iconId ? picked.url : mediaUrl || config.url || '';
		}

		const commit = useCallback(
			(attachment) => {
				setModal(null);
				setPicked({ id: attachment.id, url: previewUrl(attachment) });
				onChange(field.setValue({ item: data, value: attachment.id }));
			},
			[data, field, onChange],
		);

		const onSelect = useCallback(
			(attachment) => {
				const { width, height } = attachment.media_details ?? {};

				// Already exactly square at the right size: no crop needed.
				if (width === size && height === size) {
					commit(attachment);
				} else {
					setModal({ step: 'crop', attachment });
				}
			},
			[commit],
		);

		const close = useCallback(() => setModal(null), []);
		const modalTitle =
			modal?.step === 'crop'
				? __('Crop the Site Icon', 'admin-redesign-exploration')
				: __('Choose a Site Icon', 'admin-redesign-exploration');

		const onRemove = useCallback(() => {
			setPicked(null);
			onChange(field.setValue({ item: data, value: 0 }));
		}, [data, field, onChange]);

		const help = createInterpolateElement(
			sprintf(
				/* translators: 1: icon width in pixels. 2: icon height in pixels. */
				__(
					'Shown in browser tabs, bookmark bars and the WordPress mobile apps. Use a square image of at least <strong>%1$s by %2$s</strong> pixels.',
					'admin-redesign-exploration',
				),
				size,
				size,
			),
			{ strong: <strong /> },
		);

		return (
			<BaseControl
				__nextHasNoMarginBottom
				id={`${field.id}__site-icon`}
				label={field.label}
				hideLabelFromVision={hideLabelFromVision}
				help={help}
			>
				<div className="admin-redesign-site-icon">
					<div className="admin-redesign-site-icon__previews" aria-hidden="true">
						<span className={`admin-redesign-site-icon__app${preview ? '' : ' is-empty'}`}>
							{preview && <img src={preview} alt="" />}
						</span>
						<span className="admin-redesign-site-icon__tab">
							<span className={`admin-redesign-site-icon__favicon${preview ? '' : ' is-empty'}`}>
								{preview && <img src={preview} alt="" />}
							</span>
							<span className="admin-redesign-site-icon__title">{data.title}</span>
						</span>
					</div>
					{config.canEdit !== false && (
						<div className="admin-redesign-site-icon__actions">
							<Button
								variant="secondary"
								size="compact"
								onClick={() => setModal({ step: 'library' })}
								onPointerEnter={preload}
								onFocus={preload}
							>
								{iconId
									? __('Change Site Icon', 'admin-redesign-exploration')
									: __('Choose a Site Icon', 'admin-redesign-exploration')}
							</Button>
							{iconId > 0 && (
								<Button variant="tertiary" size="compact" isDestructive onClick={onRemove}>
									{__('Remove Site Icon', 'admin-redesign-exploration')}
								</Button>
							)}
						</div>
					)}
				</div>

				{modal && (
					<Modal
						title={modalTitle}
						size="fill"
						className="admin-redesign-media-picker-modal"
						onRequestClose={close}
						// The picker and the cropper draw their own header (see `picker-frame.jsx`): the
						// upload action belongs beside the close button, and it lives in the picker.
						// The title stays the dialog's accessible name.
						__experimentalHideHeader
						// A stray click on the backdrop should not throw away an upload or a crop.
						shouldCloseOnClickOutside={false}
					>
						<Suspense
							fallback={
								<div className="admin-redesign-media-picker">
									<PickerHeader title={modalTitle} onClose={close} />
									<div className="admin-redesign-media-picker--status">
										<Spinner />
									</div>
								</div>
							}
						>
							{modal.step === 'crop' ? (
								<SiteIconCropper
									title={modalTitle}
									attachment={modal.attachment}
									size={size}
									onBack={() => setModal({ step: 'library', initialId: modal.attachment.id })}
									onCropped={commit}
									onClose={close}
								/>
							) : (
								<MediaPicker
									title={modalTitle}
									kinds={IMAGE_KINDS}
									selectLabel={__('Set as Site Icon', 'admin-redesign-exploration')}
									initialId={modal.initialId ?? iconId}
									onSelect={onSelect}
									onClose={close}
								/>
							)}
						</Suspense>
					</Modal>
				)}
			</BaseControl>
		);
	};
}
