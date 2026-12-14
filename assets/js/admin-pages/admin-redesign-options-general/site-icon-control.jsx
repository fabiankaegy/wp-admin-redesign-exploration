/**
 * Site Icon for the General form.
 *
 * The classic screen draws this field in PHP and wires it with `site-icon.js`: wp-admin's media
 * frame with a library step and a square cropper, then a hidden `site_icon` input. That script
 * binds to its own markup, so the boot page needs a control of its own. It opens the same frame
 * with the same two states, so picking, uploading and cropping behave exactly as they do on the
 * classic screen, and writes the attachment ID into `site_icon` on the `root/site` entity.
 *
 * Core's `MediaEdit` (the Site Editor's version of this control) is a private API of
 * `@wordpress/media-utils`, so it is not an option here. See `admin-shared/media-control.jsx`
 * for the same reasoning on meta fields.
 */

import { __, sprintf } from '@wordpress/i18n';
import { createInterpolateElement, useCallback, useEffect, useRef, useState } from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import { BaseControl, Button } from '@wordpress/components';

import './site-icon-control.css';

/**
 * The crop rectangle `site-icon.js` starts from: the largest centred square.
 *
 * @param {object} attachment Backbone attachment model.
 * @param {number} size       Target size in pixels.
 * @returns {object} imgAreaSelect options.
 */
function cropOptions(attachment, size) {
	const width = attachment.get('width');
	const height = attachment.get('height');
	const side = Math.min(width, height);
	const x1 = (width - side) / 2;
	const y1 = (height - side) / 2;

	return {
		aspectRatio: '1:1',
		handles: true,
		keys: true,
		instance: true,
		persistent: true,
		imageWidth: width,
		imageHeight: height,
		minWidth: Math.min(size, side),
		minHeight: Math.min(size, side),
		x1,
		y1,
		x2: x1 + side,
		y2: y1 + side,
	};
}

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
		const latestRef = useRef({ data, field, onChange });

		useEffect(() => {
			latestRef.current = { data, field, onChange };
		});

		// Once the icon changes in this session the server's URL is stale; ask core-data.
		const mediaUrl = useSelect(
			(select) => {
				if (!iconId || picked?.id === iconId) {
					return null;
				}
				return select('core').getMedia(iconId, { context: 'view' })?.source_url ?? null;
			},
			[iconId, picked],
		);

		let preview = '';
		if (iconId) {
			preview = picked?.id === iconId ? picked.url : mediaUrl || config.url || '';
		}

		const media = window.wp?.media;
		const canOpen = typeof media === 'function' && !!media.controller?.SiteIconCropper;

		const commit = useCallback((attachment) => {
			const { data: draft, field: current, onChange: change } = latestRef.current;
			setPicked({ id: attachment.id, url: attachment.url });
			change(current.setValue({ item: draft, value: attachment.id }));
		}, []);

		const openFrame = useCallback(() => {
			if (!canOpen) {
				return;
			}

			// A fresh frame each time, as `site-icon.js` does: the cropper state keeps the last image.
			const frame = media({
				button: { text: __('Set as Site Icon', 'admin-redesign-exploration'), close: false },
				states: [
					new media.controller.Library({
						title: __('Choose a Site Icon', 'admin-redesign-exploration'),
						library: media.query({ type: 'image' }),
						date: false,
						suggestedWidth: size,
						suggestedHeight: size,
					}),
					new media.controller.SiteIconCropper({
						control: { params: { width: size, height: size } },
						imgSelectOptions: (attachment) => cropOptions(attachment, size),
					}),
				],
			});

			frame.on('cropped', (attachment) => {
				commit(attachment);
				frame.close();
			});

			frame.on('select', () => {
				const attachment = frame.state().get('selection').first();

				if (!attachment) {
					return;
				}

				// Already exactly square at the right size: no crop needed.
				if (attachment.get('width') === size && attachment.get('height') === size) {
					commit(attachment.toJSON());
					frame.close();
				} else {
					frame.setState('cropper');
				}
			});

			frame.open();
		}, [canOpen, media, commit]);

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
								onClick={openFrame}
								disabled={!canOpen}
								accessibleWhenDisabled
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
			</BaseControl>
		);
	};
}
