/**
 * Plugins screen — content module.
 *
 * A DataViews application over core's own `/wp/v2/plugins`, replacing the `plugins.php` list table
 * with a table of its own — the layout that answers "which of these needs an update" as well as
 * "where is Akismet", since a row's icon and name are recognizable without a grid's larger cards.
 *
 * Everything is client-side — filtering, sorting, pagination — because the collection is
 * unpaginated and arrives whole. `filterSortAndPaginate` is DataViews' own utility for exactly this,
 * so the view semantics are identical to a server-side screen's without a query layer to keep in
 * step.
 *
 * The active layout, page, page size, search, sort and the status filter round-trip through the URL,
 * so a view is shareable and survives a reload.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useMemo, useCallback, useEffect } from '@wordpress/element';
import { DataViews, filterSortAndPaginate } from '@wordpress/dataviews';
import { Button, SlotFillProvider } from '@wordpress/components';
import { useDispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { plus } from '@wordpress/icons';
// @wordpress/route is a core-provided script module resolved at runtime via WP's import map (left as
// a bare ESM import by the module pass, never bundled), so it is intentionally not a package
// dependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { useNavigate, useSearch } from '@wordpress/route';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import CountSubtitle from '../../admin-shared/count-subtitle';
import { formatNumber } from '../../admin-shared/format-number';
import { withColorScheme } from '../../admin-shared/color-scheme';
import ViewsNav from '../../admin-shared/views-nav';
import { isSameSearch } from '../../admin-shared/is-same-search';
import useNotices from '../../admin-shared/use-notices';
import { CONFIG, STATUS_ELEMENTS, canInstall, refreshConfig } from './config';
import { CHROME_REFRESHED_EVENT } from '../../admin-shared/refresh-chrome';
import getFields from './fields';
import getActions from './actions';
import usePlugins from './use-plugins';
import { getDefaultLayouts } from './layouts';
import { viewFromSearch, searchFromView, PER_PAGE_SIZES } from './view-url';
import { HeaderActionsSlot, PageExtrasSlot } from './slots';
// DataViews is bundled from node_modules (it is not a WP classic global), so its stylesheet is
// bundled with it: PluginsScreen denies the core stylesheets that ship a different copy, and this is
// the only DataViews CSS on the page.
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';

/**
 * The "nothing matches" state. There is no "no plugins yet" case — a WordPress install without a
 * single plugin file still has this screen, and if the directory really is empty the filtered
 * message is still the true one.
 *
 * @param {object}  props            Component props.
 * @param {boolean} props.isFiltered Whether a search or filter is narrowing the list.
 * @returns {object} Empty state.
 */
const EmptyState = ({ isFiltered }) => (
	<div className="admin-redesign-screen__no-results">
		<h2>
			{isFiltered
				? __('No plugins match this view', 'admin-redesign-exploration')
				: __('No plugins are installed', 'admin-redesign-exploration')}
		</h2>
		<p>
			{isFiltered
				? __('Try a different search term, or clear the filters.', 'admin-redesign-exploration')
				: __('Install one to get started.', 'admin-redesign-exploration')}
		</p>
		{canInstall() && !!CONFIG.installUrl && (
			<Button variant="primary" icon={plus} href={CONFIG.installUrl}>
				{__('Add new plugin', 'admin-redesign-exploration')}
			</Button>
		)}
	</div>
);

const PluginsStage = () => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them without
	// declaring a per-route schema.
	const routerSearch = useSearch({ strict: false });

	const [view, setView] = useState(() => viewFromSearch(routerSearch));
	const [selection, setSelection] = useState([]);

	const { notifySuccess, notifyError } = useNotices();
	const { plugins, isLoading, error, refresh } = usePlugins();

	// Hooked here, at the top level of the component, and handed to the action builder — a
	// `useDispatch` inside the `useMemo` below would be a hook called conditionally.
	const { saveEntityRecord, deleteEntityRecord } = useDispatch(coreStore);

	/*
	 * The view is the single source of truth, so every change goes to state AND to the URL.
	 * `replace` keeps the browser history from filling up with one entry per keystroke in the
	 * search box; the URL is for sharing and reloading, not step-by-step undo.
	 */
	const onChangeView = useCallback(
		(nextView) => {
			const resolved = typeof nextView === 'function' ? nextView(view) : nextView;

			setView(resolved);

			/*
			 * Fire-and-forget: the view state is already set, and the URL update is for sharing
			 * and reloading rather than for this render. Two guards keep the router's whole-page
			 * view transition (a visible cross-fade that reads as the view-options popover
			 * closing and reopening) out of this bookkeeping write: skip the call entirely when
			 * the encoded search hasn't changed (preference-only changes like density would
			 * otherwise trigger a same-location reload that always transitions — see
			 * is-same-search.js), and `viewTransition: false` opts real URL updates out of
			 * boot's router-level default.
			 */
			const nextSearch = searchFromView(resolved);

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

	/*
	 * Bumped when a chrome refresh brings a fresh payload: a plugin activated since load has row
	 * links ("Settings") that only a render made after it loaded knows about, and the action list is
	 * built from those links.
	 */
	const [configVersion, setConfigVersion] = useState(0);

	useEffect(() => {
		const onRefreshed = (event) => {
			if (refreshConfig(event.detail.doc)) {
				setConfigVersion((version) => version + 1);
			}
		};

		window.addEventListener(CHROME_REFRESHED_EVENT, onRefreshed);
		return () => window.removeEventListener(CHROME_REFRESHED_EVENT, onRefreshed);
	}, []);

	// oxlint-disable-next-line react-hooks/exhaustive-deps -- configVersion stands in for CONFIG, which changes in place.
	const fields = useMemo(() => getFields(), [configVersion]);

	const actions = useMemo(
		() =>
			getActions({
				onRefresh: refresh,
				notifySuccess,
				notifyError,
				saveEntityRecord,
				deleteEntityRecord,
			}),
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- configVersion stands in for CONFIG, which changes in place.
		[refresh, notifySuccess, notifyError, saveEntityRecord, deleteEntityRecord, configVersion],
	);

	// The registry runs through a JS filter, so it is resolved once per mount rather than at module
	// scope — a plugin's `addFilter` may not have run when this module is evaluated.
	const defaultLayouts = useMemo(() => getDefaultLayouts(), []);

	/*
	 * DataViews' own view semantics applied client-side. Passing `fields` matters: the utility reads
	 * each field's `getValue` and `enableGlobalSearch`, which is what makes the search box match a
	 * plugin's description as well as its name and the status filter compare the right value.
	 */
	const { data, paginationInfo } = useMemo(
		() => filterSortAndPaginate(plugins, view, fields),
		[plugins, view, fields],
	);

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;

	const subtitle = (
		<CountSubtitle
			isLoading={isLoading}
			label={sprintf(
						/* translators: 1: number of plugins shown, 2: total number of plugins. */
						_n(
							'Showing %1$s of %2$s plugin',
							'Showing %1$s of %2$s plugins',
							paginationInfo.totalItems,
							'admin-redesign-exploration',
						),
						formatNumber(data.length),
						formatNumber(paginationInfo.totalItems),
					)}
		/>
	);

	const actionsRegion = (
		<>
			{!!CONFIG.classicUrl && (
				<Button variant="tertiary" href={CONFIG.classicUrl}>
					{__('Classic view', 'admin-redesign-exploration')}
				</Button>
			)}
			{canInstall() && !!CONFIG.installUrl && (
				<Button variant="primary" icon={plus} href={CONFIG.installUrl}>
					{__('Add new plugin', 'admin-redesign-exploration')}
				</Button>
			)}
			<HeaderActionsSlot />
		</>
	);

	/*
	 * All, then one view per status, counted from the plugins already loaded: the whole list is
	 * in memory, so the numbers are exact for anyone who can see the screen.
	 */
	const views = [
		{ id: 'all', label: __('All', 'admin-redesign-exploration'), filters: [] },
		...STATUS_ELEMENTS.map((status) => ({
			id: `status-${status.value}`,
			label: status.label,
			count: isLoading ? undefined : plugins.filter((plugin) => plugin.status === status.value).length,
			filters: [{ field: 'status', operator: 'isAny', value: [status.value] }],
		})).filter((entry) => entry.count !== 0),
	];

	return (
		<AdminPageLayout
			title={CONFIG.pageTitle || __('Plugins', 'admin-redesign-exploration')}
			subtitle={subtitle}
			navigation={
				<ViewsNav views={views} ownFields={['status']} view={view} onChangeView={onChangeView} />
			}
			actions={actionsRegion}
			// DataViews owns its own 16–48px toolbar/footer chrome; the page's base padding would
			// otherwise double up with it (see boot-layout.css).
			contentClassName="admin-redesign-boot-content--flush"
		>
			<div className="admin-redesign-screen">
				{!!error && (
					<div className="admin-redesign-screen__no-results">
						<h2>{__('The plugin list could not be loaded', 'admin-redesign-exploration')}</h2>
						<p>{error}</p>
						<Button variant="secondary" onClick={refresh}>
							{__('Try again', 'admin-redesign-exploration')}
						</Button>
					</div>
				)}

				{!error && (
					<div className="admin-redesign-screen__records">
						<DataViews
							data={data}
							fields={fields}
							view={view}
							onChangeView={onChangeView}
							actions={actions}
							defaultLayouts={defaultLayouts}
							paginationInfo={paginationInfo}
							isLoading={isLoading}
							getItemId={(item) => String(item.plugin)}
							selection={selection}
							onChangeSelection={setSelection}
							searchLabel={__('Search plugins', 'admin-redesign-exploration')}
							config={{ perPageSizes: PER_PAGE_SIZES }}
							empty={<EmptyState isFiltered={isFiltered} />}
						/>
					</div>
				)}

				<PageExtrasSlot />
			</div>
		</AdminPageLayout>
	);
};

/**
 * The stage is a COMPONENT, not an element: boot renders `<Stage />`, and exporting an element
 * crashes with "Element type is invalid".
 *
 * Wrapped in a SlotFillProvider so the two extension slots have somewhere to resolve.
 *
 * @returns {object} The page.
 */
const PluginsPage = () => (
	<SlotFillProvider>
		<PluginsStage />
	</SlotFillProvider>
);

export const stage = withColorScheme(PluginsPage);
