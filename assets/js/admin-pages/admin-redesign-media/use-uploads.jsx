/**
 * The upload queue.
 *
 * Files go through `@wordpress/upload-media`, the queue the block editor uploads with. On a page
 * the browser has cross-origin isolated it does the image work in the browser, with libvips as
 * WebAssembly: it scales the original down to the site's threshold, converts HEIC, generates every
 * registered image size, and sends the results, so the server stores files rather than decoding
 * them. Where the page is not isolated (anything but a recent Chromium), the same files go to the
 * server as they are and it does that work, as it always has.
 *
 * Either way the screen tracks each file itself, as an "upload": a small record with the file's
 * name, a local preview and a status. That is what lets a tile for the file appear in the grid the
 * moment it is dropped, instead of when the server has finished with it.
 */

import apiFetch from '@wordpress/api-fetch';
import { createBlobURL, revokeBlobURL } from '@wordpress/blob';
import { dispatch, select } from '@wordpress/data';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { transformAttachment, uploadMedia } from '@wordpress/media-utils';
import {
	MediaUploadProvider,
	detectClientSideMediaSupport,
	store as uploadStore,
} from '@wordpress/upload-media';

import { CONFIG } from './config';

const { clientSide, ...serverSettings } = CONFIG.upload;

/**
 * Whether this page can process media in the browser: the server isolated it, and the browser has
 * what the pipeline needs.
 */
export const isClientSideProcessing =
	!!clientSide && !!window.crossOriginIsolated && !!detectClientSideMediaSupport?.().supported;

/**
 * Append a value to a form body, spelling arrays and plain objects out as `key[name]` fields.
 *
 * One sideloaded file can stand for several image sizes, and that list arrives as an array.
 *
 * @param {FormData} body  The form body.
 * @param {string}   key   Field name.
 * @param {*}        value Field value.
 */
function appendFormData(body, key, value) {
	if (Array.isArray(value) || (value !== null && typeof value === 'object')) {
		Object.entries(value).forEach(([name, entry]) =>
			appendFormData(body, `${key}[${name}]`, entry),
		);
	} else if (value !== undefined && value !== null) {
		body.append(key, String(value));
	}
}

/**
 * Send one browser-generated image size to an attachment that already exists.
 *
 * The queue needs this as a setting and `@wordpress/media-utils` keeps its own copy private, so
 * this is the same request core's classic-screen glue makes.
 *
 * @param {object} args `{ file, attachmentId, additionalData, signal, onSuccess, onError }`.
 */
function mediaSideload({ file, attachmentId, additionalData = {}, signal, onSuccess, onError }) {
	const body = new FormData();

	body.append('file', file, file.name || file.type.replace('/', '.'));
	Object.entries(additionalData).forEach(([key, value]) => appendFormData(body, key, value));

	apiFetch({ path: `/wp/v2/media/${attachmentId}/sideload`, method: 'POST', body, signal })
		.then((subSize) => onSuccess?.(subSize))
		.catch((error) =>
			onError?.(error instanceof Error ? error : new Error(error?.message ?? String(error))),
		);
}

/**
 * Tell the server every size has arrived, so it writes the attachment's metadata.
 *
 * @param {number}   id       Attachment ID.
 * @param {object[]} subSizes The sizes sideloaded for it.
 * @returns {Promise<object|undefined>} The finished attachment.
 */
async function mediaFinalize(id, subSizes) {
	const response = await apiFetch({
		path: `/wp/v2/media/${id}/finalize`,
		method: 'POST',
		data: { sub_sizes: subSizes ?? [] },
	});

	return response ? transformAttachment(response) : undefined;
}

/**
 * Delete an attachment whose processing failed outright, so it is not left without metadata.
 *
 * @param {number} id Attachment ID.
 * @returns {Promise<unknown>} The request.
 */
const mediaDelete = (id) => apiFetch({ path: `/wp/v2/media/${id}?force=true`, method: 'DELETE' });

const QUEUE_SETTINGS = {
	...serverSettings,
	mediaUpload: uploadMedia,
	mediaSideload,
	mediaFinalize,
	mediaDelete,
};

/**
 * Configures the upload queue for the page. Renders nothing when the page uploads server-side.
 *
 * `useSubRegistry: false` puts the settings in the store `dispatch( uploadStore )` addresses,
 * rather than in a copy only the provider's children can reach.
 *
 * @param {object} props          Component props.
 * @param {object} props.children The page.
 * @returns {object} The provider.
 */
export function UploadQueueProvider({ children }) {
	if (!isClientSideProcessing) {
		return children;
	}

	return (
		<MediaUploadProvider settings={QUEUE_SETTINGS} useSubRegistry={false}>
			{children}
		</MediaUploadProvider>
	);
}

let nextId = 0;

/**
 * A readable message out of whatever an upload failed with.
 *
 * @param {*} error An `Error`, a REST error object or a bare string.
 * @returns {string} Message.
 */
function errorMessage(error) {
	if (typeof error === 'string' && error) {
		return error;
	}

	return error?.message || __('The file could not be uploaded.', 'admin-redesign-exploration');
}

/**
 * The files being uploaded, and a way to add more.
 *
 * An upload is `{ id, file, name, type, size, previewUrl, status, error, attachmentId, url }`, with
 * `status` one of `uploading`, `done` or `error`. A finished upload stays in the list until the
 * caller clears it, so the screen can keep its tile up until the real row has arrived to replace
 * it. `dismiss` drops one, cancelling it first if it is still in flight; `retry` sends a failed one
 * again.
 *
 * @param {object}   options            Options.
 * @param {Function} options.onUploaded Called with the attachment each time a file finishes.
 * @returns {{uploads: Array<object>, addFiles: Function, dismiss: Function, retry: Function, clearDone: Function}} The queue.
 */
export default function useUploads({ onUploaded } = {}) {
	const [uploads, setUploads] = useState([]);
	const onUploadedRef = useRef(onUploaded);
	onUploadedRef.current = onUploaded;

	// How to stop each upload that is in flight, by upload id.
	const stoppers = useRef(new Map());

	const patch = useCallback((id, changes) => {
		setUploads((current) =>
			current.map((upload) => (upload.id === id ? { ...upload, ...changes } : upload)),
		);
	}, []);

	const startUpload = useCallback(
		(id, file) => {
			const succeed = (attachment) => {
				// The server-side path reports a placeholder first; only an ID is a result.
				if (!attachment?.id) {
					return;
				}
				stoppers.current.delete(id);
				patch(id, {
					status: 'done',
					attachmentId: attachment.id,
					url: attachment.url || attachment.source_url || '',
				});
				onUploadedRef.current?.(attachment);
			};
			// The uploader prefixes its messages with the file name, which every place that
			// shows one already says.
			const fail = (error) => {
				stoppers.current.delete(id);
				patch(id, {
					status: 'error',
					error: errorMessage(error).replace(`${file.name}: `, ''),
				});
			};

			if (isClientSideProcessing) {
				const onSuccess = ([attachment]) => succeed(attachment);

				dispatch(uploadStore).addItems({ files: [file], onSuccess, onError: fail });

				// The queue hands back no id, but it keeps the callback on the item, which
				// identifies it even after a HEIC conversion has swapped the file.
				stoppers.current.set(id, () => {
					const item = select(uploadStore)
						.getItems()
						.find((entry) => entry.onSuccess === onSuccess);

					if (item) {
						// Silent: the actor asked for this, so it is not reported as a failure.
						dispatch(uploadStore).cancelItem(item.id, new Error('cancelled'), true);
					}
				});
				return;
			}

			const controller = new AbortController();

			stoppers.current.set(id, () => controller.abort());
			uploadMedia({
				filesList: [file],
				maxUploadFileSize: serverSettings.maxUploadFileSize,
				// Refused before it is sent, with the message core's uploader gives.
				wpAllowedMimeTypes: serverSettings.allowedMimeTypes,
				signal: controller.signal,
				onFileChange: ([attachment]) => succeed(attachment),
				// An aborted request rejects like any other; the upload it belonged to is
				// already gone from the list, so there is nothing to mark.
				onError: (error) => (controller.signal.aborted ? undefined : fail(error)),
			});
		},
		[patch],
	);

	const addFiles = useCallback(
		(fileList) => {
			const files = Array.from(fileList ?? []).filter((file) => file instanceof File);

			files.forEach((file) => {
				nextId += 1;
				const id = `upload-${nextId}`;

				setUploads((current) => [
					{
						id,
						file,
						name: file.name,
						type: file.type,
						size: file.size,
						// Only an image has a picture the browser can show before it is uploaded.
						previewUrl: file.type.startsWith('image/') ? createBlobURL(file) : '',
						status: 'uploading',
						error: '',
						attachmentId: 0,
						url: '',
					},
					...current,
				]);

				startUpload(id, file);
			});
		},
		[startUpload],
	);

	const remove = useCallback((predicate) => {
		setUploads((current) => {
			current.filter(predicate).forEach((upload) => {
				if (upload.previewUrl) {
					revokeBlobURL(upload.previewUrl);
				}
			});

			return current.filter((upload) => !predicate(upload));
		});
	}, []);

	// Drop one upload from the list. If it is still in flight, that is a cancel: the request or
	// the queue item is stopped first.
	const dismiss = useCallback(
		(id) => {
			stoppers.current.get(id)?.();
			stoppers.current.delete(id);
			remove((upload) => upload.id === id);
		},
		[remove],
	);

	// Send a failed file again, in place, keeping its tile and its position in the list.
	const uploadsRef = useRef(uploads);
	uploadsRef.current = uploads;

	const retry = useCallback(
		(id) => {
			const upload = uploadsRef.current.find((entry) => entry.id === id);

			if (upload?.status !== 'error') {
				return;
			}

			patch(id, { status: 'uploading', error: '' });
			startUpload(id, upload.file);
		},
		[patch, startUpload],
	);

	const clearDone = useCallback(() => remove((upload) => upload.status === 'done'), [remove]);

	/*
	 * Gone with the component, the queue's previews go too: nothing can show them any more. A file
	 * still in flight is not stopped. It was asked for, so it lands in the library; only the tile
	 * that stood in for it is lost (the media picker closing mid-upload, say).
	 */
	useEffect(
		() => () =>
			uploadsRef.current.forEach((upload) => upload.previewUrl && revokeBlobURL(upload.previewUrl)),
		[],
	);

	// Leaving while a file is in flight loses it, and with client-side processing it can also
	// leave an attachment whose sizes were never sent.
	const isUploading = uploads.some((upload) => upload.status === 'uploading');

	useEffect(() => {
		if (!isUploading) {
			return undefined;
		}

		const guard = (event) => event.preventDefault();

		window.addEventListener('beforeunload', guard);

		return () => window.removeEventListener('beforeunload', guard);
	}, [isUploading]);

	return useMemo(
		() => ({ uploads, addFiles, dismiss, retry, clearDone, isUploading }),
		[uploads, addFiles, dismiss, retry, clearDone, isUploading],
	);
}

/**
 * A row for an upload, shaped enough like an attachment for the grid and the table to draw it.
 *
 * @param {object} upload An upload.
 * @returns {object} Row.
 */
export function uploadToRow(upload) {
	return {
		id: upload.id,
		upload,
		title: { raw: upload.name, rendered: upload.name },
		mime_type: upload.type,
		source_url: upload.previewUrl,
		alt_text: '',
		media_details: {},
		author: CONFIG.currentUserId,
		permissions: { update: false, delete: false },
	};
}

/**
 * Whether a row is an upload in progress rather than an attachment.
 *
 * @param {object} item Row.
 * @returns {boolean} True for an upload.
 */
export const isUpload = (item) => !!item?.upload;
