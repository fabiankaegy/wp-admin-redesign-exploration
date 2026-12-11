/**
 * Themes screen — content module.
 *
 * A DataViews application over core's own `/wp/v2/themes`, replacing the `themes.php` grid. Grid by
 * default and grid-forward: a theme IS its screenshot, which is why the classic screen is a grid too.
 * The table is secondary, for the times the question is "which of these needs an update".
 *
 * Everything is client-side — filtering, sorting, pagination — because the collection is unpaginated
 * and arrives whole. `filterSortAndPaginate` is DataViews' own utility for exactly this, so the view
 * semantics are identical to a server-side screen's.
 *
 * The active layout, page, page size, search, sort and both filters round-trip through the URL, so a
 * view is shareable and survives a reload.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useMemo, useCallback } from '@wordpress/element';
import { DataViews, filterSortAndPaginate } from '@wordpress/dataviews';
import { Button, SlotFillProvider } from '@wordpress/components';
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
import { isSameSearch } from '../../admin-shared/is-same-search';
import useNotices from '../../admin-shared/use-notices';
import { CONFIG, canInstall } from './config';
import getFields from './fields';
import getActions from './actions';
import useThemes from './use-themes';
import { getDefaultLayouts } from './layouts';
import { viewFromSearch, searchFromView, PER_PAGE_SIZES } from './view-url';
import { HeaderActionsSlot, PageExtrasSlot } from './slots';
// DataViews is bundled from node_modules (it is not a WP classic global), so its stylesheet is
// bundled with it: ThemesScreen denies the core stylesheets that ship a different copy, and this is
// the only DataViews CSS on the page.
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';

/**
 * The "nothing matches" state. A WordPress install always has at least the active theme, so the
 * unfiltered case is only reachable if the themes directory is genuinely unreadable.
 *
 * @param {object}  props            Component props.
 * @param {boolean} props.isFiltered Whether a search or filter is narrowing the list.
 * @returns {object} Empty state.
 */
const EmptyState = ({ isFiltered }) => (
	<div className="admin-redesign-screen__no-results">
		<h2>
			{isFiltered
				? __('No themes match this view', 'admin-redesign-exploration')
				: __('No themes are installed', 'admin-redesign-exploration')}
		</h2>
		<p>
			{isFiltered
				? __('Try a different search term, or clear the filters.', 'admin-redesign-exploration')
				: __('Install one to get started.', 'admin-redesign-exploration')}
		</p>
		{canInstall() && !!CONFIG.installUrl && (
			<Button variant="primary" icon={plus} href={CONFIG.installUrl}>
				{__('Add new theme', 'admin-redesign-exploration')}
			</Button>
		)}
	</div>
);

const ThemesStage = () => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them without
	// declaring a per-route schema.
	const routerSearch = useSearch({ strict: false });

	const [view, setView] = useState(() => viewFromSearch(routerSearch));
	const [selection, setSelection] = useState([]);

	const { notifySuccess, notifyError } = useNotices();
	const { themes, isLoading, error, refresh } = useThemes();

	/*
	 * The view is the single source of truth, so every change goes to state AND to the URL.
	 * `replace` keeps the browser history from filling up with one entry per keystroke in the search
	 * box; the URL is for sharing and reloading, not step-by-step undo.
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

	const fields = useMemo(() => getFields(), []);

	const actions = useMemo(
		() => getActions({ onRefresh: refresh, notifySuccess, notifyError }),
		[refresh, notifySuccess, notifyError],
	);

	// The registry runs through a JS filter, so it is resolved once per mount rather than at module
	// scope — a plugin's `addFilter` may not have run when this module is evaluated.
	const defaultLayouts = useMemo(() => getDefaultLayouts(), []);

	/*
	 * DataViews' own view semantics applied client-side, THEN the active theme pinned to the front.
	 *
	 * The pin is a post-pass over the current page rather than a sort field, because "this one first,
	 * then alphabetically" is not a sort any single field expresses, and adding a synthetic one would
	 * put a meaningless entry in the sort menu. It stands down the moment the actor sorts by
	 * something other than the resting sort or searches — at that point they have asked a specific
	 * question, and answering it with the active theme at the top would be ignoring them.
	 */
	const { data, paginationInfo } = useMemo(() => {
		const result = filterSortAndPaginate(themes, view, fields);
		const isRestingSort = view.sort?.field === 'name' && view.sort?.direction === 'asc';

		if (!isRestingSort || view.search || !CONFIG.activeTheme) {
			return result;
		}

		const active = result.data.filter((item) => item.stylesheet === CONFIG.activeTheme);

		if (!active.length) {
			return result;
		}

		return {
			...result,
			data: [
				...active,
				...result.data.filter((item) => item.stylesheet !== CONFIG.activeTheme),
			],
		};
	}, [themes, view, fields]);

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;

	const subtitle = (
		<CountSubtitle
			isLoading={isLoading}
			label={sprintf(
						/* translators: 1: number of themes shown, 2: total number of themes. */
						_n(
							'Showing %1$s of %2$s theme',
							'Showing %1$s of %2$s themes',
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
					{__('Add new theme', 'admin-redesign-exploration')}
				</Button>
			)}
			<HeaderActionsSlot />
		</>
	);

	return (
		<AdminPageLayout
			title={CONFIG.pageTitle || __('Themes', 'admin-redesign-exploration')}
			subtitle={subtitle}
			actions={actionsRegion}
			// DataViews owns its own 16–48px toolbar/footer chrome; the page's base padding would
			// otherwise double up with it (see boot-layout.css).
			contentClassName="admin-redesign-boot-content--flush"
		>
			<div className="admin-redesign-screen admin-redesign-screen--themes">
				{!!error && (
					<div className="admin-redesign-screen__no-results">
						<h2>{__('The theme list could not be loaded', 'admin-redesign-exploration')}</h2>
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
							getItemId={(item) => String(item.stylesheet)}
							selection={selection}
							onChangeSelection={setSelection}
							searchLabel={__('Search themes', 'admin-redesign-exploration')}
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
const ThemesPage = () => (
	<SlotFillProvider>
		<ThemesStage />
	</SlotFillProvider>
);

export const stage = withColorScheme(ThemesPage);
