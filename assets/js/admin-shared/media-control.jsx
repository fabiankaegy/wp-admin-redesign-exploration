/**
 * The form control for a meta field that holds an attachment ID.
 *
 * A thumbnail with Select / Replace / Remove, backed by wp-admin's own media frame. The value
 * written is still just the attachment ID — that is what the meta holds and what the field endpoint
 * addresses — but nobody has to know the ID to change the picture.
 *
 * `wp.media` rather than a picker of our own: it is the uploader every other admin screen uses, so
 * it already does upload, library browsing, search and alt text, and an editor already knows it.
 * DataViews ships no media control to configure — its `media` field type is explicitly
 * `Edit: null` — so a custom control is the only route, not a preference.
 *
 * The frame is a classic script, not an importable package. It is on the page because the screen's
 * own `enqueue_extra_assets()` asked for it, and only where the object actually has an attachment
 * field, so this resolves it at render time and degrades to an explanation if it is missing.
 *
 * Shared by the post list's quick edit and the term screens' form — the control is about an
 * attachment ID, and an attachment ID is the same thing whichever object holds it.
 */

import { __ } from '@wordpress/i18n';
import { useState, useRef, useCallback, useEffect } from '@wordpress/element';
import { BaseControl, Button, Flex, FlexItem } from '@wordpress/components';

import { metaMedia } from './meta-fields';

/**
 * The smallest useful URL out of an attachment as the media frame reports it.
 *
 * The frame's JSON is not the REST shape — sizes are an object of `{ url, width, height }` keyed by
 * size name — so this cannot reuse the row's resolver. Thumbnail first because the control renders
 * at 64px; `url` is the original and only a fallback, since an unsized upload has no thumbnail.
 *
 * @param {object} attachment Attachment JSON from the media frame.
 * @returns {string} Image URL, or an empty string.
 */
export function frameThumbnail(attachment) {
	const sizes = attachment?.sizes ?? {};

	return sizes.thumbnail?.url ?? sizes.medium?.url ?? attachment?.url ?? '';
}

/**
 * Build the control for one attachment field.
 *
 * A factory rather than a component, because the initial preview comes from the ROW and DataForm
 * only hands a control the draft. The row already carries the resolved image (`metaMedia`), so the
 * form opens showing the current picture instead of an empty box and a number.
 *
 * @param {object} entry Meta entry from the config payload.
 * @param {object} item  The row being edited.
 * @returns {Function} A DataForm `Edit` component.
 */
export default function buildMediaControl(entry, item) {
	const initialUrl = metaMedia(item, entry.fieldId)?.url ?? '';

	return function MediaControl({ data, field, onChange, hideLabelFromVision }) {
		const attachmentId = parseInt(field.getValue({ item: data }), 10) || 0;

		const [preview, setPreview] = useState(initialUrl);
		const frameRef = useRef(null);

		/*
		 * The frame outlives the render that created it, so its `select` handler cannot close over
		 * `field`/`onChange` directly — DataForm hands down a fresh `onChange` on every render, and
		 * a captured one writes into a draft that has since been replaced.
		 */
		const latestRef = useRef({ data, field, onChange });

		useEffect(() => {
			latestRef.current = { data, field, onChange };
		});

		const mediaFrame = typeof window.wp?.media === 'function' ? window.wp.media : null;
		const noticeId = `${field.id}__media-unavailable`;

		const openFrame = useCallback(() => {
			if (!mediaFrame) {
				return;
			}

			/*
			 * Created once and reused. A fresh frame per click leaks the previous one's listeners
			 * and drops the current selection, so the modal opens on nothing the second time.
			 */
			if (!frameRef.current) {
				frameRef.current = mediaFrame({
					title: __('Choose an image', 'admin-redesign-exploration'),
					button: { text: __('Use this image', 'admin-redesign-exploration') },
					library: { type: 'image' },
					multiple: false,
				});

				frameRef.current.on('select', () => {
					const attachment = frameRef.current.state().get('selection').first();

					if (!attachment) {
						return;
					}

					const json = attachment.toJSON();
					const { data: draft, field: current, onChange: change } = latestRef.current;

					setPreview(frameThumbnail(json));
					change(current.setValue({ item: draft, value: json.id }));
				});
			}

			frameRef.current.open();
		}, [mediaFrame]);

		const onRemove = useCallback(() => {
			setPreview('');
			/*
			 * `0`, not an empty string. It is what the column already treats as "no image" — the
			 * server's resolver returns nothing for it and the cell draws its placeholder — and an
			 * empty string in an integer-typed meta is a value core would have to coerce anyway.
			 */
			onChange(field.setValue({ item: data, value: 0 }));
		}, [data, field, onChange]);

		const hasImage = attachmentId > 0;

		return (
			<BaseControl
				__nextHasNoMarginBottom
				id={`${field.id}__media-control`}
				label={field.label}
				hideLabelFromVision={hideLabelFromVision}
				help={field.description || undefined}
			>
				<Flex align="center" gap={3} justify="flex-start">
					<FlexItem>
						{hasImage && preview ? (
							<img
								className="admin-redesign__media-preview"
								src={preview}
								// Decorative: the control's own label names the field, and the
								// attachment's alt text describes the image for the page it ends up
								// on, not for a 64px thumbnail beside a button.
								alt=""
								width={64}
								height={64}
							/>
						) : (
							<span
								className="admin-redesign__media-preview is-empty"
								aria-hidden="true"
							/>
						)}
					</FlexItem>
					<FlexItem>
						<Flex gap={2} justify="flex-start">
							<FlexItem>
								<Button
									variant="secondary"
									size="compact"
									onClick={openFrame}
									disabled={!mediaFrame}
									accessibleWhenDisabled
									aria-describedby={mediaFrame ? undefined : noticeId}
								>
									{hasImage
										? __('Replace image', 'admin-redesign-exploration')
										: __('Select image', 'admin-redesign-exploration')}
								</Button>
							</FlexItem>
							{hasImage && (
								<FlexItem>
									<Button
										variant="tertiary"
										size="compact"
										isDestructive
										onClick={onRemove}
									>
										{__('Remove', 'admin-redesign-exploration')}
									</Button>
								</FlexItem>
							)}
						</Flex>
					</FlexItem>
				</Flex>
				{!mediaFrame && (
					<p className="admin-redesign__media-notice" id={noticeId}>
						{__(
							'The media library did not load on this screen, so this image cannot be changed. Reload the page and try again.',
							'admin-redesign-exploration',
						)}
					</p>
				)}
			</BaseControl>
		);
	};
}
