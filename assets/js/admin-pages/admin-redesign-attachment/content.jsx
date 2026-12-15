/**
 * One attachment's edit screen, in place on `post.php?post={id}&action=edit`.
 *
 * The Media Library's two panels, with the file in the large one: the image as big as the panel
 * allows, a player for audio and video, a document's generated preview. The details panel beside
 * it holds the library's own details form (core's registered attachment fields, saved over REST),
 * and under it whatever plugins add to the classic screen: their `attachment_fields_to_edit`
 * fields and meta boxes, in the classic form PHP printed, moved in.
 *
 * One Update saves both, the way the core Settings screens do: the REST record first, then, if a
 * plugin field changed, the classic form, which `post.php` saves and answers with this screen
 * again. An image is edited in the large panel itself (see `image-editor.jsx`).
 */

import { __, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { useDispatch, useSelect } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { DataForm } from '@wordpress/dataviews';
import {
	Button,
	Modal,
	Spinner,
	__experimentalInputControl as InputControl,
} from '@wordpress/components';
import { Icon, audio as audioIcon, copy, download, external, file as fileIcon, pencil } from '@wordpress/icons';
import { getFilename } from '@wordpress/url';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import { AdoptedNotices, ClassicViewLink, LegacySections } from '../../admin-shared/core-settings';
import useEntityConfig from '../../admin-shared/entity-config';
import useNotices from '../../admin-shared/use-notices';
import { copyUrl, getDeleteAction } from '../admin-redesign-media/actions';
import { buildForm } from '../admin-redesign-media/details-panel';
import getFields, { formatOf, titleOf } from '../admin-redesign-media/fields';
import ImageEditor, { imageEditorRequest } from './image-editor';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/dataviews-screen.css';
import '../admin-redesign-media/admin.css';
import './admin.css';

const CONFIG = window.adminRedesignAttachment ?? {};
const ID = Number(CONFIG.id) || 0;

/** The query the record is read with: the one PHP preloads, with the author and parent embedded. */
const QUERY = { context: 'edit', _embed: 'author,wp:attached-to' };

const NO_ERRORS = [];

/** Whether this load has said its classic save went through. Once, however often the stage mounts. */
let hasAnnouncedSave = false;
const ignore = () => {};

/**
 * What the header says under the title: the format, and the size of an image.
 *
 * @param {object} item Attachment.
 * @returns {string} Subtitle.
 */
function subtitleOf(item) {
	const { width, height } = item.media_details ?? {};
	const format = formatOf(item);

	return width && height
		? sprintf(
				/* translators: 1: file format, e.g. JPEG. 2: width in pixels. 3: height in pixels. */
				__('%1$s · %2$s × %3$s px', 'admin-redesign-exploration'),
				format,
				width,
				height,
			)
		: format;
}

/**
 * The URL of the largest picture of the file the server made: the image, or a document's preview.
 *
 * @param {object} item Attachment.
 * @returns {string} URL, or empty.
 */
function pictureUrl(item) {
	if (String(item.mime_type).startsWith('image/')) {
		return item.source_url;
	}

	const sizes = item.media_details?.sizes ?? {};

	return sizes.full?.source_url || sizes.large?.source_url || sizes.medium?.source_url || '';
}

/**
 * The file, as large as the panel allows.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Attachment.
 * @returns {object} The stage.
 */
function Stage({ item }) {
	const kind = String(item.mime_type ?? '').split('/')[0];
	const picture = pictureUrl(item);

	if (kind === 'video') {
		return (
			<div className="admin-redesign-attachment__view">
				{/* eslint-disable-next-line jsx-a11y/media-has-caption -- an uploaded file has no caption track to offer. */}
				<video key={item.source_url} src={item.source_url} controls preload="metadata" />
			</div>
		);
	}

	if (picture) {
		return (
			<div className={`admin-redesign-attachment__view${kind === 'image' ? '' : ' is-document'}`}>
				<img key={picture} src={picture} alt={item.alt_text || ''} />
			</div>
		);
	}

	return (
		<div className="admin-redesign-attachment__view is-file">
			<div className="admin-redesign-attachment__file">
				<Icon icon={kind === 'audio' ? audioIcon : fileIcon} size={48} />
				<span className="admin-redesign-attachment__file-name" dir="auto">
					{getFilename(item.source_url)}
				</span>
				{kind === 'audio' ? (
					// eslint-disable-next-line jsx-a11y/media-has-caption -- an uploaded file has no caption track to offer.
					<audio key={item.source_url} src={item.source_url} controls preload="metadata" />
				) : (
					<Button variant="secondary" icon={external} href={item.source_url} target="_blank">
						{__('Open file', 'admin-redesign-exploration')}
					</Button>
				)}
			</div>
		</div>
	);
}

/**
 * Restore the original image, after saying what that does.
 *
 * @param {object}   props          Component props.
 * @param {Function} props.onClose  Close without restoring.
 * @param {Function} props.onRestored Called once the original is back.
 * @param {Function} props.notifyError Error snackbar.
 * @returns {object} The dialog.
 */
function RestoreModal({ onClose, onRestored, notifyError }) {
	const [isBusy, setIsBusy] = useState(false);

	const restore = async () => {
		setIsBusy(true);

		try {
			await imageEditorRequest(CONFIG, { do: 'restore' });
			onRestored();
		} catch (error) {
			setIsBusy(false);
			notifyError(error.message);
		}
	};

	return (
		<Modal title={__('Restore the original image?', 'admin-redesign-exploration')} size="small" onRequestClose={onClose}>
			<p>
				{__(
					'Every crop, rotation, flip and scale is undone. The edited copies stay on the server, in case they are used somewhere.',
					'admin-redesign-exploration',
				)}
			</p>
			<div className="admin-redesign-attachment__modal-actions">
				<Button variant="tertiary" onClick={onClose} disabled={isBusy} accessibleWhenDisabled>
					{__('Cancel', 'admin-redesign-exploration')}
				</Button>
				<Button variant="primary" onClick={restore} isBusy={isBusy} disabled={isBusy} accessibleWhenDisabled>
					{__('Restore original', 'admin-redesign-exploration')}
				</Button>
			</div>
		</Modal>
	);
}

/**
 * The screen, once the attachment and the fields are in.
 *
 * @param {object} props            Component props.
 * @param {object} props.record     The attachment's REST record.
 * @param {Array}  props.coreFields Core's registered attachment fields.
 * @returns {object} The screen.
 */
function AttachmentStage({ record, coreFields }) {
	const { notifySuccess, notifyError } = useNotices();
	const { editEntityRecord, saveEditedEntityRecord, invalidateResolution } = useDispatch(coreStore);

	const fields = useMemo(() => getFields({ coreFields }), [coreFields]);
	const form = useMemo(() => buildForm(fields), [fields]);

	const { edits, isRestDirty } = useSelect(
		(select) => ({
			edits: select(coreStore).getEntityRecordEdits('postType', 'attachment', ID),
			isRestDirty: select(coreStore).hasEditsForEntityRecord('postType', 'attachment', ID),
		}),
		[],
	);
	const data = useMemo(() => ({ ...record, ...edits }), [record, edits]);

	const [isLegacyDirty, setIsLegacyDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [isRestoring, setIsRestoring] = useState(false);
	const [canRestore, setCanRestore] = useState(!!CONFIG.imageEditor?.canRestore);
	const canEditImage = !!CONFIG.imageEditor?.canEdit && record.permissions?.update !== false;
	const [isEditingImage, setIsEditingImage] = useState(!!CONFIG.imageEditor?.open && canEditImage);
	const legacyFormRef = useRef(null);
	const isSubmitting = useRef(false);

	const onLegacyChange = useCallback(() => setIsLegacyDirty(true), []);
	const onChange = useCallback((updates) => editEntityRecord('postType', 'attachment', ID, updates), [editEntityRecord]);

	const isDirty = isRestDirty || isLegacyDirty;

	// Core's "Media file updated." after a classic save. Core takes `message` off the URL itself
	// (`wp_removable_query_args()`), so a reload does not say it again.
	useEffect(() => {
		if (CONFIG.saved && !hasAnnouncedSave) {
			hasAnnouncedSave = true;
			notifySuccess(__('Media file updated.', 'admin-redesign-exploration'));
		}
	}, [notifySuccess]);

	// Leaving with unsaved changes asks first, as the classic screen does.
	useEffect(() => {
		if (!isDirty) {
			return undefined;
		}

		const guard = (event) => {
			if (!isSubmitting.current) {
				event.preventDefault();
			}
		};

		window.addEventListener('beforeunload', guard);

		return () => window.removeEventListener('beforeunload', guard);
	}, [isDirty]);

	const reload = useCallback(
		() => invalidateResolution('getEntityRecord', ['postType', 'attachment', ID, QUERY]),
		[invalidateResolution],
	);

	const onSave = async () => {
		setIsSaving(true);

		if (isRestDirty) {
			try {
				await saveEditedEntityRecord('postType', 'attachment', ID, { throwOnError: true });
			} catch (error) {
				setIsSaving(false);
				notifyError(error?.message || __('The changes could not be saved.', 'admin-redesign-exploration'));
				return;
			}
		}

		if (isLegacyDirty && legacyFormRef.current) {
			// `post.php` saves, then answers with this screen and its message.
			isSubmitting.current = true;
			legacyFormRef.current.submit();
			return;
		}

		setIsSaving(false);
		notifySuccess(__('Media file updated.', 'admin-redesign-exploration'));
	};

	const deleteAction = useMemo(
		() => getDeleteAction({ onRefresh: ignore, notifySuccess, notifyError }),
		[notifySuccess, notifyError],
	);
	const DeleteModal = deleteAction.RenderModal;
	const canEdit = record.permissions?.update !== false;
	const subtitle = subtitleOf(record);

	const main = isEditingImage ? (
		<ImageEditor
			config={CONFIG}
			attachment={record}
			subtitle={subtitle}
			onCancel={() => setIsEditingImage(false)}
			onSaved={(message) => {
				setCanRestore(true);
				setIsEditingImage(false);
				reload();
				notifySuccess(message);
			}}
		/>
	) : (
		<AdminPageLayout
			title={titleOf(data) || __('(no title)', 'admin-redesign-exploration')}
			subtitle={subtitle}
			contentClassName="admin-redesign-boot-content--flush"
			actions={
				<>
					<ClassicViewLink url={CONFIG.classicUrl} />
					{canEditImage && canRestore && (
						<Button variant="tertiary" onClick={() => setIsRestoring(true)}>
							{__('Restore original', 'admin-redesign-exploration')}
						</Button>
					)}
					{canEditImage && (
						<Button variant="secondary" icon={pencil} onClick={() => setIsEditingImage(true)}>
							{__('Edit image', 'admin-redesign-exploration')}
						</Button>
					)}
				</>
			}
		>
			<Stage item={record} />
		</AdminPageLayout>
	);

	return (
		<div className="admin-redesign-media admin-redesign-attachment">
			<div className="admin-redesign-media__panels" data-details="open">
				<div className="admin-redesign-media__library admin-redesign-attachment__main">{main}</div>

				<aside
					className="admin-redesign-media__details admin-redesign-attachment__details"
					aria-label={__('File details', 'admin-redesign-exploration')}
				>
					<header className="admin-redesign-media__details-header">
						<h2>{__('Details', 'admin-redesign-exploration')}</h2>
						{!!CONFIG.libraryUrl && (
							<Button size="compact" variant="tertiary" href={CONFIG.libraryUrl}>
								{__('Back to the library', 'admin-redesign-exploration')}
							</Button>
						)}
					</header>

					<div className="admin-redesign-media__details-scroll">
						<div className="admin-redesign-media__details-body">
							<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />

							<InputControl
								__next40pxDefaultSize
								label={__('File URL', 'admin-redesign-exploration')}
								value={record.source_url}
								readOnly
								onFocus={(event) => event.target.select()}
								suffix={
									<Button
										size="small"
										icon={copy}
										label={__('Copy URL', 'admin-redesign-exploration')}
										onClick={() => copyUrl(record, notifySuccess, notifyError)}
									/>
								}
							/>

							<div className="admin-redesign-media__details-actions">
								<Button size="compact" variant="secondary" icon={download} href={record.source_url} download target="_blank">
									{__('Download', 'admin-redesign-exploration')}
								</Button>
								{!!record.link && (
									<Button size="compact" variant="tertiary" icon={external} href={record.link} target="_blank">
										{__('View', 'admin-redesign-exploration')}
									</Button>
								)}
							</div>

							<div className="admin-redesign-media__details-form" inert={canEdit ? undefined : ''}>
								<DataForm data={data} fields={fields} form={form} onChange={onChange} />
							</div>

							<LegacySections
								legacyElementId={CONFIG.legacyElementId}
								settingsErrors={NO_ERRORS}
								onChange={onLegacyChange}
								onErrors={ignore}
								formRef={legacyFormRef}
							/>
						</div>
					</div>

					<footer className="admin-redesign-attachment__footer">
						{deleteAction.isEligible(record) && (
							<Button size="compact" variant="tertiary" isDestructive onClick={() => setIsDeleting(true)}>
								{__('Delete permanently', 'admin-redesign-exploration')}
							</Button>
						)}
						<Button
							variant="primary"
							onClick={onSave}
							isBusy={isSaving}
							disabled={!isDirty || isSaving}
							accessibleWhenDisabled
						>
							{__('Update', 'admin-redesign-exploration')}
						</Button>
					</footer>
				</aside>
			</div>

			{isDeleting && (
				<Modal title={deleteAction.modalHeader} size="small" onRequestClose={() => setIsDeleting(false)}>
					<DeleteModal
						items={[record]}
						closeModal={() => setIsDeleting(false)}
						onActionPerformed={() => {
							isSubmitting.current = true;
							window.location.assign(CONFIG.libraryUrl);
						}}
					/>
				</Modal>
			)}

			{isRestoring && (
				<RestoreModal
					onClose={() => setIsRestoring(false)}
					notifyError={notifyError}
					onRestored={() => {
						setIsRestoring(false);
						setCanRestore(false);
						reload();
						notifySuccess(__('The original image is back.', 'admin-redesign-exploration'));
					}}
				/>
			)}
		</div>
	);
}

/**
 * The stage is a component: boot renders `<Stage />`.
 *
 * @returns {object} The page.
 */
const AttachmentPage = () => {
	const { fields, isLoading, error } = useEntityConfig('postType', 'attachment');
	const { record, hasResolved } = useSelect(
		(select) => ({
			record: select(coreStore).getEntityRecord('postType', 'attachment', ID, QUERY),
			hasResolved: select(coreStore).hasFinishedResolution('getEntityRecord', ['postType', 'attachment', ID, QUERY]),
		}),
		[],
	);

	if (record && !isLoading && fields.length) {
		return <AttachmentStage record={record} coreFields={fields} />;
	}

	const isWaiting = isLoading || (!hasResolved && !record);

	return (
		<AdminPageLayout title={CONFIG.title || __('Edit Media', 'admin-redesign-exploration')}>
			{isWaiting ? (
				<Spinner />
			) : (
				<div className="admin-redesign__no-results">
					<h2>{__('This file could not be loaded', 'admin-redesign-exploration')}</h2>
					<p>{error || __('It may have been deleted.', 'admin-redesign-exploration')}</p>
					{!!CONFIG.classicUrl && (
						<Button variant="secondary" href={CONFIG.classicUrl}>
							{__('Use the classic screen', 'admin-redesign-exploration')}
						</Button>
					)}
				</div>
			)}
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(AttachmentPage);
