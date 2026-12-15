/**
 * The details panel: the selected file, previewed, with its fields beside the library.
 *
 * This is the part of the classic media library worth keeping exactly: click a file and everything
 * about it is there, editable, without leaving the grid. A video plays, an audio file plays, the
 * URL is one click from the clipboard, and alt text is a text box rather than a trip to another
 * screen and back.
 *
 * Edits save themselves, as they do in the classic library: a moment after the last keystroke, and
 * at once when another file is selected. The record is edited in core's entity store, so the grid
 * and the table show the change as it is typed.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import {
	Button,
	Modal,
	__experimentalInputControl as InputControl,
} from '@wordpress/components';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { DataForm } from '@wordpress/dataviews';
import {
	memo,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { Icon, closeSmall, copy, download, external, file as fileIcon, pencil } from '@wordpress/icons';
import { getFilename } from '@wordpress/url';

import { formatNumber } from '../../admin-shared/format-number';
import { copyUrl, getDeleteAction } from './actions';
import { CONFIG, getEditUrl, getMetaEntries } from './config';
import { titleOf } from './fields';
import { useOpenFile } from './open-file';
import { DetailsExtrasSlot } from './slots';

/**
 * How long after the last change an edit is saved.
 */
const SAVE_DELAY_MS = 800;

const TOP_LABEL = { type: 'regular', labelPosition: 'top' };
const SIDE_LABEL = { type: 'regular', labelPosition: 'side' };

/**
 * Fields a person fills in, in the order the classic library asks for them.
 */
const EDITABLE = ['title', 'alt_text', 'caption', 'description'];

/**
 * Facts about the file. Read-only, so they sit as label and value rows.
 */
const FACTS = ['filename', 'mime_type', 'filesize', 'media_dimensions', 'date', 'author'];

/**
 * The URL of an image no larger than the panel needs.
 *
 * The original can be tens of megabytes; `large` is at most 1024px wide, which is more than the
 * panel ever shows.
 *
 * @param {object} item Attachment.
 * @returns {string} Image URL.
 */
function previewImageUrl(item) {
	const sizes = item?.media_details?.sizes ?? {};

	return (
		sizes.large?.source_url ||
		sizes.medium_large?.source_url ||
		sizes.medium?.source_url ||
		item.source_url
	);
}

/**
 * The file itself: an image, a player, or its icon and name.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Attachment.
 * @returns {object} Preview.
 */
function Preview({ item }) {
	const type = String(item.mime_type ?? '').split('/')[0];

	if (type === 'image') {
		return (
			<div className="admin-redesign-media__preview">
				<img src={previewImageUrl(item)} alt={item.alt_text || ''} />
			</div>
		);
	}

	if (type === 'video') {
		return (
			<div className="admin-redesign-media__preview">
				{/* eslint-disable-next-line jsx-a11y/media-has-caption -- an uploaded file has no caption track to offer. */}
				<video key={item.source_url} src={item.source_url} controls preload="metadata" />
			</div>
		);
	}

	return (
		<div className="admin-redesign-media__preview is-file">
			<Icon icon={fileIcon} size={32} />
			<span className="admin-redesign-media__preview-name">{getFilename(item.source_url)}</span>
			{type === 'audio' && (
				// eslint-disable-next-line jsx-a11y/media-has-caption -- an uploaded file has no caption track to offer.
				<audio key={item.source_url} src={item.source_url} controls preload="metadata" />
			)}
		</div>
	);
}

/**
 * The form's layout: what is filled in first, then the facts about the file. The attachment's own
 * edit screen draws the same form.
 *
 * @param {Array<object>} fields Every field the screen knows.
 * @returns {object} DataForm form config.
 */
export function buildForm(fields) {
	const known = fields.map((field) => field.id);
	const pick = (ids, layout) =>
		ids.filter((id) => known.includes(id)).map((id) => ({ id, layout }));

	const form = {
		layout: TOP_LABEL,
		fields: [
			...pick(
				[
					...EDITABLE,
					...CONFIG.taxonomies.map((taxonomy) => taxonomy.restBase),
					...getMetaEntries().map((entry) => entry.fieldId),
					'attached_to',
				],
				TOP_LABEL,
			),
			...pick(FACTS, SIDE_LABEL),
		],
	};

	/**
	 * Filters the layout of the Media screen's details form.
	 *
	 * A field registered for attachments is known to the form but not placed in it; this is
	 * where a plugin places it.
	 *
	 * @param {object} form    DataForm form config.
	 * @param {object} context `{ fields, config }`.
	 */
	return applyFilters('adminRedesign.mediaDetailsForm', form, { fields, config: CONFIG });
}

/**
 * One attachment's details.
 *
 * Keyed by attachment ID where it is rendered, so selecting another file unmounts this one and its
 * cleanup saves what was still pending. Memoized, so it is not rendered again for a selection it is
 * not showing yet.
 *
 * @param {object}   props               Component props.
 * @param {object}   props.item          The attachment, as the list has it.
 * @param {Array}    props.fields        Every field the screen knows.
 * @param {Function} props.onRefresh     Re-read the collection.
 * @param {Function} props.onDeleted     Called after the file is deleted.
 * @param {Function} props.notifySuccess Success snackbar dispatcher.
 * @param {Function} props.notifyError   Error snackbar dispatcher.
 * @param {string}   [props.editTarget]  Where the classic edit screen opens. A picker opens it in a
 *                                       new tab, so the page it was opened from (a post being
 *                                       written, a settings form) keeps what is not saved yet.
 * @returns {object} The details.
 */
const Details = memo(function Details({
	item,
	fields,
	onRefresh,
	onDeleted,
	notifySuccess,
	notifyError,
	editTarget,
}) {
	const registry = useRegistry();
	const { editEntityRecord, saveEditedEntityRecord } = useDispatch(coreStore);
	const [status, setStatus] = useState('idle');
	const [isDeleting, setIsDeleting] = useState(false);
	const timer = useRef(null);
	const { id } = item;

	// The list's record with the unsaved edits over it. Read this way, rather than through
	// `getEditedEntityRecord`, because that selector re-requests the record on its own, without
	// the embedded author and parent the cells read.
	const edits = useSelect(
		(select) => select(coreStore).getEntityRecordEdits('postType', 'attachment', id),
		[id],
	);
	const data = useMemo(() => ({ ...item, ...edits }), [item, edits]);

	const save = useCallback(async () => {
		clearTimeout(timer.current);

		if (!registry.select(coreStore).hasEditsForEntityRecord('postType', 'attachment', id)) {
			return;
		}

		setStatus('saving');

		try {
			await saveEditedEntityRecord('postType', 'attachment', id, { throwOnError: true });
			setStatus('saved');
		} catch (error) {
			setStatus('idle');
			notifyError(
				error?.message || __('The changes could not be saved.', 'admin-redesign-exploration'),
			);
		}
	}, [registry, saveEditedEntityRecord, id, notifyError]);

	const onChange = useCallback(
		(updates) => {
			editEntityRecord('postType', 'attachment', id, updates);
			clearTimeout(timer.current);
			timer.current = setTimeout(save, SAVE_DELAY_MS);
		},
		[editEntityRecord, id, save],
	);

	// Selecting another file, or closing the panel, saves what the timer had not got to yet.
	const saveRef = useRef(save);
	saveRef.current = save;
	useEffect(() => () => void saveRef.current(), []);

	const form = useMemo(() => buildForm(fields), [fields]);
	const deleteAction = useMemo(
		() =>
			getDeleteAction({
				onRefresh,
				notifySuccess,
				notifyError,
			}),
		[onRefresh, notifySuccess, notifyError],
	);
	const DeleteModal = deleteAction.RenderModal;
	const isImage = String(item.mime_type ?? '').startsWith('image/');
	const canEdit = item.permissions?.update !== false;

	return (
		<>
			<Preview item={data} />

			<div className="admin-redesign-media__details-body">
				<InputControl
					__next40pxDefaultSize
					label={__('File URL', 'admin-redesign-exploration')}
					value={item.source_url}
					readOnly
					onFocus={(event) => event.target.select()}
					suffix={
						<Button
							size="small"
							icon={copy}
							label={__('Copy URL', 'admin-redesign-exploration')}
							onClick={() => copyUrl(item, notifySuccess, notifyError)}
						/>
					}
				/>

				<div className="admin-redesign-media__details-actions">
					<Button
						size="compact"
						variant="secondary"
						icon={download}
						href={item.source_url}
						download
						target="_blank"
					>
						{__('Download', 'admin-redesign-exploration')}
					</Button>
					{canEdit && (
						<Button
							size="compact"
							variant="secondary"
							icon={pencil}
							href={isImage ? `${getEditUrl(id)}&image-editor` : getEditUrl(id)}
							target={editTarget}
						>
							{isImage
								? __('Edit image', 'admin-redesign-exploration')
								: __('Edit', 'admin-redesign-exploration')}
						</Button>
					)}
					{!!item.link && (
						<Button
							size="compact"
							variant="tertiary"
							icon={external}
							href={item.link}
							target="_blank"
						>
							{__('View', 'admin-redesign-exploration')}
						</Button>
					)}
				</div>

				{/* `inert` rather than a read-only form: DataForm has no such mode, and a file
				    the actor may not edit should still show everything about itself. */}
				<div className="admin-redesign-media__details-form" inert={canEdit ? undefined : ''}>
					<DataForm data={data} fields={fields} form={form} onChange={onChange} />
				</div>

				<DetailsExtrasSlot fillProps={{ item }} />

				{deleteAction.isEligible(item) && (
					<div className="admin-redesign-media__details-footer">
						<Button
							size="compact"
							variant="tertiary"
							isDestructive
							onClick={() => setIsDeleting(true)}
						>
							{__('Delete permanently', 'admin-redesign-exploration')}
						</Button>
						<span
							className="admin-redesign-media__details-status"
							aria-live="polite"
							data-status={status}
						>
							{status === 'saving' && __('Saving…', 'admin-redesign-exploration')}
							{status === 'saved' && __('Saved', 'admin-redesign-exploration')}
						</span>
					</div>
				)}
			</div>

			{isDeleting && (
				<Modal
					title={deleteAction.modalHeader}
					size="small"
					onRequestClose={() => setIsDeleting(false)}
				>
					<DeleteModal
						items={[item]}
						closeModal={() => setIsDeleting(false)}
						onActionPerformed={onDeleted}
					/>
				</Modal>
			)}
		</>
	);
});

/**
 * The panel beside the library.
 *
 * @param {object}   props               Component props.
 * @param {Array}    props.items         The attachments in the library, to find the open one in.
 * @param {number}   props.selectedCount How many files are ticked for a bulk action.
 * @param {Array}    props.fields        Every field the screen knows.
 * @param {Function} props.onClose       Close the panel.
 * @param {Function} props.onRefresh     Re-read the collection.
 * @param {Function} props.onDeleted     Called after the shown file is deleted.
 * @param {Function} props.notifySuccess Success snackbar dispatcher.
 * @param {Function} props.notifyError   Error snackbar dispatcher.
 * @returns {object} The panel.
 */
export default function DetailsPanel({ items, selectedCount, fields, onClose, ...rest }) {
	// Read here and nowhere above, so opening a file re-renders this panel and not the library.
	const openId = useOpenFile();
	const item = useMemo(() => items.find((entry) => entry.id === openId), [items, openId]);
	const isSingle = !!item;

	const heading = isSingle
		? titleOf(item) || __('(no title)', 'admin-redesign-exploration')
		: __('Details', 'admin-redesign-exploration');

	return (
		<aside
			className="admin-redesign-media__details"
			aria-label={__('File details', 'admin-redesign-exploration')}
		>
			<header className="admin-redesign-media__details-header">
				<h2 dir="auto">{heading}</h2>
				<Button
					size="small"
					icon={closeSmall}
					label={__('Close details', 'admin-redesign-exploration')}
					onClick={onClose}
				/>
			</header>

			{/* Keyed, so another file's details open at the top rather than where the last one was left. */}
			<div className="admin-redesign-media__details-scroll" key={isSingle ? item.id : 'none'}>
				{isSingle ? (
					<Details key={item.id} item={item} fields={fields} {...rest} />
				) : (
					<p className="admin-redesign-media__details-empty">
						{selectedCount > 0
							? sprintf(
									/* translators: %s: number of files. */
									_n(
										'%s file is ticked. Its actions are at the bottom of the library. Click a file to see and edit its details.',
										'%s files are ticked. Their actions are at the bottom of the library. Click a file to see and edit its details.',
										selectedCount,
										'admin-redesign-exploration',
									),
									formatNumber(selectedCount),
								)
							: __(
									'Click a file to see and edit its details.',
									'admin-redesign-exploration',
								)}
					</p>
				)}
			</div>
		</aside>
	);
}
