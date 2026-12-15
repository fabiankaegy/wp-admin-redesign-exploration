/**
 * Media → Add Media File, in place on `media-new.php`.
 *
 * An upload screen: a drop area the width of the page, and under it each file in the order it was
 * added, newest first. A file shows its picture (or its kind) at once, says how it is getting on,
 * and once it is in the library becomes a row with Edit and Copy URL, which is what the classic
 * screen's list of uploads offered too. Files can be dropped anywhere on the page, not only on the
 * area that says so.
 *
 * Uploads go through the Media Library's queue (`../admin-redesign-media/use-uploads.jsx`), so
 * this screen and the library check and process files the same way.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { createInterpolateElement, useEffect, useRef } from '@wordpress/element';
import { Button, DropZone, ProgressBar } from '@wordpress/components';
import {
	Icon,
	audio as audioIcon,
	caution,
	closeSmall,
	copy,
	file as fileIcon,
	image as imageIcon,
	pencil,
	rotateRight as retryIcon,
	upload as uploadIcon,
	video as videoIcon,
} from '@wordpress/icons';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import { ClassicViewLink, docLink } from '../../admin-shared/core-settings';
import { formatNumber } from '../../admin-shared/format-number';
import useNotices from '../../admin-shared/use-notices';
import { AddMediaButton } from '../admin-redesign-media/library-parts';
import useUploads, { UploadQueueProvider } from '../admin-redesign-media/use-uploads';
import './admin.css';

const CONFIG = window.adminRedesignMediaNew ?? {};

/**
 * A file's size, as the library writes it.
 *
 * @param {number} bytes Size in bytes.
 * @returns {string} Size.
 */
function sizeOf(bytes) {
	if (!bytes) {
		return '';
	}

	const units = ['B', 'KB', 'MB', 'GB'];
	const power = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));

	return `${formatNumber(Math.round((bytes / 1024 ** power) * 10) / 10)} ${units[power]}`;
}

/**
 * The picture of an upload: its own image, or the icon of its kind.
 *
 * @param {object} props        Component props.
 * @param {object} props.upload Upload.
 * @returns {object} Thumbnail.
 */
function Thumbnail({ upload }) {
	// A file that failed is not in the library, so it gets its kind's icon, not its picture: an
	// image the server refused may not be one the browser can draw either.
	if (upload.previewUrl && upload.status !== 'error') {
		return <img className="admin-redesign-media-new__thumb" src={upload.previewUrl} alt="" />;
	}

	const kind = String(upload.type).split('/')[0];
	let icon = fileIcon;

	if (kind === 'image') {
		icon = imageIcon;
	} else if (kind === 'audio') {
		icon = audioIcon;
	} else if (kind === 'video') {
		icon = videoIcon;
	}

	return (
		<span className="admin-redesign-media-new__thumb is-icon">
			<Icon icon={icon} />
		</span>
	);
}

/**
 * One file in the list.
 *
 * @param {object}   props               Component props.
 * @param {object}   props.upload        Upload.
 * @param {Function} props.onDismiss     Cancel or drop it.
 * @param {Function} props.onRetry       Send a failed one again.
 * @param {Function} props.notifySuccess Success snackbar.
 * @param {Function} props.notifyError   Error snackbar.
 * @returns {object} The row.
 */
function UploadRow({ upload, onDismiss, onRetry, notifySuccess, notifyError }) {
	const { status } = upload;

	const copyUrl = async () => {
		try {
			await navigator.clipboard.writeText(upload.url);
			notifySuccess(__('File URL copied to the clipboard.', 'admin-redesign-exploration'));
		} catch {
			notifyError(__('The URL could not be copied.', 'admin-redesign-exploration'));
		}
	};

	let detail = sizeOf(upload.size);

	if (status === 'uploading') {
		detail = __('Uploading…', 'admin-redesign-exploration');
	} else if (status === 'error') {
		detail = upload.error;
	}

	return (
		<li className="admin-redesign-media-new__item" data-status={status}>
			<Thumbnail upload={upload} />
			<div className="admin-redesign-media-new__item-text">
				{status === 'done' && upload.attachmentId ? (
					<a
						className="admin-redesign-media-new__item-name"
						href={`${CONFIG.editUrl}${upload.attachmentId}`}
						dir="auto"
					>
						{upload.name}
					</a>
				) : (
					<span className="admin-redesign-media-new__item-name" dir="auto">
						{upload.name}
					</span>
				)}
				<span className="admin-redesign-media-new__item-detail">
					{status === 'error' && <Icon icon={caution} size={16} />}
					{detail}
				</span>
				{status === 'uploading' && <ProgressBar className="admin-redesign-media-new__progress" />}
			</div>
			<div className="admin-redesign-media-new__item-actions">
				{status === 'done' && !!upload.attachmentId && (
					<>
						{!!upload.url && (
							<Button
								size="compact"
								icon={copy}
								label={__('Copy URL', 'admin-redesign-exploration')}
								showTooltip
								onClick={copyUrl}
							/>
						)}
						<Button
							size="compact"
							variant="secondary"
							icon={pencil}
							href={`${CONFIG.editUrl}${upload.attachmentId}`}
						>
							{__('Edit', 'admin-redesign-exploration')}
						</Button>
					</>
				)}
				{status === 'error' && (
					<Button
						size="compact"
						icon={retryIcon}
						label={__('Try again', 'admin-redesign-exploration')}
						showTooltip
						onClick={() => onRetry(upload.id)}
					/>
				)}
				{status !== 'done' && (
					<Button
						size="compact"
						icon={closeSmall}
						label={
							status === 'uploading'
								? __('Cancel upload', 'admin-redesign-exploration')
								: __('Dismiss', 'admin-redesign-exploration')
						}
						showTooltip
						onClick={() => onDismiss(upload.id)}
					/>
				)}
			</div>
		</li>
	);
}

/**
 * What plugins printed around core's uploader, moved in under the drop area.
 *
 * @returns {object} The host.
 */
function PluginExtras() {
	const ref = useRef(null);

	useEffect(() => {
		const element = CONFIG.legacyElementId && document.getElementById(CONFIG.legacyElementId);

		if (element && ref.current) {
			ref.current.appendChild(element);
			element.hidden = false;
		}
	}, []);

	return <div ref={ref} className="admin-redesign-media-new__plugins" />;
}

/**
 * How many of the files are done, still going, or failed.
 *
 * @param {Array} uploads Uploads.
 * @returns {string} Summary.
 */
function summarize(uploads) {
	const active = uploads.filter((upload) => upload.status === 'uploading').length;
	const failed = uploads.filter((upload) => upload.status === 'error').length;
	const done = uploads.length - active - failed;
	const parts = [];

	if (done) {
		/* translators: %s: number of files. */
		parts.push(sprintf(_n('%s uploaded', '%s uploaded', done, 'admin-redesign-exploration'), formatNumber(done)));
	}
	if (active) {
		/* translators: %s: number of files. */
		parts.push(sprintf(_n('%s uploading', '%s uploading', active, 'admin-redesign-exploration'), formatNumber(active)));
	}
	if (failed) {
		/* translators: %s: number of files. */
		parts.push(sprintf(_n('%s failed', '%s failed', failed, 'admin-redesign-exploration'), formatNumber(failed)));
	}

	return parts.join(' · ');
}

const MediaNewStage = () => {
	const { uploads, addFiles, dismiss, retry } = useUploads();
	const { notifySuccess, notifyError } = useNotices();

	return (
		// The drop zone covers the whole page, so it needs a box to be measured against.
		<div className="admin-redesign-media-new-page">
		<AdminPageLayout
			title={CONFIG.title || __('Upload Media', 'admin-redesign-exploration')}
			description={
				CONFIG.docs
					? createInterpolateElement(
							`${CONFIG.description ?? ''} ${__(
								'<a>Learn more about uploading media</a>.',
								'admin-redesign-exploration',
							)}`,
							{ a: docLink(CONFIG.docs) },
						)
					: CONFIG.description
			}
			actions={
				<>
					<ClassicViewLink url={CONFIG.classicUrl} />
					{!!CONFIG.libraryUrl && (
						<Button variant="secondary" href={CONFIG.libraryUrl}>
							{__('Go to the library', 'admin-redesign-exploration')}
						</Button>
					)}
				</>
			}
		>
			<div className="admin-redesign-media-new">
				<section className="admin-redesign-media-new__drop" data-compact={uploads.length > 0 ? '' : undefined}>
					<Icon icon={uploadIcon} size={32} className="admin-redesign-media-new__drop-icon" />
					<h2 className="admin-redesign-media-new__drop-title">
						{__('Drop files to upload', 'admin-redesign-exploration')}
					</h2>
					<p className="admin-redesign-media-new__drop-or">{__('or', 'admin-redesign-exploration')}</p>
					<AddMediaButton
						onFiles={addFiles}
						label={__('Select files', 'admin-redesign-exploration')}
						icon={null}
					/>
					<p className="admin-redesign-media-new__drop-note">
						{CONFIG.maxSize}{' '}
						{!!CONFIG.browserUploadUrl &&
							createInterpolateElement(
								__(
									'Problems? Try the <a>browser uploader</a> instead.',
									'admin-redesign-exploration',
								),
								// The interpolated text is the link's content.
								// eslint-disable-next-line jsx-a11y/anchor-has-content
								{ a: <a href={CONFIG.browserUploadUrl} /> },
							)}
					</p>
				</section>

				<PluginExtras />

				{uploads.length > 0 && (
					<section className="admin-redesign-media-new__uploads" aria-labelledby="admin-redesign-media-new-uploads">
						<header className="admin-redesign-media-new__uploads-header">
							<h2 id="admin-redesign-media-new-uploads">
								{__('Uploads', 'admin-redesign-exploration')}
							</h2>
							<span aria-live="polite">{summarize(uploads)}</span>
						</header>
						<ul className="admin-redesign-media-new__list">
							{uploads.map((upload) => (
								<UploadRow
									key={upload.id}
									upload={upload}
									onDismiss={dismiss}
									onRetry={retry}
									notifySuccess={notifySuccess}
									notifyError={notifyError}
								/>
							))}
						</ul>
					</section>
				)}
			</div>
		</AdminPageLayout>
		<DropZone label={__('Drop files to upload', 'admin-redesign-exploration')} onFilesDrop={addFiles} />
		</div>
	);
};

const MediaNewPage = () => (
	<UploadQueueProvider>
		<MediaNewStage />
	</UploadQueueProvider>
);

export const stage = withColorScheme(MediaNewPage);
