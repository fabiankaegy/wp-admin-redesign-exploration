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
 * Search, sort, pagination and every filter run on the server and round-trip through the URL.
 * Layout, columns, sort, page size and tile size are remembered per user.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { useDispatch, useSelect } from '@wordpress/data';
import { DataViews } from '@wordpress/dataviews';
import { Button, DropZone, FormFileUpload, SlotFillProvider, Spinner } from '@wordpress/components';
import { store as preferencesStore } from '@wordpress/preferences';
import { drawerRight, upload as uploadIcon } from '@wordpress/icons';
// @wordpress/route is a core-provided script module resolved at runtime via WP's import map (left as
// a bare ESM import by the module pass, never bundled), so it is intentionally not a package
// dependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { useNavigate, useSearch } from '@wordpress/route';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import CountSubtitle from '../../admin-shared/count-subtitle';
import useEntityConfig from '../../admin-shared/entity-config';
import { formatNumber } from '../../admin-shared/format-number';
import { isSameSearch } from '../../admin-shared/is-same-search';
import useNotices from '../../admin-shared/use-notices';
import usePersistedView, { PREFERENCES_SCOPE } from '../../admin-shared/use-persisted-view';
import { CONFIG, canUpload } from './config';
import getFields from './fields';
import getActions from './actions';
import useMedia from './use-media';
import useUploads, { UploadQueueProvider, isUpload, uploadToRow } from './use-uploads';
import UploadStatus from './upload-status';
import DetailsPanel from './details-panel';
import { getDefaultLayouts } from './layouts';
import { PER_PAGE_SIZES, PREFERENCE_KEY, searchFromView, viewFromSearch } from './view-url';
import { HeaderActionsSlot, PageExtrasSlot } from './slots';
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
 * The tile size the grid uses when the view does not name one, and the gap its own arithmetic
 * assumes between tiles. Both are DataViews' constants, repeated here because the column count
 * below has to come out the same as the one DataViews computes.
 */
const DEFAULT_PREVIEW_SIZE = 230;
const ASSUMED_GAP = 32;

/**
 * Keep the grid's column count in a CSS variable, updated in the same frame its width changes.
 *
 * DataViews counts columns from a width it stores in React state, so its count arrives a few
 * frames after the layout it belongs to. In between, the old number of columns is stretched or
 * squeezed into the new width and then jumps. That is what made opening the details panel, and
 * resizing the window, look broken.
 *
 * A ResizeObserver callback runs after layout and before paint, and a style it writes is laid out
 * in that same frame. So this does the same sum DataViews does, on the same element, and writes
 * the answer straight to the DOM. `admin.css` lays the tiles out from the variable, and the count
 * DataViews reaches a moment later is the same number, so nothing moves when it lands.
 *
 * @param {object} ref         Ref to an element that contains the grid.
 * @param {number} previewSize The view's tile size.
 * @param {string} layoutType  The view's layout, so the grid is found again after a switch.
 */
function useGridColumns(ref, previewSize, layoutType) {
	useEffect(() => {
		const host = ref.current;

		if (!host || typeof ResizeObserver !== 'function') {
			return undefined;
		}

		let observed = null;

		const sizes = new ResizeObserver(([entry]) => {
			const width = Math.floor(entry.borderBoxSize[0].inlineSize);
			const columns = Math.max(
				1,
				Math.floor((width + ASSUMED_GAP) / (previewSize + ASSUMED_GAP)),
			);

			host.style.setProperty('--admin-redesign-media-columns', String(columns));
		});

		// The grid element is DataViews' to create and replace (loading, empty, a layout
		// switch), so it is looked for again whenever the tree under the host changes.
		const attach = () => {
			const grid = host.querySelector('.dataviews-view-grid');

			if (grid === observed) {
				return;
			}

			sizes.disconnect();
			observed = grid;

			if (grid) {
				sizes.observe(grid, { box: 'border-box' });
			} else {
				host.style.removeProperty('--admin-redesign-media-columns');
			}
		};

		const tree = new MutationObserver(attach);

		tree.observe(host, { childList: true, subtree: true });
		attach();

		return () => {
			tree.disconnect();
			sizes.disconnect();
		};
	}, [ref, previewSize, layoutType]);
}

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
			<div className="admin-redesign-media__panels" data-details={state}>
				{library}
				{state !== 'closed' && details}
			</div>
		</div>
	);
};

/**
 * The "Add media" button: a file input behind a button.
 *
 * @param {object}   props          Component props.
 * @param {Function} props.onFiles  Called with the chosen files.
 * @param {string}   [props.variant] Button variant.
 * @returns {object} The button.
 */
const AddMediaButton = ({ onFiles, variant = 'primary' }) => (
	<FormFileUpload
		multiple
		onChange={(event) => {
			onFiles(event.currentTarget.files);
			// The same file can be chosen twice in a row only if the input forgets the first.
			event.currentTarget.value = '';
		}}
		render={({ openFileDialog }) => (
			<Button variant={variant} icon={uploadIcon} onClick={openFileDialog}>
				{__('Add media', 'admin-redesign-exploration')}
			</Button>
		)}
	/>
);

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
	const { items, paginationInfo, isLoading, hasLoaded, error, refresh } = useMedia(view);
	const { uploads, addFiles, dismiss, clearDone } = useUploads({ onUploaded: refresh });

	// Written here, read elsewhere: see `useDetailsOpen` for why the stage does not subscribe.
	const { set: setPreference } = useDispatch(preferencesStore);
	const setDetailsOpen = useCallback(
		(isOpen) => setPreference(PREFERENCES_SCOPE, DETAILS_PREFERENCE, isOpen),
		[setPreference],
	);

	const recordsRef = useRef(null);
	useGridColumns(recordsRef, view.layout?.previewSize ?? DEFAULT_PREVIEW_SIZE, view.type);

	/*
	 * The view is the single source of truth, so every change goes to state AND to the URL.
	 * `replace` keeps the browser history from filling up with one entry per keystroke in the search
	 * box. See the Themes screen for why the navigation is skipped when the encoded search has not
	 * changed, and why it opts out of the router's view transition.
	 */
	const onChangeView = useCallback(
		(nextView) => {
			const resolved = typeof nextView === 'function' ? nextView(view) : nextView;

			setView(resolved);

			const nextSearch = searchFromView(resolved, fieldIds);

			if (!isSameSearch(nextSearch, routerSearch)) {
				void navigate({
					to: '/',
					search: nextSearch,
					replace: true,
					viewTransition: false,
				});
			}
		},
		[navigate, view, routerSearch, fieldIds],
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

	// Uploads lead the first page whatever the sort: they are what the actor is watching for.
	const data = useMemo(() => {
		if ((view.page ?? 1) > 1 || !uploads.length) {
			return items;
		}

		const arrived = new Set(items.map((item) => item.id));

		return [
			...uploads.filter((upload) => !arrived.has(upload.attachmentId)).map(uploadToRow),
			...items,
		];
	}, [items, uploads, view.page]);

	const selected = useMemo(
		() => items.filter((item) => selection.includes(String(item.id))),
		[items, selection],
	);

	const onClickItem = useCallback(
		(item) => {
			setSelection([String(item.id)]);
			setDetailsOpen(true);
		},
		[setDetailsOpen],
	);

	const onDeleted = useCallback(() => setSelection([]), []);

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;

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
			<UploadStatus uploads={uploads} onDismiss={dismiss} />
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

	const library = (
		<div className="admin-redesign-media__library">
			<AdminPageLayout
				title={CONFIG.pageTitle || __('Media Library', 'admin-redesign-exploration')}
				subtitle={subtitle}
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
							<DataViews
								data={data}
								fields={fields}
								view={view}
								onChangeView={onChangeView}
								actions={actions}
								defaultLayouts={defaultLayouts}
								paginationInfo={paginationInfo}
								isLoading={isLoading && !hasLoaded}
								getItemId={(item) => String(item.id)}
								selection={selection}
								onChangeSelection={setSelection}
								onClickItem={onClickItem}
								isItemClickable={(item) => !isUpload(item)}
								searchLabel={__('Search media', 'admin-redesign-exploration')}
								config={{ perPageSizes: PER_PAGE_SIZES }}
								empty={<EmptyState isFiltered={isFiltered} onFiles={addFiles} />}
							/>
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
			selected={selected}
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

export const stage = MediaPage;
