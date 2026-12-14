/**
 * The Media Library as a picker, for a control on another screen that needs one file.
 *
 * The same library as the Media screen, not a second one: the dense grid that loads as it scrolls,
 * server-side search and filters, uploads that show up as tiles the moment they are dropped, and
 * the details panel beside the grid, where alt text and title can be fixed before the file is used.
 * What is different is what a picker needs: one file at a time, the view kept in the component
 * rather than the URL, an optional lock to one kind of file, and a footer with the button that
 * hands the file back.
 *
 * It draws the body only. The caller owns the `Modal`, so a step that comes after picking (the
 * Site Icon's cropper) can take its place without the modal closing and opening again.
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
import { Button, DropZone, SlotFillProvider, Spinner } from '@wordpress/components';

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
import { setOpenFile } from './open-file';
import { KIND_FIELD, PER_PAGE_SIZES } from './view-url';
import { ASSUMED_GAP, AddMediaButton, LoadMore, useGridColumns } from './library-parts';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/dataviews-screen.css';
import './admin.css';
import './media-picker.css';

const SCROLL_ROOT = '.admin-redesign-media-picker__scroll';
const PREVIEW_SIZE = 120;
const DATAVIEWS_CONFIG = { perPageSizes: PER_PAGE_SIZES };
const NO_ACTIONS = [];
const getItemId = (item) => String(item.id);
const isAttachment = (item) => !isUpload(item);

/**
 * The view the picker opens with: the screen's dense grid, newest first, locked to the kinds the
 * caller allows. Not the actor's remembered Media screen view: that one is for managing a library,
 * this one is for finding a file in it.
 *
 * @param {string[]} kinds Kinds of file to lock the view to, or none for every kind.
 * @returns {object} DataViews view.
 */
function initialView(kinds) {
	const grid = getDefaultLayouts().grid ?? {};

	return {
		type: 'grid',
		...grid,
		layout: { ...grid.layout, previewSize: PREVIEW_SIZE },
		search: '',
		page: 1,
		perPage: PER_PAGE_SIZES[1] ?? 48,
		sort: { field: 'date', direction: 'desc' },
		filters: kinds.length
			? [{ field: KIND_FIELD, operator: 'isAny', value: kinds, isLocked: true }]
			: [],
	};
}

/**
 * The `accept` an upload button needs for the allowed kinds.
 *
 * @param {string[]} kinds Kinds of file.
 * @returns {string|undefined} Comma-separated MIME types, or undefined for any file.
 */
function acceptFor(kinds) {
	if (!kinds.length) {
		return undefined;
	}

	return CONFIG.kinds
		.filter((kind) => kinds.includes(kind.value))
		.flatMap((kind) => kind.mimeTypes ?? [])
		.join(',');
}

/**
 * The picker's library: the grid, the details beside it, and the footer.
 *
 * @param {object}   props             Component props.
 * @param {Array}    props.coreFields  Core's attachment fields.
 * @param {string[]} props.kinds       Kinds of file allowed.
 * @param {string}   props.selectLabel The confirm button's text.
 * @param {Function} props.onSelect    Called with the chosen attachment record.
 * @param {Function} props.onCancel    Called when the picker is dismissed.
 * @param {number}   props.initialId   A file to start with selected, such as the current value.
 * @returns {object} The picker.
 */
const PickerStage = ({ coreFields, kinds, selectLabel, onSelect, onCancel, initialId }) => {
	const fields = useMemo(() => getFields({ coreFields }), [coreFields]);
	const [view, setView] = useState(() => initialView(kinds));
	const [selection, setSelection] = useState(() => (initialId ? [String(initialId)] : []));
	const [batches, setBatches] = useState(1);
	const { notifySuccess, notifyError } = useNotices();

	const { items, totalItems, hasMore, isLoading, isLoadingMore, hasLoaded, error, refresh } =
		useMedia(view, batches);

	// A file uploaded here is almost always the one being picked, so it is picked as it arrives.
	const onUploaded = useCallback(
		(attachment) => {
			refresh();
			setOpenFile(attachment.id);
			setSelection([String(attachment.id)]);
		},
		[refresh],
	);
	const { uploads, addFiles, dismiss, retry, clearDone } = useUploads({
		onUploaded,
	});

	// The details panel follows the open file, a module-level value the screen also uses. The
	// picker starts from its own and leaves nothing behind.
	useEffect(() => {
		setOpenFile(initialId || null);

		return () => setOpenFile(null);
	}, [initialId]);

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

	const viewFields = useMemo(() => sizeThumbnails(fields, PREVIEW_SIZE + ASSUMED_GAP), [fields]);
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

	// One file: a click picks it, and ticking a second box moves the pick rather than adding to it.
	const onClickItem = useCallback((item) => {
		setOpenFile(item.id);
		startTransition(() => setSelection([getItemId(item)]));
	}, []);

	const onChangeSelection = useCallback((next) => {
		const last = next.length ? [next[next.length - 1]] : [];

		setSelection(last);
		setOpenFile(last.length ? Number(last[0]) : null);
	}, []);

	const selected = items.find((item) => String(item.id) === selection[0]);

	const confirm = useCallback(() => {
		if (selected) {
			onSelect(selected);
		}
	}, [selected, onSelect]);

	const isFiltered = !!view.search || (view.filters ?? []).some((filter) => !filter.isLocked);
	const accept = acceptFor(kinds);

	const empty = useMemo(
		() => (
			<div className="admin-redesign__no-results">
				<h2>
					{isFiltered
						? __('No files match this view', 'admin-redesign-exploration')
						: __('Nothing to choose from yet', 'admin-redesign-exploration')}
				</h2>
				<p>
					{isFiltered
						? __('Try a different search term, or clear the filters.', 'admin-redesign-exploration')
						: __(
								'Drop a file here to upload it, or choose one from your device.',
								'admin-redesign-exploration',
							)}
				</p>
			</div>
		),
		[isFiltered],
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

	return (
		<div className="admin-redesign-media admin-redesign-media-picker">
			<div className="admin-redesign-media__panels" data-details="open" data-ready="">
				<div className="admin-redesign-media__library">
					<div className="admin-redesign-media-picker__scroll admin-redesign">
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
					{canUpload() && (
						<DropZone
							label={__('Drop files to upload', 'admin-redesign-exploration')}
							onFilesDrop={addFiles}
						/>
					)}
				</div>
				<DetailsPanel
					items={items}
					selectedCount={selection.length}
					fields={fields}
					onClose={() => onChangeSelection([])}
					onRefresh={refresh}
					onDeleted={() => onChangeSelection([])}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
				/>
			</div>

			<div className="admin-redesign-media-picker__footer">
				<div className="admin-redesign-media-picker__footer-start">
					{canUpload() && (
						<AddMediaButton
							onFiles={addFiles}
							variant="secondary"
							accept={accept}
							multiple={false}
						/>
					)}
					<UploadStatus uploads={uploads} onDismiss={dismiss} onRetry={retry} />
					<span className="admin-redesign-media-picker__count">
						{!isLoading &&
							sprintf(
								/* translators: %s: number of files. */
								_n('%s file', '%s files', totalItems, 'admin-redesign-exploration'),
								formatNumber(totalItems),
							)}
					</span>
				</div>
				<div className="admin-redesign-media-picker__footer-end">
					<Button variant="tertiary" onClick={onCancel}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
					<Button variant="primary" onClick={confirm} disabled={!selected} accessibleWhenDisabled>
						{selectLabel || __('Select', 'admin-redesign-exploration')}
					</Button>
				</div>
			</div>
		</div>
	);
};

/**
 * The picker, once core's attachment fields have loaded.
 *
 * @param {object}   props             Component props.
 * @param {string[]} [props.kinds]     Kinds of file allowed, such as `[ 'image' ]`. Empty for any.
 * @param {string}   [props.selectLabel] The confirm button's text.
 * @param {Function} props.onSelect    Called with the chosen attachment's REST record.
 * @param {Function} props.onCancel    Called when the picker is dismissed.
 * @param {number}   [props.initialId] A file to start with selected.
 * @returns {object} The picker.
 */
export default function MediaPicker({ kinds = [], ...props }) {
	const { fields, isLoading, error } = useEntityConfig('postType', 'attachment');
	// Stable, so a caller's inline array does not reset the view on every render.
	const [lockedKinds] = useState(kinds);

	if (isLoading) {
		return (
			<div className="admin-redesign-media-picker admin-redesign-media-picker--status">
				<Spinner />
			</div>
		);
	}

	if (error || !fields.length) {
		return (
			<div className="admin-redesign-media-picker admin-redesign-media-picker--status">
				<p>{error || __('The library could not be loaded.', 'admin-redesign-exploration')}</p>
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
