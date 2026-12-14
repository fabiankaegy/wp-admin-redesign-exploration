/**
 * Plugins → Add Plugin — content module.
 *
 * The plugin directory as cards: the directory's own lists as the views row, search by keyword,
 * author or tag, a plugin's details in a drawer, and install, activate and update in place.
 *
 * Not a DataViews layout. The directory decides the order and offers no sort and no filters, and
 * a card needs its action on its face, where a DataViews grid keeps actions in a menu. DataViews
 * still wraps the page, for its search field and its pagination: the same two controls, in the
 * same places, as every list screen.
 *
 * Which list, which search, which page and which plugin's details are open all live in the URL,
 * in boot's route. The classic screen's own arguments (`tab`, `s`, `type`, `paged`) are read when
 * the route says nothing, so a link written for the classic screen opens the same view here.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import { Button, SelectControl, TextControl } from '@wordpress/components';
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
import { BROWSE_TABS, CONFIG, DEFAULT_TAB } from './config';
import useDirectory, { forget, listPath } from './use-directory';
import usePluginActions from './use-plugin-actions';
import PluginCard, { PluginCardSkeleton } from './plugin-card';
import DetailsDrawer from './details-drawer';
import UploadModal from './upload-modal';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';
import './admin.css';

const SEARCH_TYPES = [
	{ value: 'term', label: __('Keyword', 'admin-redesign-exploration') },
	{ value: 'author', label: __('Author', 'admin-redesign-exploration') },
	{ value: 'tag', label: __('Tag', 'admin-redesign-exploration') },
];

const isSearchType = (value) => SEARCH_TYPES.some((type) => type.value === value);

/** DataViews needs a field list; the cards draw themselves. */
const NO_FIELDS = [];

const SKELETONS = Array.from({ length: 9 }, (_, index) => index);

/**
 * The view the URL asks for.
 *
 * @param {object}          route   Boot's route search params.
 * @param {URLSearchParams} classic The document's own query, as the classic screen reads it.
 * @returns {{tab: string, search: string, type: string, page: number, plugin: string}} The view.
 */
const viewFromUrl = (route, classic) => {
	const read = (name) => route[name] ?? classic.get(name) ?? '';
	const search = String(read('s'));
	const tab = String(read('tab'));
	const type = String(read('type'));

	return {
		// A search with nothing to search for is the first list.
		tab: (tab === 'search' && search) || BROWSE_TABS.includes(tab) ? tab : DEFAULT_TAB,
		search: tab === 'search' ? search : '',
		type: isSearchType(type) ? type : 'term',
		page: Math.max(1, parseInt(read('paged'), 10) || 1),
		plugin: String(route.plugin ?? ''),
	};
};

/**
 * The route for a view. Every argument is written, so the route always has the last word over
 * the classic arguments still in the address.
 *
 * @param {object} view The view.
 * @returns {object} Route search params.
 */
const routeFromView = ({ tab, search, type, page, plugin }) => ({
	tab,
	s: search || undefined,
	// Kept while a list is showing: someone may pick "Author" before typing a name.
	type: type !== 'term' ? type : undefined,
	paged: page > 1 ? page : undefined,
	plugin: plugin || undefined,
});

/**
 * The directory's lists, as the header's views row. A tab a plugin added is a link to the classic
 * screen, which is where that plugin draws it.
 *
 * @param {object}   props          Component props.
 * @param {string}   props.current  The list showing; none while searching.
 * @param {Function} props.onChoose Show a list.
 * @returns {object} The row.
 */
const Lists = ({ current, onChoose }) => (
	<ul className="admin-redesign-views-nav">
		{CONFIG.tabs.map((tab) => (
			<li key={tab.id}>
				{tab.url ? (
					<a className="admin-redesign-views-nav__item" href={tab.url}>
						{tab.label}
					</a>
				) : (
					<button
						type="button"
						className="admin-redesign-views-nav__item"
						aria-current={current === tab.id ? 'true' : undefined}
						onClick={() => onChoose(tab.id)}
					>
						{tab.label}
					</button>
				)}
			</li>
		))}
	</ul>
);

/**
 * Whose favorites to show. The directory keeps favorites per WordPress.org account, and the
 * username is remembered for the person, as on the classic screen.
 *
 * @param {object}   props          Component props.
 * @param {string}   props.user     The username in use.
 * @param {Function} props.onSubmit Show another person's favorites.
 * @returns {object} The form.
 */
const FavoritesForm = ({ user, onSubmit }) => {
	const [value, setValue] = useState(user);

	useEffect(() => setValue(user), [user]);

	return (
		<form
			className="admin-redesign-plugin-install__favorites"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit(value.trim());
			}}
		>
			<div className="admin-redesign-plugin-install__favorites-row">
				<TextControl
					__next40pxDefaultSize
					__nextHasNoMarginBottom
					label={__('WordPress.org username', 'admin-redesign-exploration')}
					value={value}
					onChange={setValue}
					autoComplete="off"
					spellCheck={false}
				/>
				<Button __next40pxDefaultSize variant="secondary" type="submit" disabled={value.trim() === user} accessibleWhenDisabled>
					{__('Get favorites', 'admin-redesign-exploration')}
				</Button>
			</div>
			<p className="admin-redesign-plugin-install__favorites-help">
				{__('Plugins marked as favorites on WordPress.org show up here.', 'admin-redesign-exploration')}
			</p>
		</form>
	);
};

/**
 * What to say when a list has nothing in it.
 *
 * @param {object} view     The view.
 * @param {string} favorite The WordPress.org username in use.
 * @returns {{title: string, text: string}} The empty state's words.
 */
const emptyWords = (view, favorite) => {
	if (view.tab === 'search') {
		return {
			title: __('No plugins found', 'admin-redesign-exploration'),
			text: __('Try a different search, or browse one of the lists above.', 'admin-redesign-exploration'),
		};
	}

	if (view.tab === 'favorites') {
		return favorite
			? {
					title: __('No favorites yet', 'admin-redesign-exploration'),
					text: sprintf(
						/* translators: %s: WordPress.org username. */
						__('%s has not marked any plugins as favorites on WordPress.org.', 'admin-redesign-exploration'),
						favorite,
					),
				}
			: {
					title: __('Whose favorites?', 'admin-redesign-exploration'),
					text: __('Enter a WordPress.org username above to see the plugins that person marked as favorites.', 'admin-redesign-exploration'),
				};
	}

	return {
		title: __('Nothing in this list', 'admin-redesign-exploration'),
		text: __('The plugin directory returned no plugins.', 'admin-redesign-exploration'),
	};
};

const PluginInstallStage = () => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them without
	// declaring a per-route schema.
	const route = useSearch({ strict: false });
	const classic = useMemo(() => new URLSearchParams(window.location.search), []);
	const view = useMemo(() => viewFromUrl(route, classic), [route, classic]);

	// The classic screen opens its upload form on `tab=upload`.
	const [isUploading, setIsUploading] = useState(() => !!CONFIG.upload && (route.tab ?? classic.get('tab')) === 'upload');
	// A username on its way to being remembered. After that the server knows it.
	const [favorite, setFavorite] = useState(null);
	const lastList = useRef(view.tab === 'search' ? DEFAULT_TAB : view.tab);
	const grid = useRef(null);

	// Where plugins stood the last time this screen was open says nothing about now.
	useState(forget);

	const show = useCallback(
		(next, { replace = false } = {}) => {
			if (next.tab !== 'search') {
				lastList.current = next.tab;
			}

			void navigate({ to: '/', search: routeFromView(next), replace, viewTransition: false });
		},
		[navigate],
	);

	const path = listPath({ ...view, user: favorite ?? undefined });
	const { data, error, isLoading, reload, refresh } = useDirectory(path);
	const { resolve, busy, act } = usePluginActions({ onChanged: refresh });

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

	// A list with nothing in it has an empty state to say so; "0 plugins" beside the title adds nothing.
	const subtitle = (total > 0 || isLoading || view.tab === 'search') && (
		<CountSubtitle
			isLoading={isLoading}
			label={
				view.tab === 'search'
					? sprintf(
							/* translators: %s: number of plugins. */
							_n('%s result', '%s results', total, 'admin-redesign-exploration'),
							formatNumber(total),
						)
					: sprintf(
							/* translators: %s: number of plugins. */
							_n('%s plugin', '%s plugins', total, 'admin-redesign-exploration'),
							formatNumber(total),
						)
			}
		/>
	);

	const empty = emptyWords(view, favoriteUser);

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Add Plugins', 'admin-redesign-exploration')}
			subtitle={subtitle}
			navigation={
				<Lists
					current={view.tab === 'search' ? '' : view.tab}
					onChoose={(tab) => show({ ...view, tab, search: '', page: 1, plugin: '' })}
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
							{__('Upload plugin', 'admin-redesign-exploration')}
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
				searchLabel={__('Search plugins', 'admin-redesign-exploration')}
			>
				<div className="admin-redesign-plugin-install">
					<div className="admin-redesign-plugin-install__toolbar">
						<DataViews.Search label={__('Search plugins', 'admin-redesign-exploration')} />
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
					</div>

					{view.tab === 'favorites' && (
						<FavoritesForm
							user={favoriteUser}
							onSubmit={(user) => {
								setFavorite(user);
								show({ ...view, page: 1 }, { replace: true });
							}}
						/>
					)}

					{!!error && (
						<div className="admin-redesign-screen__no-results">
							<h2>{__('The plugin directory could not be reached', 'admin-redesign-exploration')}</h2>
							<p>{error}</p>
							<Button variant="secondary" onClick={reload}>
								{__('Try again', 'admin-redesign-exploration')}
							</Button>
						</div>
					)}

					{!error && (isLoading || items.length > 0) && (
						<ul ref={grid} className="admin-redesign-plugin-install__grid" aria-busy={isLoading || undefined}>
							{isLoading
								? SKELETONS.map((index) => <PluginCardSkeleton key={index} />)
								: items.map((item) => (
										<PluginCard
											key={item.slug}
											item={item}
											busy={busy[item.slug]}
											onAct={act}
											onOpen={(plugin) => show({ ...view, plugin })}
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
						<div className="admin-redesign-plugin-install__pagination">
							<DataViews.Pagination />
						</div>
					)}
				</div>
			</DataViews>

			<DetailsDrawer
				slug={view.plugin || null}
				items={items}
				resolve={resolve}
				busy={busy}
				onAct={act}
				onClose={() => show({ ...view, plugin: '' })}
				onSearchTag={(tag) => show({ tab: 'search', search: tag, type: 'tag', page: 1, plugin: '' })}
			/>

			{isUploading && <UploadModal config={CONFIG.upload} onClose={() => setIsUploading(false)} />}
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(PluginInstallStage);
