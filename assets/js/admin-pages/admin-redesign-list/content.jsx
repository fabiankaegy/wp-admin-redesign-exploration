/**
 * Post list — content module.
 *
 * A DataViews application over one post type's own REST list route. Every query is
 * asynchronous, paginated and capability-scoped, and reports a total and a page count, so
 * the interface can say "20 of 312" and never silently truncates. On a large filtered list
 * the total is a lower bound and the subtitle says "of more than 40".
 *
 * Three layouts ship: the table for scanning titles, statuses, authors and dates; the grid for
 * recognizing items by their featured image; the list for a dense thumbnail-and-byline read.
 * They are declared in `layouts.js` rather than here, so a plugin can add a fourth. The active
 * layout, page, page size, search, sort and every filter round-trip through the URL, so a view
 * is shareable and survives a reload or a trip into the block editor and back.
 *
 * One built module serves every registered post type. Nothing here is hardcoded to `post`:
 * the fields, the filters, the labels and the URLs all come from the config payload.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useMemo, useCallback, useEffect, useRef, flushSync } from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import { Button, Notice, SlotFillProvider, Spinner } from '@wordpress/components';
import { plus } from '@wordpress/icons';
// @wordpress/route is a core-provided script module resolved at runtime via WP's
// import map (left as a bare ESM import by the module pass, never bundled), so it
// is intentionally not a package dependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { useNavigate, useSearch } from '@wordpress/route';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import CountSubtitle from '../../admin-shared/count-subtitle';
import { formatNumber } from '../../admin-shared/format-number';
import { isSameSearch } from '../../admin-shared/is-same-search';
import { CONFIG, canEdit, getNewUrl } from './config';
import getFields, { setCoreFields } from './fields';
import getActions from './actions';
import usePosts from './use-posts';
import useNotices from '../../admin-shared/use-notices';
import useEntityConfig from '../../admin-shared/entity-config';
import useUpdateField from './use-update-field';
import SavedFilters from './saved-filters/shelf';
import ViewsNav from './views-nav';
import ClassicViewCommand from './commands';
import { HeaderActionsSlot, PageExtrasSlot } from './slots';
import { viewFromSearch, searchFromView, withLevels, PREFERENCE_KEY } from './view-url';
import usePersistedView from '../../admin-shared/use-persisted-view';
import plainTitles from '../../admin-shared/plain-titles';
import { getDefaultLayouts, hasSplitPreview } from './layouts';
import PreviewPane from './preview-pane';
import { loadPreviewEditor } from './lazy-preview';
import EditPanel from './edit-panel';
// DataViews is bundled from node_modules (it is not a WP classic global), so its
// stylesheet is bundled with it: ListScreen denies the core stylesheets that ship a
// different copy, and this is the only DataViews CSS on the page.
import '@wordpress/dataviews/build-style/style.css';
// The chrome shared with the term screens, first so this page's own rules can override it.
import '../../admin-shared/dataviews-screen.css';
import '../../admin-shared/split-layout.css';
import './admin.css';

/**
 * The "nothing here" / "nothing matches" state.
 *
 * @param {object}  props            Component props.
 * @param {boolean} props.isFiltered Whether a search or filter is narrowing the list.
 * @returns {object} Empty state.
 */
const EmptyState = ({ isFiltered }) => {
	if (isFiltered) {
		return (
			<div className="admin-redesign__no-results">
				<h2>{__('Nothing matches this view', 'admin-redesign-exploration')}</h2>
				<p>{__('Try a different search term, or clear the filters.', 'admin-redesign-exploration')}</p>
			</div>
		);
	}

	return (
		<div className="admin-redesign__no-results">
			<h2>
				{sprintf(
					/* translators: %s: lowercase plural-ish post type label. */
					__('No %s yet', 'admin-redesign-exploration'),
					CONFIG.singularLabel,
				)}
			</h2>
			{canEdit() && !CONFIG.hideDefaultNewButton && (
				<Button variant="primary" icon={plus} href={getNewUrl()}>
					{__('Add new', 'admin-redesign-exploration')}
				</Button>
			)}
		</div>
	);
};

/**
 * The search params for a view, with the open quick edit (if any) added.
 *
 * @param {object}               search Search params from `searchFromView()`.
 * @param {number|string|undefined} id  The row being quick-edited, or undefined for none.
 * @returns {object} Search params.
 */
const withEditParam = (search, id) =>
	id === undefined || id === '' ? search : { ...search, edit: Number(id) };

/**
 * Apply a state change as a view transition, where the browser has them and motion is welcome.
 *
 * @param {Function} update The state change. Flushed synchronously, so the transition captures
 *                          the page before and after it.
 */
function transition(update) {
	const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

	if (reduced || typeof document.startViewTransition !== 'function') {
		update();
		return;
	}

	// The class scopes the transition's names and timing (admin.css) to this one transition.
	const root = document.documentElement;
	root.classList.add('is-admin-redesign-layout-switch');

	document
		.startViewTransition(() => flushSync(update))
		.finished.finally(() => root.classList.remove('is-admin-redesign-layout-switch'));
}

/**
 * Start loading the preview canvas (the block editor and its chunk) without waiting on it.
 *
 * A failure is left for the canvas that needs it: it retries and shows its own fallback.
 */
const warmPreviews = () => {
	loadPreviewEditor().catch(() => {});
};

const ListStage = ({ coreActions }) => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them
	// without declaring a per-route schema.
	const routerSearch = useSearch({ strict: false });

	const [view, setView] = useState(() => viewFromSearch(routerSearch));

	/*
	 * Remember how this actor arranged the screen — layout, columns, sort, page size — in their own
	 * user preferences, so it is there next time without being in the URL. Page, search and filters
	 * are deliberately excluded; see admin-shared/use-persisted-view.js.
	 */
	usePersistedView(PREFERENCE_KEY, view);

	const { notifySuccess, notifyError } = useNotices();
	const { items, paginationInfo, isLoading, error, refresh } = usePosts(view);

	// Writes through core-data, which puts the saved record in the row: the cell settles on what
	// was stored rather than on what was typed.
	const { updateField } = useUpdateField();

	/*
	 * The view is the single source of truth for the query, so every change goes to state
	 * AND to the URL. `replace` keeps the browser history from filling up with one entry per
	 * keystroke in the search box; the URL is for sharing and reloading, not step-by-step
	 * undo.
	 */
	const onChangeView = useCallback(
		(nextView) => {
			/*
			 * `withLevels` re-derives whether this is the tree. DataViews turns `showLevels` off
			 * itself whenever the sort changes, which is right for every sort but the hierarchy's
			 * own — so the answer is recomputed here rather than taken from what it wrote.
			 */
			const resolved = withLevels(typeof nextView === 'function' ? nextView(view) : nextView);

			/*
			 * Into or out of the split view the page changes shape, so the change animates: the
			 * frame shrinks into the list's panel and the preview slides in beside it (see
			 * admin.css). Any other view change applies at once.
			 */
			if (hasSplitPreview(resolved.type) !== hasSplitPreview(view.type)) {
				transition(() => setView(resolved));
			} else {
				setView(resolved);
			}

			/*
			 * Fire-and-forget: the view state is already set, and the URL update is for
			 * sharing and reloading rather than for this render. Two guards keep the router's
			 * whole-page view transition (a visible cross-fade that reads as the view-options
			 * popover closing and reopening) out of this bookkeeping write: skip the call
			 * entirely when the encoded search hasn't changed (preference-only changes like
			 * density would otherwise trigger a same-location reload that always transitions —
			 * see is-same-search.js), and `viewTransition: false` opts real URL updates out of
			 * boot's router-level default.
			 */
			// The open quick edit rides along: a view change must not close it.
			const nextSearch = withEditParam(searchFromView(resolved), routerSearch.edit);

			if (!isSameSearch(nextSearch, routerSearch)) {
				void navigate({
					to: '/',
					search: nextSearch,
					replace: true,
					viewTransition: false,
				});
			}
		},
		[navigate, view, routerSearch],
	);

	const onFilterByParent = useCallback(
		(parentId) => {
			onChangeView({
				...view,
				page: 1,
				filters: [
					...(view.filters ?? []).filter((filter) => filter.field !== 'parentFamily'),
					{ field: 'parentFamily', operator: 'is', value: parentId },
				],
			});
		},
		[onChangeView, view],
	);

	/*
	 * The inline title write. A rejected write is rolled back by re-reading the page: the
	 * optimistic value on screen is wrong, and the server's copy is the only thing that
	 * knows what it should be.
	 */
	const onCommitTitle = useCallback(
		(item, nextValue) => {
			void updateField(item.id, 'title', nextValue).catch(() => refresh());
		},
		[updateField, refresh],
	);

	/*
	 * The inline meta write. Same endpoint, same rollback — the only difference is that the field
	 * id comes from the cell rather than being fixed, because one callback serves every derived
	 * meta column.
	 */
	const onCommitMeta = useCallback(
		(item, fieldId, nextValue) => {
			void updateField(item.id, fieldId, nextValue).catch(() => refresh());
		},
		[updateField, refresh],
	);

	/*
	 * Quick edit. Which row is open lives in the router's search params (`edit=<id>`), so the
	 * drawer can be linked to, survives a reload, and the browser's Back button closes it.
	 *
	 * `viewTransition: false` on both navigations: the router otherwise cross-fades the whole
	 * page on every change of address, on top of the drawer's own slide, and the close looks
	 * like it happens twice. Ids go in as numbers, because the router JSON-encodes search values
	 * and a string id would land in the URL quoted.
	 */
	const editId = routerSearch.edit === undefined ? '' : String(routerSearch.edit);

	const editing = useMemo(
		() => (editId ? (items.find((item) => String(item.id) === editId) ?? null) : null),
		[items, editId],
	);

	const setEditParam = useCallback(
		(id, replace) =>
			void navigate({
				to: '/',
				search: withEditParam(searchFromView(view), id),
				replace,
				viewTransition: false,
			}),
		[navigate, view],
	);

	const onQuickEdit = useCallback((item) => setEditParam(Number(item.id), false), [setEditParam]);
	const closeQuickEdit = useCallback(() => setEditParam(undefined, true), [setEditParam]);

	/*
	 * A linked `edit=` whose row is not on this page of results (another page, filtered out,
	 * trashed since) has nothing to open: drop it from the URL rather than leave it pointing at
	 * nothing.
	 */
	useEffect(() => {
		if (editId && !isLoading && !editing) {
			closeQuickEdit();
		}
	}, [editId, isLoading, editing, closeQuickEdit]);

	/*
	 * Quick edit saves through core-data, which already put the saved record in the row. The page
	 * is still re-read: the status or the date may have moved the row out of the view entirely.
	 */
	// The row the drawer shows right now, read when a save resolves — after a slow save the actor
	// may have closed the drawer and opened another row's.
	const editIdRef = useRef(editId);
	editIdRef.current = editId;

	const onQuickEditSaved = useCallback(
		(saved, message, savedId) => {
			// Close the drawer this save came from, never one the actor opened since.
			if (String(savedId) === editIdRef.current) {
				closeQuickEdit();
			}

			notifySuccess(message);
			// The status or the date may have moved the row out of the current view entirely, and
			// only a re-read knows that.
			refresh();
		},
		[notifySuccess, refresh, closeQuickEdit],
	);

	const fields = useMemo(
		() => getFields({ onCommitTitle, onCommitMeta, onFilterByParent }),
		[onCommitTitle, onCommitMeta, onFilterByParent],
	);

	const actions = useMemo(
		() =>
			getActions({ coreActions, onRefresh: refresh, notifySuccess, notifyError, onQuickEdit }),
		[coreActions, refresh, notifySuccess, notifyError, onQuickEdit],
	);

	// The registry runs through a JS filter, so it is resolved once per mount rather than at
	// module scope — a plugin's `addFilter` may not have run when this module is evaluated.
	const defaultLayouts = useMemo(() => getDefaultLayouts(), []);

	/*
	 * Split view: the record list beside a live preview of the selected row, as the Site
	 * Editor's Pages screen does it. The layout declares whether it wants this (see layouts.js)
	 * rather than the page testing for a layout name.
	 */
	const isSplitPreview = hasSplitPreview(view.type);

	// A list layout's titles select the row rather than open the editor (see plain-titles.js).
	const shownFields = useMemo(
		() => (isSplitPreview ? plainTitles(fields) : fields),
		[isSplitPreview, fields],
	);

	/*
	 * A list that opens on the table has no block editor yet, so the first switch to the grid or
	 * the split view used to wait for it. Load it once the table has drawn and the browser is
	 * idle; pointing at the layout controls (`onPointerOver` below) starts it sooner.
	 */
	useEffect(() => {
		if (isLoading) {
			return undefined;
		}

		if (!window.requestIdleCallback) {
			const timer = setTimeout(warmPreviews, 1000);
			return () => clearTimeout(timer);
		}

		const idle = window.requestIdleCallback(warmPreviews, { timeout: 3000 });
		return () => window.cancelIdleCallback(idle);
	}, [isLoading]);

	/*
	 * Selection is controlled here rather than left to DataViews, because in the split view it
	 * is not just a bulk-action tally — it is which row the preview pane is showing. The `list`
	 * layout drives it in `single-required` mode (a plain click selects, and there is no
	 * deselect), which is exactly the Site Editor's behaviour.
	 */
	const [chosen, setSelection] = useState([]);

	/*
	 * A split view is never showing nothing: until a row is chosen, or once the chosen row leaves
	 * the result set — a page change, a new filter, a search — the first row of what is on screen
	 * is the selection. Derived during render rather than set from an effect, so the pane never
	 * paints a "select an item" frame before it. Only in the split view, because forcing a
	 * selection in the table would tick a bulk-action checkbox the actor never clicked.
	 */
	const selection = useMemo(() => {
		if (!isSplitPreview || !items.length || items.some((item) => String(item.id) === chosen[0])) {
			return chosen;
		}

		return [String(items[0].id)];
	}, [isSplitPreview, items, chosen]);

	const selectedItem = useMemo(
		() => items.find((item) => String(item.id) === selection[0]),
		[items, selection],
	);

	/*
	 * A layout that shows a field as each row's description line (the list's author) does not
	 * show it again among the fields. The visible fields carry over when the layout changes, so a
	 * table with an Author column would otherwise give the list the author twice.
	 */
	const shownView = useMemo(
		() =>
			view.descriptionField && view.fields?.includes(view.descriptionField)
				? { ...view, fields: view.fields.filter((id) => id !== view.descriptionField) }
				: view,
		[view],
	);

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;

	const subtitle = (
		<CountSubtitle
			isLoading={isLoading}
			label={sprintf(
					/* translators: 1: number of items shown, 2: total number of items. */
					_n(
						'Showing %1$s of %2$s item',
						'Showing %1$s of %2$s items',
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
			<SavedFilters view={view} onChangeView={onChangeView} />
			{CONFIG.classicUrl && (
				<Button variant="tertiary" href={CONFIG.classicUrl}>
					{__('Classic view', 'admin-redesign-exploration')}
				</Button>
			)}
			{canEdit() && !CONFIG.hideDefaultNewButton && (
				<Button variant="primary" icon={plus} href={getNewUrl()}>
					{__('Add new', 'admin-redesign-exploration')}
				</Button>
			)}
			<HeaderActionsSlot />
		</>
	);

	const dataViews = (
		<DataViews
			data={items}
			fields={shownFields}
			view={shownView}
			onChangeView={onChangeView}
			actions={actions}
			defaultLayouts={defaultLayouts}
			// Totals come from core's X-WP-Total / X-WP-TotalPages.
			paginationInfo={paginationInfo}
			isLoading={isLoading}
			getItemId={(item) => String(item.id)}
			/*
			 * The row's depth in the tree, which DataViews draws as the
			 * classic `— —` indent in front of the title. Only consulted
			 * when the view has `showLevels` on, and the endpoint only sends
			 * a `level` when it drew a tree — so a flat page reads as zero
			 * either way.
			 */
			getItemLevel={(item) => item?.level ?? 0}
			selection={selection}
			onChangeSelection={setSelection}
			searchLabel={sprintf(
				/* translators: %s: lowercase singular post type name. */
				__('Search %s', 'admin-redesign-exploration'),
				CONFIG.singularLabel,
			)}
			config={{ perPageSizes: [10, 20, 50, 100] }}
			empty={<EmptyState isFiltered={isFiltered} />}
		/>
	);

	const errorState = (
		<div className="admin-redesign__no-results">
			<h2>{__('This list could not be loaded', 'admin-redesign-exploration')}</h2>
			<p>{error}</p>
			<Button variant="secondary" onClick={refresh}>
				{__('Try again', 'admin-redesign-exploration')}
			</Button>
		</div>
	);

	/*
	 * The split view is the Site Editor's Pages screen beside the admin menu: the list in a panel
	 * and the selected item previewed in a second panel, on the dark frame. The title and the way
	 * to add one move into the list's own header.
	 */
	if (isSplitPreview) {
		return (
			<div className="admin-redesign-boot admin-redesign-boot--split">
				<ClassicViewCommand />

				<div className="admin-redesign-split">
					<section className="admin-redesign-split__list admin-redesign">
						{/*
						 * Still the page's heading, and still the page's actions: a plugin's
						 * `HeaderActionsSlot` fill and the saved filters must not disappear because
						 * someone picked this layout. "Classic view" stays reachable as a command.
						 */}
						<header className="admin-redesign-split__list-header">
							<h1>{CONFIG.pageTitle}</h1>
							<div className="admin-redesign-split__list-actions">
								<SavedFilters view={view} onChangeView={onChangeView} />
								<HeaderActionsSlot />
								{canEdit() && !CONFIG.hideDefaultNewButton && (
									<Button
										variant="primary"
										size="compact"
										icon={plus}
										href={getNewUrl()}
									>
										{__('Add new', 'admin-redesign-exploration')}
									</Button>
								)}
							</div>
						</header>
						{error ? errorState : <div className="admin-redesign__records">{dataViews}</div>}
					</section>

					<div className="admin-redesign-split__preview">
						{items.length > 0 && <PreviewPane item={selectedItem} />}
					</div>
				</div>

				<PageExtrasSlot />

				<EditPanel
					item={editing}
					onSaved={onQuickEditSaved}
					onClose={closeQuickEdit}
					onError={notifyError}
				/>
			</div>
		);
	}

	return (
		<AdminPageLayout
			title={CONFIG.pageTitle || __('All items', 'admin-redesign-exploration')}
			subtitle={subtitle}
			navigation={<ViewsNav view={view} onChangeView={onChangeView} />}
			actions={actionsRegion}
			// DataViews owns its own 16–48px toolbar/footer chrome; the page's base padding
			// would otherwise double up with it (see boot-layout.css).
			contentClassName="admin-redesign-boot-content--flush"
		>
			<ClassicViewCommand />

			<div className="admin-redesign">
				{error && errorState}

				{/* The split view returned early above, so this is only ever the single pane. */}
				{!error && (
					<div className="admin-redesign__views">
						<div
							className="admin-redesign__records"
							onPointerOver={(event) => {
								if (event.target.closest?.('.dataviews__view-actions button[aria-haspopup]')) {
									warmPreviews();
								}
							}}
						>
							{dataViews}
						</div>
					</div>
				)}

				<PageExtrasSlot />

				{/* Always rendered, so the drawer can slide out after `editing` clears. */}
				<EditPanel
					item={editing}
					onSaved={onQuickEditSaved}
					onClose={closeQuickEdit}
					onError={notifyError}
				/>
			</div>
		</AdminPageLayout>
	);
};

/**
 * The stage is a COMPONENT, not an element: boot renders `<Stage />`, and exporting an
 * element crashes with "Element type is invalid".
 *
 * Wrapped in a SlotFillProvider so the two extension slots have somewhere to resolve.
 *
 * @returns {object} The page.
 */
const ListPage = () => {
	// The post type's registered fields and actions. Everything that reads field ids (the URL
	// codec, the view configuration) needs the fields, so the list renders once they are in.
	const { fields, actions, isLoading, error } = useEntityConfig('postType', CONFIG.postType);

	if (isLoading) {
		return (
			<div className="admin-redesign-loading">
				<Spinner />
			</div>
		);
	}

	if (error) {
		return (
			<Notice status="error" isDismissible={false}>
				{error}
			</Notice>
		);
	}

	setCoreFields(fields);

	return (
		<SlotFillProvider>
			<ListStage coreActions={actions} />
		</SlotFillProvider>
	);
};

export const stage = withColorScheme(ListPage);
