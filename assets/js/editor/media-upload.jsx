/**
 * The boot Media Library as the editor's media modal.
 *
 * Blocks never open wp-admin's Backbone frame themselves: they render `MediaUpload` from
 * `@wordpress/block-editor`, an empty placeholder that `editor.MediaUpload` fills. Core fills it
 * with the Backbone frame (or, behind its experiment flag, its own DataViews modal). This filter
 * runs after core's and fills it with the same picker the Site Icon uses, so the Image, Gallery,
 * Cover, Video, Audio, File, Media & Text and Site Logo blocks, Replace, and the featured image all
 * open it.
 *
 * `onSelect` gets the shape the Backbone frame hands back (`url`, `alt`, `caption`, `title`), built
 * from the REST record the way core's own modal builds it (`transformAttachment` in
 * `@wordpress/media-utils`), so every caller written for the old frame keeps working.
 */

import { __ } from '@wordpress/i18n';
import { addFilter } from '@wordpress/hooks';
import { useCallback, useState } from '@wordpress/element';
import { Modal } from '@wordpress/components';

import MediaPicker from '../admin-pages/admin-redesign-media/media-picker';
import { CONFIG, kindOf } from '../admin-pages/admin-redesign-media/config';

const KINDS = new Set(CONFIG.kinds.map(({ value }) => value));

/**
 * The picker's kinds for `allowedTypes`, which mixes kinds (`image`) and MIME types
 * (`image/png`). A MIME type stands for its whole kind: the picker narrows by kind. Empty, for any
 * file, when nothing is given or something given has no kind.
 *
 * @param {string[]|string} [allowedTypes] What the block accepts.
 * @returns {string[]} Kinds.
 */
function toKinds(allowedTypes) {
	const types = [].concat(allowedTypes ?? []);
	const kinds = types.map((type) => (type.includes('/') ? kindOf(type) : type));

	if (!kinds.length || kinds.some((kind) => !KINDS.has(kind))) {
		return [];
	}

	return [...new Set(kinds)];
}

/**
 * A REST attachment in the shape the Backbone frame hands its callers.
 *
 * Core's own modal stops at `url`, `alt`, `caption` and `title`. Callers read more than that: the
 * Gallery checks `type` is `image` (REST says `attachment`) and warns about every file otherwise,
 * and some blocks read a size's URL from `sizes`. So those come across too.
 *
 * @param {object} record REST attachment record.
 * @returns {object} Media object.
 */
function toMedia(record) {
	// eslint-disable-next-line camelcase, no-unused-vars
	const { alt_text, source_url, ...rest } = record;
	const [type = '', subtype = ''] = (record.mime_type ?? '').split('/');
	const { width, height, sizes = {} } = record.media_details ?? {};

	return {
		...rest,
		alt: alt_text ?? '',
		caption: record.caption?.raw ?? '',
		title: record.title?.raw ?? record.title?.rendered ?? '',
		url: source_url,
		type,
		subtype,
		mime: record.mime_type,
		sizes: {
			...Object.fromEntries(
				Object.entries(sizes).map(([name, size]) => [
					name,
					{ url: size.source_url, width: size.width, height: size.height },
				]),
			),
			full: { url: source_url, width, height },
		},
	};
}

/**
 * `MediaUpload`'s API: `render( { open } )` draws the control, and the picker opens in a modal.
 *
 * @param {object}   props                Component props.
 * @param {string[]} [props.allowedTypes] Kinds or MIME types the caller accepts.
 * @param {boolean|string} [props.multiple] Several files, as for a gallery. `'add'` counts too.
 * @param {*}        [props.value]        The current file's ID, or the files' IDs.
 * @param {string}   [props.title]        The modal's title.
 * @param {Function} props.onSelect       Called with a media object, or an array of them.
 * @param {Function} [props.onClose]      Called when the modal closes.
 * @param {Function} props.render         Draws the control that opens the modal.
 * @returns {object} The control and, while open, the modal.
 */
function MediaUpload({ allowedTypes, multiple, value, title, onSelect, onClose, render }) {
	const [isOpen, setIsOpen] = useState(false);
	const isMultiple = !!multiple;
	const modalTitle = title || __('Select or Upload Media', 'admin-redesign-exploration');

	const open = useCallback(() => setIsOpen(true), []);
	const close = useCallback(() => {
		setIsOpen(false);
		onClose?.();
	}, [onClose]);

	const select = useCallback(
		(picked) => {
			onSelect(isMultiple ? picked.map(toMedia) : toMedia(picked));
			close();
		},
		[isMultiple, onSelect, close],
	);

	/*
	 * One file starts selected, so the current one is there to keep or swap. Not a gallery's: the
	 * gallery adds what comes back to what it has, and unticking an image here would not take it
	 * out, so the picker starts empty and picks what to add.
	 */
	const initialId = isMultiple ? undefined : Number(value?.id ?? value) || undefined;

	return (
		<>
			{render({ open })}
			{isOpen && (
				<Modal
					title={modalTitle}
					size="fill"
					className="admin-redesign-media-picker-modal"
					onRequestClose={close}
					// The picker draws its own header (see `picker-frame.jsx`).
					__experimentalHideHeader
					// A stray click on the backdrop should not throw away an upload.
					shouldCloseOnClickOutside={false}
				>
					<MediaPicker
						title={modalTitle}
						kinds={toKinds(allowedTypes)}
						multiple={isMultiple}
						initialId={initialId}
						onSelect={select}
						onClose={close}
					/>
				</Modal>
			)}
		</>
	);
}

// After core's own filter (priority 10), whichever of its two modals that one chose.
addFilter('editor.MediaUpload', 'admin-redesign/media-upload', () => MediaUpload, 20);
