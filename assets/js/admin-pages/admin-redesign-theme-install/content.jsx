/**
 * Appearance → Add Theme — content module.
 *
 * The theme directory as a grid of screenshots: the directory's own lists as the views row, search
 * by keyword, author or tag, core's Feature Filter, a theme's details in a drawer, and install and
 * activate in place.
 *
 * Not a DataViews layout, for the reasons the Add Plugins screen gives: the directory decides the
 * order, and a card needs its action on its face. DataViews still wraps the page, for its search
 * field and its pagination.
 *
 * Which list, which search, which features, which page and which theme's details are open all live
 * in the URL, in boot's route. The classic screen's own arguments (`browse`, `search`, `theme`) are
 * read when the route says nothing, so a link written for the classic screen opens the same view.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { addQueryArgs } from '@wordpress/url';
import { DataViews } from '@wordpress/dataviews';
import { Button, SelectControl, __experimentalConfirmDialog as ConfirmDialog } from '@wordpress/components';
import { upload } from '@wordpress/icons';
// @wordpress/route is a core-provided script module resolved at runtime via WP's import map (left as
// a bare ESM import by the module pass, never bundled), so it is intentionally not a package
// dependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { useNavigate, useSearch } from '@wordpress/route';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import CountSubtitle from '../../admin-shared/count-subtitle';
import { formatNumber } from '../../admin-shared/format-number';
import useDirectory, { forget } from '../../admin-shared/directory/use-directory';
import Lists from '../../admin-shared/directory/lists';
import FavoritesForm from '../../admin-shared/directory/favorites-form';
import UploadModal from '../../admin-shared/directory/upload-modal';
import { CONFIG, DEFAULT_LIST, FEATURE_LABELS, LISTS } from './config';
import useThemeActions from './use-theme-actions';
import ThemeCard, { ThemeCardSkeleton } from './theme-card';
import DetailsDrawer from './details-drawer';
import FeatureFilter from './feature-filter';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';
import '../../admin-shared/directory/directory.css';
import './admin.css';

const SEARCH_TYPES = [
	{ value: 'term', label: __('Keyword', 'admin-redesign-exploration') },
	{ value: 'author', label: __('Author', 'admin-redesign-exploration') },
	{ value: 'tag', label: __('Tag', 'admin-redesign-exploration') },
];

const isSearchType = (value) => SEARCH_TYPES.some((type) => type.value === value);

/** DataViews needs a field list; the cards draw themselves. */
const NO_FIELDS = [];

const SKELETONS = Array.from({ length: 8 }, (_, index) => index);

/**
 * The request for a list.
 *
 * @param {object} query `{ tab, search, type, features, page, user? }`.
 * @returns {string} REST path.
 */
const listPath = ({ tab, search, type, features, page, user }) =>
	addQueryArgs(CONFIG.directoryPath, {
		tab,
		page,
		search: tab === 'search' ? search : undefined,
		type: tab === 'search' ? type : undefined,
		features: features.length ? features : undefined,
		user: tab === 'favorites' ? user : undefined,
	});

/**
 * The view the URL asks for.
 *
 * @param {object}          route   Boot's route search params.
 * @param {URLSearchParams} classic The document's own query, as the classic screen reads it.
 * @returns {{tab: string, search: string, type: string, features: string[], page: number, theme: string}} The view.
 */
const viewFromUrl = (route, classic) => {
	const read = (name) => route[name] ?? classic.get(name) ?? '';
	const search = String(read('search'));
	const browse = String(read('browse'));
	const type = String(read('type'));

	return {
		tab: (search && 'search') || (LISTS.includes(browse) ? browse : DEFAULT_LIST),
		search,
		type: isSearchType(type) ? type : 'term',
		features: String(route.features ?? '')
			.split(',')
			.filter((feature) => feature in FEATURE_LABELS),
		page: Math.max(1, parseInt(route.paged, 10) || 1),
		theme: String(read('theme')),
	};
};

/**
 * The route for a view.
 *
 * An argument the classic screen's address also carries is written even when empty, so the route
 * has the last word over it; otherwise an empty one is left out.
 *
 * @param {object}          view    The view.
 * @param {URLSearchParams} classic The document's own query.
 * @returns {object} Route search params.
 */
const routeFromView = ({ tab, search, type, features, page, theme }, classic) => {
	const orEmpty = (name, value) => value || (classic.has(name) ? '' : undefined);

	return {
		browse: tab === 'search' ? orEmpty('browse', '') : tab,
		search: orEmpty('search', tab === 'search' ? search : ''),
		// Kept while a list is showing: someone may pick "Author" before typing a name.
		type: type !== 'term' ? type : undefined,
		features: features.length ? features.join(',') : undefined,
		paged: page > 1 ? page : undefined,
		theme: orEmpty('theme', theme),
	};
};

/**
 * What to say when a list has nothing in it.
 *
 * @param {object} view     The view.
 * @param {string} favorite The WordPress.org username in use.
 * @returns {{title: string, text: string}} The empty state's words.
 */
const emptyWords = (view, favorite) => {
	if (view.tab === 'favorites' && !view.features.length) {
		return favorite
			? {
					title: __('No favorites yet', 'admin-redesign-exploration'),
					text: sprintf(
						/* translators: %s: WordPress.org username. */
						__('%s has not marked any themes as favorites on WordPress.org.', 'admin-redesign-exploration'),
						favorite,
					),
				}
			: {
					title: __('Whose favorites?', 'admin-redesign-exploration'),
					text: __('Enter a WordPress.org username above to see the themes that person marked as favorites.', 'admin-redesign-exploration'),
				};
	}

	if (view.tab === 'search' || view.features.length) {
		return {
			title: __('No themes found', 'admin-redesign-exploration'),
			text: view.features.length
				? __('Try a different search, or fewer features.', 'admin-redesign-exploration')
				: __('Try a different search, or browse one of the lists above.', 'admin-redesign-exploration'),
		};
	}

	return {
		title: __('Nothing in this list', 'admin-redesign-exploration'),
		text: __('The theme directory returned no themes.', 'admin-redesign-exploration'),
	};
};

const ThemeInstallStage = () => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them without
	// declaring a per-route schema.
	const route = useSearch({ strict: false });
	const classic = useMemo(() => new URLSearchParams(window.location.search), []);
	const view = useMemo(() => viewFromUrl(route, classic), [route, classic]);

	// The classic screen opens its upload form on `tab=upload` (and on `?upload`, from its own button).
	const [isUploading, setIsUploading] = useState(() => !!CONFIG.upload && (classic.get('tab') === 'upload' || classic.has('upload')));
	// A username on its way to being remembered. After that the server knows it.
	const [favorite, setFavorite] = useState(null);
	// The theme someone asked to activate, until they say they mean it.
	const [confirming, setConfirming] = useState(null);
	const lastList = useRef(view.tab === 'search' ? DEFAULT_LIST : view.tab);
	const grid = useRef(null);

	// Where themes stood the last time this screen was open says nothing about now.
	useState(forget);

	const show = useCallback(
		(next, { replace = false } = {}) => {
			if (next.tab !== 'search') {
				lastList.current = next.tab;
			}

			void navigate({ to: '/', search: routeFromView(next, classic), replace, viewTransition: false });
		},
		[navigate, classic],
	);

	const path = listPath({ ...view, user: favorite ?? undefined });
	const { data, error, isLoading, reload, refresh } = useDirectory(path);
	const { resolve, busy, act } = useThemeActions({ onChanged: refresh, onActivate: setConfirming });

	// Activating changes the site for its visitors at once, so it asks first, as on the Themes screen.
	const onAct = useCallback((item, kind) => (kind === 'activate' ? setConfirming(item) : act(item, kind)), [act]);

	const items = useMemo(() => (data?.items ?? []).map(resolve), [data, resolve]);
	const total = data?.total ?? 0;
	const favoriteUser = data?.user ?? favorite ?? CONFIG.favoritesUser;

	// A new list or page starts at its top.
	useEffect(() => {
		grid.current?.closest('.admin-redesign-boot-content')?.scrollTo({ top: 0 });
	}, [path]);

	const dataView = useMemo(
		() => ({ type: 'table', search: view.search, page: view.page, perPage: CONFIG.perPage, filters: [], fields: [] }),
		[view.search, view.page],
	);

	const onChangeDataView = useCallback(
		(next) => {
			const resolved = typeof next === 'function' ? next(dataView) : next;
			const search = resolved.search ?? '';

			if (search !== view.search) {
				// Typing is one history entry, not one per keystroke. Clearing the field goes back to the list.
				show({ ...view, tab: search ? 'search' : lastList.current, search, page: 1 }, { replace: true });
				return;
			}

			if (resolved.page !== view.page) {
				show({ ...view, page: resolved.page });
			}
		},
		[dataView, view, show],
	);

	// A list with nothing in it has an empty state to say so; "0 themes" beside the title adds nothing.
	const subtitle = (total > 0 || isLoading || view.tab === 'search') && (
		<CountSubtitle
			isLoading={isLoading}
			label={
				view.tab === 'search'
					? sprintf(
							/* translators: %s: number of themes. */
							_n('%s result', '%s results', total, 'admin-redesign-exploration'),
							formatNumber(total),
						)
					: sprintf(
							/* translators: %s: number of themes. */
							_n('%s theme', '%s themes', total, 'admin-redesign-exploration'),
							formatNumber(total),
						)
			}
		/>
	);

	const empty = emptyWords(view, favoriteUser);

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Add Themes', 'admin-redesign-exploration')}
			subtitle={subtitle}
			navigation={
				<Lists
					tabs={CONFIG.tabs}
					current={view.tab === 'search' ? '' : view.tab}
					onChoose={(tab) => show({ ...view, tab, search: '', page: 1, theme: '' })}
				/>
			}
			actions={
				<>
					{!!CONFIG.classicUrl && (
						<Button variant="tertiary" href={CONFIG.classicUrl}>
							{__('Classic view', 'admin-redesign-exploration')}
						</Button>
					)}
					{!!CONFIG.upload && (
						<Button variant="secondary" icon={upload} onClick={() => setIsUploading(true)}>
							{__('Upload theme', 'admin-redesign-exploration')}
						</Button>
					)}
				</>
			}
		>
			<DataViews
				data={items}
				fields={NO_FIELDS}
				view={dataView}
				onChangeView={onChangeDataView}
				paginationInfo={{ totalItems: total, totalPages: data?.totalPages ?? 0 }}
				defaultLayouts={{ table: {} }}
				getItemId={(item) => item.slug}
				isLoading={isLoading}
				searchLabel={__('Search themes', 'admin-redesign-exploration')}
			>
				<div className="admin-redesign-directory">
					<div className="admin-redesign-directory__toolbar">
						<DataViews.Search label={__('Search themes', 'admin-redesign-exploration')} />
						<SelectControl
							// The height of DataViews' search field beside it.
							size="compact"
							__nextHasNoMarginBottom
							hideLabelFromVision
							label={__('Search by', 'admin-redesign-exploration')}
							value={view.type}
							options={SEARCH_TYPES}
							onChange={(type) => show({ ...view, type, page: 1 }, { replace: true })}
						/>
						<FeatureFilter value={view.features} onChange={(features) => show({ ...view, features, page: 1 }, { replace: true })} />
					</div>

					{view.tab === 'favorites' && (
						<FavoritesForm
							user={favoriteUser}
							help={__('Themes marked as favorites on WordPress.org show up here.', 'admin-redesign-exploration')}
							onSubmit={(user) => {
								setFavorite(user);
								show({ ...view, page: 1 }, { replace: true });
							}}
						/>
					)}

					{!!error && (
						<div className="admin-redesign-screen__no-results">
							<h2>{__('The theme directory could not be reached', 'admin-redesign-exploration')}</h2>
							<p>{error}</p>
							<Button variant="secondary" onClick={reload}>
								{__('Try again', 'admin-redesign-exploration')}
							</Button>
						</div>
					)}

					{!error && (isLoading || items.length > 0) && (
						<ul ref={grid} className="admin-redesign-theme-install__grid" aria-busy={isLoading || undefined}>
							{isLoading
								? SKELETONS.map((index) => <ThemeCardSkeleton key={index} />)
								: items.map((item) => (
										<ThemeCard
											key={item.slug}
											item={item}
											busy={busy[item.slug]}
											onAct={onAct}
											onOpen={(theme) => show({ ...view, theme })}
										/>
									))}
						</ul>
					)}

					{!error && !isLoading && items.length === 0 && (
						<div className="admin-redesign-screen__no-results">
							<h2>{empty.title}</h2>
							<p>{empty.text}</p>
						</div>
					)}

					{!error && !isLoading && (data?.totalPages ?? 0) > 1 && (
						<div className="admin-redesign-directory__pagination">
							<DataViews.Pagination />
						</div>
					)}
				</div>
			</DataViews>

			<DetailsDrawer
				slug={view.theme || null}
				items={items}
				resolve={resolve}
				busy={busy}
				onAct={onAct}
				onClose={() => show({ ...view, theme: '' })}
				onSearchTag={(tag) => show({ tab: 'search', search: tag, type: 'tag', features: [], page: 1, theme: '' })}
			/>

			<ConfirmDialog
				isOpen={!!confirming}
				confirmButtonText={__('Activate', 'admin-redesign-exploration')}
				onConfirm={() => {
					void act(resolve(confirming), 'activate');
					setConfirming(null);
				}}
				onCancel={() => setConfirming(null)}
			>
				{!!confirming && (
					<>
						<strong>
							{sprintf(
								/* translators: %s: theme name. */
								__('Activate %s?', 'admin-redesign-exploration'),
								confirming.name,
							)}
						</strong>{' '}
						{__('This changes how the whole site looks to visitors, immediately.', 'admin-redesign-exploration')}
					</>
				)}
			</ConfirmDialog>

			{isUploading && (
				<UploadModal
					config={CONFIG.upload}
					field="themezip"
					title={__('Upload theme', 'admin-redesign-exploration')}
					help={__('Install or update a theme from a .zip file you have downloaded.', 'admin-redesign-exploration')}
					fileLabel={__('Theme zip file', 'admin-redesign-exploration')}
					onClose={() => setIsUploading(false)}
				/>
			)}
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(ThemeInstallStage);
