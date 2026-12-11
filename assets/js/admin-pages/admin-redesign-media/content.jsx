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
	flushSync,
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
 * Open or close the details panel as a view transition, where the browser has them and motion is
 * welcome.
 *
 * Without one the change happens in two steps the eye can see. The library changes width at once,
 * but the grid counts its columns from a width it measures after layout, so for a few frames the
 * old number of columns is stretched or squeezed into the new width before the tiles jump to their
 * real size. The transition cross-fades from the old layout to the new one instead, and the new one
 * is held back until that recount has happened (see `admin.css`). It cannot simply be waited for
 * here: a browser runs no frames, and so no measurements, while a transition is being prepared.
 *
 * @param {Function} update The state change.
 */
function transitionPanels(update) {
	const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

	if (reduced || typeof document.startViewTransition !== 'function') {
		update();
		return;
	}

	// The class scopes the transition's names and timing (admin.css) to this one transition.
	const root = document.documentElement;
	root.classList.add('is-admin-redesign-media-panels');

	document
		.startViewTransition(() => flushSync(update))
		.finished.finally(() => root.classList.remove('is-admin-redesign-media-panels'));
}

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

	const isDetailsOpen = useSelect(
		(select) => select(preferencesStore).get(PREFERENCES_SCOPE, DETAILS_PREFERENCE) !== false,
		[],
	);
	const { set: setPreference } = useDispatch(preferencesStore);
	const setDetailsOpen = useCallback(
		(isOpen) => {
			if (isOpen === isDetailsOpen) {
				return;
			}

			transitionPanels(() => setPreference(PREFERENCES_SCOPE, DETAILS_PREFERENCE, isOpen));
		},
		[setPreference, isDetailsOpen],
	);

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
			<Button
				icon={drawerRight}
				label={
					isDetailsOpen
						? __('Hide details', 'admin-redesign-exploration')
						: __('Show details', 'admin-redesign-exploration')
				}
				isPressed={isDetailsOpen}
				onClick={() => setDetailsOpen(!isDetailsOpen)}
			/>
		</>
	);

	return (
		// Two elements, because a container query cannot restyle the container it measures: the
		// outer one is measured, the inner one is the grid that changes shape when it is narrow.
		<div className="admin-redesign-media">
			<div
				className={
					isDetailsOpen
						? 'admin-redesign-media__panels has-details'
						: 'admin-redesign-media__panels'
				}
			>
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
							<div className="admin-redesign__records">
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

			{isDetailsOpen && (
				<DetailsPanel
					selected={selected}
					fields={fields}
					onClose={() => setDetailsOpen(false)}
					onRefresh={refresh}
					onDeleted={onDeleted}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
				/>
			)}
			</div>
		</div>
	);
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
