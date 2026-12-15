/**
 * Media screen — content module.
 *
 * A DataViews application over core's `/wp/v2/media`, replacing the `upload.php` Media Library.
 *
 * Three things shape it. The grid is dense: a library is scanned, so a screen should hold a lot of
 * it. The details are beside the library rather than behind a click: selecting a file shows it,
 * plays it and lets its fields be edited in a panel of its own, and the library stays where it was.
 * And an upload is visible from the moment it starts: files dropped anywhere on the screen get a
 * tile at the front of the grid at once, and the header says how many are still on their way.
 *
 * Search, sort and every filter run on the server and round-trip through the URL. The library loads
 * in batches as it is scrolled, and a return to the page goes back to where it was left.
 * Layout, columns, sort, page size and tile size are remembered per user.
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
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { DataViews } from '@wordpress/dataviews';
import { Button, DropZone, SlotFillProvider, Spinner } from '@wordpress/components';
import { store as preferencesStore } from '@wordpress/preferences';
import { drawerRight } from '@wordpress/icons';
// @wordpress/route is a core-provided script module resolved at runtime via WP's import map (left as
// a bare ESM import by the module pass, never bundled), so it is intentionally not a package
// dependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { useNavigate, useSearch } from '@wordpress/route';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import CountSubtitle from '../../admin-shared/count-subtitle';
import useEntityConfig from '../../admin-shared/entity-config';
import { formatNumber } from '../../admin-shared/format-number';
import { isSameSearch } from '../../admin-shared/is-same-search';
import useNotices from '../../admin-shared/use-notices';
import usePersistedView, { PREFERENCES_SCOPE } from '../../admin-shared/use-persisted-view';
import { CONFIG, canUpload } from './config';
import getFields, { sizeThumbnails } from './fields';
import getActions from './actions';
import useMedia, { viewToQuery } from './use-media';
import useScrollMemory, { readScrollMemory } from './use-scroll-memory';
import QuickViews from './quick-views';
import { getOpenFile, setOpenFile } from './open-file';
import useUploads, { UploadQueueProvider, isUpload, uploadToRow } from './use-uploads';
import UploadStatus from './upload-status';
import DetailsPanel from './details-panel';
import { getDefaultLayouts } from './layouts';
import { PER_PAGE_SIZES, PREFERENCE_KEY, searchFromView, viewFromSearch } from './view-url';
import { HeaderActionsSlot, PageExtrasSlot } from './slots';
import {
	ASSUMED_GAP,
	AddMediaButton,
	DEFAULT_PREVIEW_SIZE,
	LoadMore,
	useGridColumns,
} from './library-parts';
// DataViews is bundled from node_modules (it is not a WP classic global), so its stylesheet is
// bundled with it: MediaScreen denies the core stylesheets that ship a different copy, and this is
// the only DataViews CSS on the page.
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/dataviews-screen.css';
import './admin.css';

/**
 * Preference key for whether the details panel is open. Beside the view, not in it: the panel is
 * part of the screen, not of how the list is drawn.
 */
const DETAILS_PREFERENCE = `${PREFERENCE_KEY}-details`;

/**
 * How long the details panel takes to leave. Matches the exit transition in `admin.css`, with a
 * little slack: the panel is unmounted when this runs out.
 */
const DETAILS_EXIT_MS = 180;

/**
 * Whether the details panel is open, and a way to change that.
 *
 * Only the components that draw the panel and its toggle call this. The library does not, on
 * purpose: opening the panel must not re-render a grid of images, which is what made the toggle
 * respond late.
 *
 * @returns {[boolean, Function]} The state and its setter.
 */
function useDetailsOpen() {
	const isOpen = useSelect(
		(select) => select(preferencesStore).get(PREFERENCES_SCOPE, DETAILS_PREFERENCE) !== false,
		[],
	);
	const { set } = useDispatch(preferencesStore);
	const setOpen = useCallback(
		(next) => set(PREFERENCES_SCOPE, DETAILS_PREFERENCE, next),
		[set],
	);

	return [isOpen, setOpen];
}

/**
 * The header button that opens and closes the details panel.
 *
 * @returns {object} The button.
 */
const DetailsToggle = () => {
	const [isOpen, setOpen] = useDetailsOpen();

	return (
		<Button
			icon={drawerRight}
			label={
				isOpen
					? __('Hide details', 'admin-redesign-exploration')
					: __('Show details', 'admin-redesign-exploration')
			}
			isPressed={isOpen}
			onClick={() => setOpen(!isOpen)}
		/>
	);
};

/**
 * The two panels: the library, and the details beside it while they are open.
 *
 * `library` and `details` arrive as elements the stage has already created, so a change of the
 * open state re-renders this component and nothing inside the library.
 *
 * Closing keeps the details mounted for the length of their exit, marked `closing`: the library
 * takes the full width at once and the panel leaves over it. Reopening during that time just
 * turns it around.
 *
 * @param {object} props         Component props.
 * @param {object} props.library The library panel.
 * @param {object} props.details The details panel.
 * @returns {object} The panels.
 */
const Panels = ({ library, details }) => {
	const [isOpen] = useDetailsOpen();
	// Stays true for the length of the exit after `isOpen` has gone false.
	const [isMounted, setIsMounted] = useState(isOpen);

	useEffect(() => {
		if (isOpen) {
			setIsMounted(true);
			return undefined;
		}

		const timer = setTimeout(() => setIsMounted(false), DETAILS_EXIT_MS);

		return () => clearTimeout(timer);
	}, [isOpen]);

	// The panel's transitions are for opening and closing it, not for arriving on the page with it
	// open, so they are switched on a frame after the first paint.
	const [isReady, setIsReady] = useState(false);

	useEffect(() => {
		const frame = requestAnimationFrame(() => setIsReady(true));

		return () => cancelAnimationFrame(frame);
	}, []);

	let state = 'closed';

	if (isOpen) {
		state = 'open';
	} else if (isMounted) {
		state = 'closing';
	}

	return (
		// Two elements, because a container query cannot restyle the container it measures: the
		// outer one is measured, the inner one is the grid that changes shape when it is narrow.
		<div className="admin-redesign-media">
			<div
				className="admin-redesign-media__panels"
				data-details={state}
				data-ready={isReady ? '' : undefined}
			>
				{library}
				{state !== 'closed' && details}
				{/* Keeps the library from becoming the last child when the details leave, which
				    makes Safari restyle the whole library. */}
				<span hidden />
			</div>
		</div>
	);
};

/**
 * What the library shows when it has nothing to show.
 *
 * @param {object}   props            Component props.
 * @param {boolean}  props.isFiltered Whether a search or filter is narrowing the library.
 * @param {Function} props.onFiles    Called with files chosen to upload.
 * @returns {object} Empty state.
 */
const EmptyState = ({ isFiltered, onFiles }) => (
	<div className="admin-redesign__no-results">
		<h2>
			{isFiltered
				? __('No files match this view', 'admin-redesign-exploration')
				: __('The library is empty', 'admin-redesign-exploration')}
		</h2>
		<p>
			{isFiltered
				? __('Try a different search term, or clear the filters.', 'admin-redesign-exploration')
				: __(
						'Drop files anywhere on this screen to upload them, or choose them from your device.',
						'admin-redesign-exploration',
					)}
		</p>
		{!isFiltered && canUpload() && <AddMediaButton onFiles={onFiles} />}
	</div>
);

/*
 * Props DataViews is given on every render. Kept at module scope so they are the same values each
 * time: a click on a tile re-renders the library, and anything that looks new makes that cost more.
 */
const getItemId = (item) => String(item.id);
const isAttachment = (item) => !isUpload(item);
const DATAVIEWS_CONFIG = { perPageSizes: PER_PAGE_SIZES };

const MediaStage = ({ coreFields, coreActions }) => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them without
	// declaring a per-route schema.
	const routerSearch = useSearch({ strict: false });

	const fields = useMemo(() => getFields({ coreFields }), [coreFields]);
	const fieldIds = useMemo(() => fields.map((field) => field.id), [fields]);

	const [view, setView] = useState(() => viewFromSearch(routerSearch, fieldIds));
	const [selection, setSelection] = useState([]);

	usePersistedView(PREFERENCE_KEY, view);

	const { notifySuccess, notifyError } = useNotices();
	// The library loads a batch at a time as it is scrolled. A return to the page (the back
	// button, a reload) starts with as many batches as it had, so the old position exists to go to.
	const queryKey = useMemo(() => JSON.stringify(viewToQuery(view)), [view]);
	const [remembered] = useState(() => readScrollMemory(queryKey));
	const [batches, setBatches] = useState(remembered?.batches ?? 1);

	const { items, totalItems, hasMore, isLoading, isLoadingMore, hasLoaded, error, refresh } =
		useMedia(view, batches);
	const { uploads, addFiles, dismiss, retry, clearDone } = useUploads({ onUploaded: refresh });

	// Written here, read elsewhere: see `useDetailsOpen` for why the stage does not subscribe.
	// Read at call time instead, because every write is saved to the actor's account: a click on a
	// tile opens the panel, and with the panel already open it was a request per click.
	const registry = useRegistry();
	const { set: setPreference } = useDispatch(preferencesStore);
	const setDetailsOpen = useCallback(
		(isOpen) => {
			const wasOpen =
				registry.select(preferencesStore).get(PREFERENCES_SCOPE, DETAILS_PREFERENCE) !== false;

			if (wasOpen !== isOpen) {
				setPreference(PREFERENCES_SCOPE, DETAILS_PREFERENCE, isOpen);
			}
		},
		[registry, setPreference],
	);

	const recordsRef = useRef(null);
	useScrollMemory({
		ref: recordsRef,
		queryKey,
		batches,
		isSettled: !isLoading && !isLoadingMore,
		restore: remembered?.top,
	});
	useGridColumns(recordsRef, view.layout?.previewSize ?? DEFAULT_PREVIEW_SIZE, view.type);

	/*
	 * The view is the single source of truth, so every change goes to state AND to the URL.
	 * `replace` keeps the browser history from filling up with one entry per keystroke in the search
	 * box. See the Themes screen for why the navigation is skipped when the encoded search has not
	 * changed, and why it opts out of the router's view transition.
	 */
	// Read through refs, so the handler is the same function for the life of the screen. DataViews
	// re-renders everything when a prop changes, and this one would otherwise change with every
	// view and every URL update, the URL update being one this handler itself causes.
	const viewRef = useRef(view);
	viewRef.current = view;
	const routerSearchRef = useRef(routerSearch);
	routerSearchRef.current = routerSearch;

	const onChangeView = useCallback(
		(nextView) => {
			const view = viewRef.current; // eslint-disable-line no-shadow -- the current view, at call time.
			const resolved = typeof nextView === 'function' ? nextView(view) : nextView;

			setView(resolved);

			// A different search, filter or sort is a different list, read from its start.
			if (JSON.stringify(viewToQuery(resolved)) !== JSON.stringify(viewToQuery(view))) {
				setBatches(1);
				recordsRef.current?.closest('.admin-redesign-boot-content')?.scrollTo({ top: 0 });
			}

			const nextSearch = searchFromView(resolved, fieldIds);

			if (!isSameSearch(nextSearch, routerSearchRef.current)) {
				void navigate({
					to: '/',
					search: nextSearch,
					replace: true,
					viewTransition: false,
				});
			}
		},
		[navigate, fieldIds],
	);

	// What DataViews draws with: the thumbnail fetched for the tile size. A tile is stretched
	// past its preview size to fill the row, by at most about the gap the column count assumes,
	// since the gap drawn here is a smaller one.
	const previewSize = view.layout?.previewSize ?? DEFAULT_PREVIEW_SIZE;
	const viewFields = useMemo(
		() => sizeThumbnails(fields, previewSize + ASSUMED_GAP),
		[fields, previewSize],
	);

	const actions = useMemo(
		() => getActions({ coreActions, onRefresh: refresh, notifySuccess, notifyError }),
		[coreActions, refresh, notifySuccess, notifyError],
	);

	// The registry runs through a JS filter, so it is resolved once per mount rather than at module
	// scope — a plugin's `addFilter` may not have run when this module is evaluated.
	const defaultLayouts = useMemo(() => getDefaultLayouts(), []);

	/*
	 * A finished upload keeps its tile until the list has been read again, so the tile is replaced
	 * by the real row rather than vanishing and coming back. `refresh()` runs when a file finishes
	 * (see `useUploads`); the next time the list settles, the finished tiles have done their job.
	 */
	const hasDoneUploads = uploads.some((upload) => upload.status === 'done');
	const wasLoading = useRef(false);
	useEffect(() => {
		if (wasLoading.current && !isLoading && hasDoneUploads) {
			clearDone();
		}
		wasLoading.current = isLoading;
	}, [isLoading, hasDoneUploads, clearDone]);

	const onLoadMore = useCallback(() => setBatches((count) => count + 1), []);

	// One page, as far as DataViews is concerned: the footer keeps its count and its bulk actions
	// and has no pager to draw.
	const paginationInfo = useMemo(() => ({ totalItems, totalPages: 1 }), [totalItems]);

	// Uploads lead the list whatever the sort: they are what the actor is watching for.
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
	 * A click opens the file and ticks it, in that order (see `open-file.js`). Opening is what the
	 * click is for and re-renders only the panel, so it happens at once; the tick re-renders every
	 * tile, so it is a transition React can spread over the frames that follow. The stylesheet
	 * draws the open file as ticked in the meantime.
	 */
	const onClickItem = useCallback(
		(item) => {
			setOpenFile(item.id);
			setDetailsOpen(true);
			startTransition(() => setSelection([getItemId(item)]));
		},
		[setDetailsOpen],
	);

	// The checkboxes keep the panel in step: one ticked file is the open one, and a file that is
	// unticked stops being open, so the open file is always a ticked one.
	const onChangeSelection = useCallback((next) => {
		setSelection(next);

		if (next.length === 1) {
			setOpenFile(Number(next[0]));
		} else if (!next.includes(String(getOpenFile()))) {
			setOpenFile(null);
		}
	}, []);

	const onDeleted = useCallback(() => {
		setOpenFile(null);
		setSelection([]);
	}, []);

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;
	const empty = useMemo(
		() => <EmptyState isFiltered={isFiltered} onFiles={addFiles} />,
		[isFiltered, addFiles],
	);

	const subtitle = (
		<CountSubtitle
		isLoading={isLoading}
		label={sprintf(
			/* translators: 1: number of files shown, 2: total number of files. */
			_n(
				'Showing %1$s of %2$s file',
				'Showing %1$s of %2$s files',
				paginationInfo.totalItems,
				'admin-redesign-exploration',
			),
			formatNumber(items.length),
			formatNumber(paginationInfo.totalItems),
		)}
		/>
	);

	const actionsRegion = (
		<>
			<UploadStatus uploads={uploads} onDismiss={dismiss} onRetry={retry} />
			{!!CONFIG.classicUrl && (
				<Button variant="tertiary" href={CONFIG.classicUrl}>
					{__('Classic view', 'admin-redesign-exploration')}
				</Button>
			)}
			<HeaderActionsSlot />
			{canUpload() && <AddMediaButton onFiles={addFiles} />}
			<DetailsToggle />
		</>
	);

	/*
	 * The DataViews element, kept between renders while nothing it is given has changed. React
	 * skips a subtree whose element is the same object, which is the only way to keep DataViews
	 * from re-rendering every tile each time this component renders for a reason of its own: the
	 * URL catching up with the view, an upload's status, the count in the header.
	 */
	const isFirstLoad = isLoading && !hasLoaded;
	const records = useMemo(
		() => (
			<DataViews
				data={data}
				fields={viewFields}
				view={view}
				onChangeView={onChangeView}
				actions={actions}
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
			actions,
			defaultLayouts,
			paginationInfo,
			isFirstLoad,
			selection,
			onChangeSelection,
			onClickItem,
			empty,
		],
	);

	const library = (
		<div className="admin-redesign-media__library" data-layout={view.type}>
			<AdminPageLayout
				title={CONFIG.pageTitle || __('Media Library', 'admin-redesign-exploration')}
				subtitle={subtitle}
				navigation={<QuickViews view={view} onChangeView={onChangeView} />}
				actions={actionsRegion}
				// DataViews owns its own 16–48px toolbar/footer chrome; the page's base padding
				// would otherwise double up with it (see boot-layout.css).
				contentClassName="admin-redesign-boot-content--flush"
			>
				<div className="admin-redesign">
					{error && (
						<div className="admin-redesign__no-results">
							<h2>{__('The library could not be loaded', 'admin-redesign-exploration')}</h2>
							<Button variant="secondary" onClick={refresh}>
								{__('Try again', 'admin-redesign-exploration')}
							</Button>
						</div>
					)}

					{!error && (
						<div className="admin-redesign__records" ref={recordsRef}>
							{records}
							<LoadMore hasMore={hasMore} isLoading={isLoadingMore} onLoadMore={onLoadMore} />
						</div>
					)}

					<PageExtrasSlot />
				</div>
			</AdminPageLayout>

			{canUpload() && (
				<DropZone
					label={__('Drop files to upload', 'admin-redesign-exploration')}
					onFilesDrop={addFiles}
				/>
			)}
		</div>
	);

	const details = (
		<DetailsPanel
			items={items}
			selectedCount={selection.length}
			fields={fields}
			onClose={() => setDetailsOpen(false)}
			onRefresh={refresh}
			onDeleted={onDeleted}
			notifySuccess={notifySuccess}
			notifyError={notifyError}
		/>
	);

	return <Panels library={library} details={details} />;
};

/**
 * The stage is a COMPONENT, not an element: boot renders `<Stage />`, and exporting an element
 * crashes with "Element type is invalid".
 *
 * The fields and actions come from core's entity registries over REST (preloaded, see `page.json`),
 * so the library mounts once they are in: the view it opens with is validated against them.
 *
 * @returns {object} The page.
 */
const MediaPage = () => {
	const { fields, actions, isLoading, error } = useEntityConfig('postType', 'attachment');

	if (isLoading || error || !fields.length) {
		return (
			<AdminPageLayout title={CONFIG.pageTitle || __('Media Library', 'admin-redesign-exploration')}>
				{isLoading ? (
					<Spinner />
				) : (
					<div className="admin-redesign__no-results">
						<h2>{__('The library could not be loaded', 'admin-redesign-exploration')}</h2>
						<p>
							{error ||
								__(
									'This version of WordPress does not describe media fields in a way this screen can read.',
									'admin-redesign-exploration',
								)}
						</p>
						{!!CONFIG.classicUrl && (
							<Button variant="secondary" href={CONFIG.classicUrl}>
								{__('Use the classic media library', 'admin-redesign-exploration')}
							</Button>
						)}
					</div>
				)}
			</AdminPageLayout>
		);
	}

	return (
		<SlotFillProvider>
			<UploadQueueProvider>
				<MediaStage coreFields={fields} coreActions={actions} />
			</UploadQueueProvider>
		</SlotFillProvider>
	);
};

export const stage = withColorScheme(MediaPage);
