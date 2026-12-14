/**
 * The Media Library as a picker, for a control on another screen that needs one file.
 *
 * The same library as the Media screen, not a second one: the dense grid that loads as it scrolls,
 * server-side search and filters, uploads that show up as tiles the moment they are dropped, and
 * the details panel, where alt text and title can be fixed before the file is used. What is
 * different is what a picker needs: one file at a time, the view kept in the component rather than
 * the URL, an optional lock to some kinds of file, and a footer with the button that hands the file
 * back.
 *
 * The layout follows Gutenberg's media modal design (WordPress/gutenberg#73085): the upload action
 * in the header, a footer with the count or the upload status on the left and one primary action
 * on the right, the kinds a caller allows applied to the query rather than shown as a filter, and
 * an empty state with a button and the size limit. The details panel is closed until it is asked
 * for, since a picker is a simpler place than the library.
 *
 * It draws the modal's body and its header (see `picker-frame.jsx`). The caller owns the `Modal`,
 * so a step that comes after picking (the Site Icon's cropper) can take its place without the
 * modal closing and opening again.
 *
 * Reads `window.adminRedesignMedia`, so a screen that renders it has to print that config too
 * (see `GeneralSettingsScreen::enqueue_config()`).
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import {
	startTransition,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import {
	Button,
	DropZone,
	Notice,
	SlotFillProvider,
	SnackbarList,
	Spinner,
} from '@wordpress/components';
import { resolveSelect, select, useDispatch, useSelect } from '@wordpress/data';
import { store as noticesStore } from '@wordpress/notices';
import { store as coreStore } from '@wordpress/core-data';
import { drawerRight, upload as uploadIcon } from '@wordpress/icons';

import useEntityConfig from '../../admin-shared/entity-config';
import { formatNumber } from '../../admin-shared/format-number';
import useNotices from '../../admin-shared/use-notices';
import { CONFIG, canUpload } from './config';
import getFields, { sizeThumbnails } from './fields';
import useMedia, { viewToQuery } from './use-media';
import useUploads, { UploadQueueProvider, isUpload, uploadToRow } from './use-uploads';
import UploadStatus from './upload-status';
import DetailsPanel from './details-panel';
import { getDefaultLayouts } from './layouts';
import { setOpenFile, setPickedFiles } from './open-file';
import { KIND_FIELD, PER_PAGE_SIZES } from './view-url';
import { ASSUMED_GAP, AddMediaButton, LoadMore, useGridColumns } from './library-parts';
import { PickerFooter, PickerHeader } from './picker-frame';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/dataviews-screen.css';
import './admin.css';
import './media-picker.css';

const SCROLL_ROOT = '.admin-redesign-media-picker__scroll';
const NOTICE_CONTEXT = 'admin-redesign/media-picker';
const PREVIEW_SIZE = 120;
const DATAVIEWS_CONFIG = { perPageSizes: PER_PAGE_SIZES };
const NO_ACTIONS = [];
const getItemId = (item) => String(item.id);
// How a picked file that is not among the rows loaded is read. View context for an actor who cannot
// edit others' files: core refuses the edit context for them.
const RECORD_QUERY = {
	context: CONFIG.capabilities?.editOthers === false ? 'view' : 'edit',
	_embed: 'author,wp:attached-to',
};
const isAttachment = (item) => !isUpload(item);

/**
 * A record with the details panel's unsaved edits over it. The panel saves a moment after typing
 * stops, so alt text typed just before "Select" would otherwise be handed back as it was. Edits
 * hold raw strings where the record has `{ raw, rendered }`.
 *
 * @param {object} record REST attachment record.
 * @returns {object} The record as edited.
 */
function withEdits(record) {
	const edits =
		record && select(coreStore).getEntityRecordEdits('postType', 'attachment', record.id);

	if (!edits) {
		return record;
	}

	const merged = { ...record, ...edits };
	['title', 'caption', 'description'].forEach((key) => {
		if (typeof edits[key] === 'string') {
			merged[key] = { ...record[key], raw: edits[key] };
		}
	});

	return merged;
}

/**
 * The view the picker opens with: the screen's dense grid, newest first. Not the actor's
 * remembered Media screen view: that one is for managing a library, this one is for finding a file
 * in it.
 *
 * @returns {object} DataViews view.
 */
function initialView() {
	const grid = getDefaultLayouts().grid ?? {};

	return {
		type: 'grid',
		...grid,
		layout: { ...grid.layout, previewSize: PREVIEW_SIZE },
		search: '',
		page: 1,
		perPage: PER_PAGE_SIZES[1] ?? 48,
		sort: { field: 'date', direction: 'desc' },
		filters: [],
	};
}

/**
 * The view the library is queried with: the shown one, narrowed to the allowed kinds unless the
 * actor has already narrowed it to some of them. The kind filter only offers allowed kinds, so the
 * actor's choice never reaches outside them.
 *
 * @param {object}   view  DataViews view.
 * @param {string[]} kinds Allowed kinds, or none for every kind.
 * @returns {object} DataViews view.
 */
function withAllowedKinds(view, kinds) {
	const filters = view.filters ?? [];
	const isNarrowed = filters.some(
		(filter) => filter.field === KIND_FIELD && [].concat(filter.value ?? []).length > 0,
	);

	if (!kinds.length || isNarrowed) {
		return view;
	}

	return {
		...view,
		filters: [...filters, { field: KIND_FIELD, operator: 'isAny', value: kinds }],
	};
}

/**
 * Bytes as the largest whole unit that reads well, for the upload limit.
 *
 * @param {number} bytes Size in bytes.
 * @returns {string} Size with its unit.
 */
function formatSize(bytes) {
	const units = [
		[1024 ** 3, 'GB'],
		[1024 ** 2, 'MB'],
		[1024, 'KB'],
	];
	const [divisor, unit] = units.find(([size]) => bytes >= size) ?? [1, 'B'];
	const value = Math.round((bytes / divisor) * 10) / 10;

	/* translators: 1: a number. 2: a unit of file size, such as MB. */
	return sprintf(__('%1$s %2$s', 'admin-redesign-exploration'), formatNumber(value), unit);
}

/**
 * The words a picker uses for what it holds: "images" when it holds only images, "files"
 * otherwise. Whole strings rather than a noun spliced in, so each can be translated.
 *
 * @param {boolean} isImages Whether the picker holds only images.
 * @returns {object} Labels and count formatters.
 */
function getCopy(isImages) {
	return isImages
		? {
				upload: __('Upload image', 'admin-redesign-exploration'),
				empty: __('No images yet', 'admin-redesign-exploration'),
				select: __('Select an image', 'admin-redesign-exploration'),
				rejected: (names) =>
					sprintf(
						/* translators: %s: file names, comma separated. */
						_n(
							'%s is not an image, so it was not uploaded.',
							'%s are not images, so they were not uploaded.',
							names.length,
							'admin-redesign-exploration',
						),
						names.join(', '),
					),
				showing: (shown, total) =>
					sprintf(
						/* translators: 1: number of images shown. 2: total number of images. */
						_n(
							'Showing %1$s of %2$s image',
							'Showing %1$s of %2$s images',
							total,
							'admin-redesign-exploration',
						),
						formatNumber(shown),
						formatNumber(total),
					),
				selected: (count) =>
					sprintf(
						/* translators: %s: number of images. */
						_n('%s image selected', '%s images selected', count, 'admin-redesign-exploration'),
						formatNumber(count),
					),
			}
		: {
				upload: __('Upload media', 'admin-redesign-exploration'),
				empty: __('No files yet', 'admin-redesign-exploration'),
				select: __('Select a file', 'admin-redesign-exploration'),
				rejected: (names) =>
					sprintf(
						/* translators: %s: file names, comma separated. */
						_n(
							'%s cannot be used here, so it was not uploaded.',
							'%s cannot be used here, so they were not uploaded.',
							names.length,
							'admin-redesign-exploration',
						),
						names.join(', '),
					),
				showing: (shown, total) =>
					sprintf(
						/* translators: 1: number of files shown. 2: total number of files. */
						_n(
							'Showing %1$s of %2$s file',
							'Showing %1$s of %2$s files',
							total,
							'admin-redesign-exploration',
						),
						formatNumber(shown),
						formatNumber(total),
					),
				selected: (count) =>
					sprintf(
						/* translators: %s: number of files. */
						_n('%s file selected', '%s files selected', count, 'admin-redesign-exploration'),
						formatNumber(count),
					),
			};
}

/**
 * The MIME types the allowed kinds stand for.
 *
 * @param {string[]} kinds Kinds of file.
 * @returns {string[]|null} MIME types, or null for any file.
 */
function mimeTypesFor(kinds) {
	if (!kinds.length) {
		return null;
	}

	return CONFIG.kinds
		.filter((kind) => kinds.includes(kind.value))
		.flatMap((kind) => kind.mimeTypes ?? []);
}

/**
 * The file extensions the server takes for those MIME types, from its own map (`jpg|jpeg|jpe` to
 * `image/jpeg`). A file's extension is the fallback when the browser reports no type, or its own
 * name for one (`image/vnd.microsoft.icon` for `.ico`); the server checks the file again anyway.
 *
 * @param {string[]|null} mimeTypes Allowed MIME types, or null for any.
 * @returns {string[]|null} Extensions without the dot, or null for any.
 */
function extensionsFor(mimeTypes) {
	if (!mimeTypes) {
		return null;
	}

	return Object.entries(CONFIG.upload?.allowedMimeTypes ?? {})
		.filter(([, mimeType]) => mimeTypes.includes(mimeType))
		.flatMap(([extensions]) => extensions.split('|'));
}

const extensionOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

/**
 * The picker's library: the header, the grid, the details beside it while open, and the footer.
 *
 * @param {object}   props             Component props.
 * @param {Array}    props.coreFields  Core's attachment fields.
 * @param {string[]} props.kinds       Kinds of file allowed.
 * @param {string}   props.title       The modal's title.
 * @param {string}   props.selectLabel The confirm button's text.
 * @param {Function} props.onSelect    Called with the chosen attachment record.
 * @param {Function} props.onClose     Close the modal.
 * @param {number|number[]} props.initialId A file, or files, to start with selected, such as the
 *                                         current value.
 * @param {boolean}  props.multiple    Whether several files can be picked at once.
 * @returns {object} The picker.
 */
const PickerStage = ({
	coreFields,
	kinds,
	title,
	selectLabel,
	onSelect,
	onClose,
	initialId,
	multiple,
}) => {
	const fields = useMemo(() => getFields({ coreFields }), [coreFields]);
	const [view, setView] = useState(initialView);
	const [initialIds] = useState(() =>
		[]
			.concat(initialId ?? [])
			.map(Number)
			.filter(Boolean),
	);
	const [selection, setSelection] = useState(() => initialIds.map(String));
	const [batches, setBatches] = useState(1);
	const [showDetails, setShowDetails] = useState(false);
	const { notifySuccess, notifyError } = useNotices(NOTICE_CONTEXT);

	const copy = useMemo(() => getCopy(kinds.length === 1 && kinds[0] === 'image'), [kinds]);

	// The kind filter offers only the allowed kinds, and none at all when there is just one.
	const viewFields = useMemo(() => {
		const sized = sizeThumbnails(fields, PREVIEW_SIZE + ASSUMED_GAP);

		if (!kinds.length) {
			return sized;
		}

		return sized.map((field) => {
			if (field.id !== KIND_FIELD) {
				return field;
			}

			if (kinds.length === 1) {
				return { ...field, filterBy: false };
			}

			return {
				...field,
				elements: (field.elements ?? []).filter((element) => kinds.includes(element.value)),
				filterBy: { operators: ['isAny'] },
			};
		});
	}, [fields, kinds]);

	const queryView = useMemo(() => withAllowedKinds(view, kinds), [view, kinds]);
	const { items, totalItems, hasMore, isLoading, isLoadingMore, hasLoaded, error, refresh } =
		useMedia(queryView, batches);

	// A file uploaded here is almost always the one being picked, so it is picked as it arrives.
	// Not once the picker has closed: the open file is shared, and a picker opened since owns it.
	const isMounted = useRef(true);
	useEffect(() => {
		isMounted.current = true;
		return () => {
			isMounted.current = false;
		};
	}, []);
	const onUploaded = useCallback(
		(attachment) => {
			refresh();

			if (isMounted.current) {
				const id = String(attachment.id);
				setOpenFile(attachment.id);
				setSelection((current) =>
					multiple ? [...current.filter((entry) => entry !== id), id] : [id],
				);
			}
		},
		[refresh, multiple],
	);
	const {
		uploads,
		addFiles: queueFiles,
		dismiss,
		retry,
		clearDone,
	} = useUploads({
		onUploaded,
	});

	/*
	 * Only files of the allowed kinds are uploaded. The file dialog is told what to accept, but a
	 * drop, or "All files" in the dialog, is not, and a file the picker cannot show would land in the
	 * library unseen. The rest are named in a notice instead.
	 */
	const mimeTypes = useMemo(() => mimeTypesFor(kinds), [kinds]);
	const extensions = useMemo(() => extensionsFor(mimeTypes), [mimeTypes]);
	const accept = mimeTypes && [...mimeTypes, ...extensions.map((ext) => `.${ext}`)].join(',');
	const [rejected, setRejected] = useState([]);
	const addFiles = useCallback(
		(fileList) => {
			const files = Array.from(fileList ?? []);
			const isAllowed = (file) =>
				!mimeTypes || mimeTypes.includes(file.type) || extensions.includes(extensionOf(file.name));

			setRejected(files.filter((file) => !isAllowed(file)).map((file) => file.name));
			queueFiles(files.filter(isAllowed));
		},
		[mimeTypes, extensions, queueFiles],
	);

	// The details panel follows the open file, a module-level value the screen also uses. The
	// picker starts from its own and leaves nothing behind.
	useEffect(() => {
		setOpenFile(initialIds[initialIds.length - 1] || null);

		return () => setOpenFile(null);
	}, [initialIds]);

	// Several picked files are marked on their tiles (see `setPickedFiles`).
	useEffect(() => {
		setPickedFiles(multiple ? selection : []);
	}, [multiple, selection]);
	useEffect(() => () => setPickedFiles([]), []);

	const recordsRef = useRef(null);
	useGridColumns(recordsRef, PREVIEW_SIZE, view.type);

	const onChangeView = useCallback((next) => {
		setView((current) => {
			const resolved = typeof next === 'function' ? next(current) : next;

			if (JSON.stringify(viewToQuery(resolved)) !== JSON.stringify(viewToQuery(current))) {
				setBatches(1);
				recordsRef.current?.closest(SCROLL_ROOT)?.scrollTo({ top: 0 });
			}

			return resolved;
		});
	}, []);

	const hasDoneUploads = uploads.some((upload) => upload.status === 'done');
	const wasLoading = useRef(false);
	useEffect(() => {
		if (wasLoading.current && !isLoading && hasDoneUploads) {
			clearDone();
		}
		wasLoading.current = isLoading;
	}, [isLoading, hasDoneUploads, clearDone]);

	const defaultLayouts = useMemo(() => {
		const { grid, table } = getDefaultLayouts();

		return { grid, table };
	}, []);
	const paginationInfo = useMemo(() => ({ totalItems, totalPages: 1 }), [totalItems]);
	const onLoadMore = useCallback(() => setBatches((count) => count + 1), []);

	const data = useMemo(() => {
		if (!uploads.length) {
			return items;
		}

		const arrived = new Set(items.map((item) => item.id));

		return [
			...uploads.filter((upload) => !arrived.has(upload.attachmentId)).map(uploadToRow),
			...items,
		];
	}, [items, uploads]);

	/*
	 * One file: a click picks it, and ticking a second box moves the pick rather than adding to it.
	 * Several: a click adds the file, or takes it back out, and the ticks are kept as they are.
	 */
	const onClickItem = useCallback(
		(item) => {
			const id = getItemId(item);

			if (!multiple) {
				setOpenFile(item.id);
				startTransition(() => setSelection([id]));
				return;
			}

			// The open file is marked as picked too, so one taken back out is not left open.
			const next = selection.includes(id)
				? selection.filter((entry) => entry !== id)
				: [...selection, id];
			setOpenFile(next.length ? Number(next[next.length - 1]) : null);
			setSelection(next);
		},
		[multiple, selection],
	);

	const onChangeSelection = useCallback(
		(next) => {
			const kept = multiple || !next.length ? next : [next[next.length - 1]];

			setSelection(kept);
			setOpenFile(kept.length ? Number(kept[kept.length - 1]) : null);
		},
		[multiple],
	);

	/*
	 * The selected file, even when it is not in the rows loaded: the current icon from long ago,
	 * or the file picked before the crop step, now that Back has reset the search and the batches.
	 * Read on its own then, so it can still be used and shown in the details. In the view context
	 * for an actor who cannot edit others' files: the current icon is often someone else's, and
	 * core refuses the edit context for it.
	 */
	const focusId = selection[selection.length - 1];
	const listed = items.find((item) => String(item.id) === focusId);
	const unlistedId = !listed && focusId ? Number(focusId) : 0;
	const [unlisted, canUpdate, canDelete] = useSelect(
		(select) => {
			if (!unlistedId) {
				return [null, false, false];
			}
			const store = select(coreStore);
			const can = (action) =>
				!!store.canUser(action, { kind: 'postType', name: 'attachment', id: unlistedId });
			return [
				store.getEntityRecord('postType', 'attachment', unlistedId, RECORD_QUERY) ?? null,
				can('update'),
				can('delete'),
			];
		},
		[unlistedId],
	);
	const fallback = useMemo(
		() => unlisted && { ...unlisted, permissions: { update: canUpdate, delete: canDelete } },
		[unlisted, canUpdate, canDelete],
	);
	const selected = listed ?? fallback;
	const panelItems = useMemo(() => (fallback ? [...items, fallback] : items), [items, fallback]);

	/*
	 * Several files are handed back in the order they were picked. Those not among the rows loaded
	 * (the current gallery's images, say, after a search) are read on their own first.
	 */
	const [isResolving, setIsResolving] = useState(false);
	const confirm = useCallback(async () => {
		if (!multiple) {
			if (selected) {
				onSelect(withEdits(selected));
			}
			return;
		}

		const byId = new Map(items.map((item) => [String(item.id), item]));
		setIsResolving(true);
		try {
			const records = await Promise.all(
				selection.map(
					(id) =>
						byId.get(id) ??
						resolveSelect(coreStore).getEntityRecord(
							'postType',
							'attachment',
							Number(id),
							RECORD_QUERY,
						),
				),
			);
			if (isMounted.current) {
				onSelect(records.filter(Boolean).map(withEdits));
			}
		} finally {
			if (isMounted.current) {
				setIsResolving(false);
			}
		}
	}, [multiple, selected, items, selection, onSelect]);
	const canConfirm = multiple ? selection.length > 0 && !isResolving : !!selected;

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;
	const maxSize = Number(CONFIG.upload.maxUploadFileSize) || 0;

	// As the design has it: what is missing, how to add it, and how big it may be.
	const empty = useMemo(
		() => (
			<div className="admin-redesign__no-results admin-redesign-media-picker__empty">
				<h2>
					{isFiltered ? __('No files match this view', 'admin-redesign-exploration') : copy.empty}
				</h2>
				{isFiltered && (
					<p>
						{__('Try a different search term, or clear the filters.', 'admin-redesign-exploration')}
					</p>
				)}
				{!isFiltered && canUpload() && (
					<>
						<p>{__('Drop files here to upload, or', 'admin-redesign-exploration')}</p>
						<AddMediaButton
							onFiles={addFiles}
							accept={accept}
							multiple={multiple}
							icon={null}
							label={copy.select}
						/>
						{maxSize > 0 && (
							<p className="admin-redesign-media-picker__hint">
								{sprintf(
									/* translators: %s: file size, such as 2 GB. */
									__('Maximum file size: %s', 'admin-redesign-exploration'),
									formatSize(maxSize),
								)}
							</p>
						)}
					</>
				)}
			</div>
		),
		[isFiltered, copy, addFiles, accept, maxSize],
	);

	const isFirstLoad = isLoading && !hasLoaded;
	const records = useMemo(
		() => (
			<DataViews
				data={data}
				fields={viewFields}
				view={view}
				onChangeView={onChangeView}
				actions={NO_ACTIONS}
				defaultLayouts={defaultLayouts}
				paginationInfo={paginationInfo}
				isLoading={isFirstLoad}
				getItemId={getItemId}
				selection={selection}
				onChangeSelection={onChangeSelection}
				onClickItem={onClickItem}
				isItemClickable={isAttachment}
				config={DATAVIEWS_CONFIG}
				empty={empty}
				searchLabel={__('Search media', 'admin-redesign-exploration')}
			/>
		),
		[
			data,
			viewFields,
			view,
			onChangeView,
			defaultLayouts,
			paginationInfo,
			isFirstLoad,
			selection,
			onChangeSelection,
			onClickItem,
			empty,
		],
	);

	// Nothing while the first batch loads, and nothing for an empty library: the empty state says it.
	let countLabel = '';
	if (multiple && selection.length) {
		countLabel = copy.selected(selection.length);
	} else if (selected) {
		countLabel = copy.selected(1);
	} else if (!isLoading && totalItems > 0) {
		countLabel = copy.showing(items.length, totalItems);
	}

	const isUploading = uploads.some(
		(upload) => upload.status === 'uploading' || upload.status === 'error',
	);

	return (
		<div className="admin-redesign-media admin-redesign-media-picker">
			<PickerHeader title={title} onClose={onClose}>
				{canUpload() && (
					<AddMediaButton
						onFiles={addFiles}
						variant="tertiary"
						accept={accept}
						multiple={multiple}
						icon={uploadIcon}
						label={copy.upload}
					/>
				)}
				<Button
					icon={drawerRight}
					label={
						showDetails
							? __('Hide details', 'admin-redesign-exploration')
							: __('Show details', 'admin-redesign-exploration')
					}
					isPressed={showDetails}
					onClick={() => setShowDetails(!showDetails)}
				/>
			</PickerHeader>

			<div className="admin-redesign-media__panels" data-details={showDetails ? 'open' : 'closed'}>
				<div className="admin-redesign-media__library">
					{/*
					 * Two elements, as on the Media screen: a plain block that scrolls, and the
					 * screen's flex column inside it, free to grow. As one element the column was
					 * held to the modal's height, DataViews scrolled inside it instead, and the
					 * end of the list always looked close enough to load the next batch.
					 */}
					<div className="admin-redesign-media-picker__scroll">
						<div className="admin-redesign">
							{error ? (
								<div className="admin-redesign__no-results">
									<h2>{__('The library could not be loaded', 'admin-redesign-exploration')}</h2>
									<Button variant="secondary" onClick={refresh}>
										{__('Try again', 'admin-redesign-exploration')}
									</Button>
								</div>
							) : (
								<div className="admin-redesign__records" ref={recordsRef}>
									{records}
									<LoadMore
										hasMore={hasMore}
										isLoading={isLoadingMore}
										onLoadMore={onLoadMore}
										scrollRoot={SCROLL_ROOT}
									/>
								</div>
							)}
						</div>
					</div>
					{canUpload() && (
						<DropZone
							label={__('Drop files to upload', 'admin-redesign-exploration')}
							onFilesDrop={addFiles}
						/>
					)}
				</div>
				{showDetails && (
					<DetailsPanel
						items={panelItems}
						selectedCount={selection.length}
						fields={fields}
						onClose={() => setShowDetails(false)}
						onRefresh={refresh}
						onDeleted={() => onChangeSelection([])}
						notifySuccess={notifySuccess}
						notifyError={notifyError}
						editTarget="_blank"
					/>
				)}
			</div>

			{rejected.length > 0 && (
				<Notice
					className="admin-redesign-media-picker__notice"
					status="warning"
					onRemove={() => setRejected([])}
				>
					{copy.rejected(rejected)}
				</Notice>
			)}

			<PickerFooter
				start={
					isUploading ? (
						<UploadStatus uploads={uploads} onDismiss={dismiss} onRetry={retry} />
					) : (
						// Polite, so a batch loaded by scrolling is announced by its new count.
						<span className="admin-redesign-media-picker__count" aria-live="polite">
							{countLabel}
						</span>
					)
				}
				end={
					<Button
						variant="primary"
						onClick={confirm}
						disabled={!canConfirm}
						isBusy={isResolving}
						accessibleWhenDisabled
					>
						{selectLabel || __('Select', 'admin-redesign-exploration')}
					</Button>
				}
			/>
			<PickerSnackbars />
		</div>
	);
};

/**
 * The picker's own snackbars, drawn inside the modal.
 *
 * The details panel reports through snackbars ("URL copied", a failed save). The page's list sits
 * in a layout that isolates its stacking, so no z-index lifts it over a modal; the picker sends its
 * notices to a context of its own and draws them here instead. Whatever is left when it closes
 * goes with it.
 *
 * @returns {object} The snackbar list.
 */
function PickerSnackbars() {
	const notices = useSelect((select) => select(noticesStore).getNotices(NOTICE_CONTEXT), []);
	const snackbars = useMemo(
		() => notices.filter(({ type }) => type === 'snackbar').slice(-3),
		[notices],
	);
	const { removeNotice, removeAllNotices } = useDispatch(noticesStore);

	useEffect(() => () => removeAllNotices('snackbar', NOTICE_CONTEXT), [removeAllNotices]);

	return (
		<SnackbarList
			className="admin-redesign-media-picker__snackbars"
			notices={snackbars}
			onRemove={(id) => removeNotice(id, NOTICE_CONTEXT)}
		/>
	);
}

/**
 * The picker, once core's attachment fields have loaded.
 *
 * @param {object}   props             Component props.
 * @param {string[]} [props.kinds]     Kinds of file allowed, such as `[ 'image' ]`. Empty for any.
 * @param {string}   props.title       The modal's title, drawn in the picker's own header.
 * @param {string}   [props.selectLabel] The confirm button's text.
 * @param {Function} props.onSelect    Called with the chosen attachment's REST record.
 * @param {Function} props.onClose     Close the modal.
 * @param {number|number[]} [props.initialId] A file, or files, to start with selected.
 * @param {boolean}  [props.multiple] Whether several files can be picked; `onSelect` then gets an
 *                                    array of records.
 * @returns {object} The picker.
 */
export default function MediaPicker({ kinds = [], ...props }) {
	const { fields, isLoading, error } = useEntityConfig('postType', 'attachment');
	// Stable, so a caller's inline array does not reset the view on every render.
	const [lockedKinds] = useState(kinds);

	if (isLoading || error || !fields.length) {
		return (
			<div className="admin-redesign-media-picker">
				<PickerHeader title={props.title} onClose={props.onClose} />
				<div className="admin-redesign-media-picker--status">
					{isLoading ? (
						<Spinner />
					) : (
						<p>{error || __('The library could not be loaded.', 'admin-redesign-exploration')}</p>
					)}
				</div>
			</div>
		);
	}

	return (
		<SlotFillProvider>
			<UploadQueueProvider>
				<PickerStage coreFields={fields} kinds={lockedKinds} {...props} />
			</UploadQueueProvider>
		</SlotFillProvider>
	);
}
