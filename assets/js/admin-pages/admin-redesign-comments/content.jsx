/**
 * Comments — content module.
 *
 * DataViews over core's `/wp/v2/comments`, paged, searched and filtered by status on the
 * server. The views row is the classic screen's status links, with their counts. A moderation
 * action refreshes the list, the counts and the admin menu's pending bubble together.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useCallback, useMemo, useState } from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import { Button } from '@wordpress/components';
import { useDispatch } from '@wordpress/data';
import { store as coreStore, useEntityRecords } from '@wordpress/core-data';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import ViewsNav from '../../admin-shared/views-nav';
import useNotices from '../../admin-shared/use-notices';
import useRowExtras from '../../admin-shared/use-row-extras';
import { refreshChrome } from '../../admin-shared/refresh-chrome';
import getFields, { CONFIG } from './fields';
import getActions from './actions';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';
import './admin.css';

const STATUS_PARAM = { approved: 'approve', hold: 'hold', spam: 'spam', trash: 'trash' };

const DEFAULT_VIEW = {
	type: 'table',
	page: 1,
	perPage: 20,
	search: '',
	filters: [],
	sort: { field: 'date', direction: 'desc' },
	titleField: 'author_name',
	mediaField: 'avatar',
	showMedia: true,
	fields: ['content', 'post', 'status', 'date', ...Object.keys(CONFIG.pluginColumns ?? {}).map((id) => `plugin-${id}`)],
	layout: {
		density: 'balanced',
		styles: { author_name: { width: '220px' }, content: { minWidth: '280px' }, post: { maxWidth: '220px' } },
	},
};

const DEFAULT_LAYOUTS = {
	table: { titleField: 'author_name', mediaField: 'avatar', showMedia: true },
	list: { titleField: 'author_name', mediaField: 'avatar', descriptionField: 'content', showMedia: true },
};

/**
 * The `/wp/v2/comments` query for a view. With no status filter it is the classic "All":
 * approved and pending.
 *
 * @param {object} view DataViews view.
 * @returns {object} Query.
 */
const queryFromView = (view) => {
	const filters = view.filters ?? [];
	const status = filters.find((filter) => filter.field === 'status' && filter.value?.length);
	const author = filters.find((filter) => filter.field === 'author' && filter.value?.length);

	return {
		context: 'edit',
		page: view.page,
		per_page: view.perPage,
		search: view.search || undefined,
		orderby: 'date_gmt',
		order: view.sort?.direction ?? 'desc',
		status: status ? status.value.map((value) => STATUS_PARAM[value] ?? value) : ['approve', 'hold'],
		author: author ? author.value : undefined,
		post: CONFIG.post?.id || undefined,
	};
};

/**
 * The counts a fresh render of this page printed.
 *
 * @param {Document} doc Rendered page.
 * @returns {object|null} Counts.
 */
const countsIn = (doc) => {
	for (const script of doc.querySelectorAll('script:not([src])')) {
		// Greedy to the last `};`: WordPress appends a `sourceURL` comment after the statement.
		const match = script.textContent.match(/window\.adminRedesignComments\s*=\s*(\{.*\});/s);

		if (match) {
			try {
				return JSON.parse(match[1]).counts ?? null;
			} catch {
				return null;
			}
		}
	}

	return null;
};

const CommentsStage = () => {
	const [view, setView] = useState(DEFAULT_VIEW);
	const [selection, setSelection] = useState([]);
	const [counts, setCounts] = useState(CONFIG.counts ?? {});

	const { notifySuccess, notifyError } = useNotices();
	const { saveEntityRecord, deleteEntityRecord, invalidateResolutionForStoreSelector } = useDispatch(coreStore);

	const query = useMemo(() => queryFromView(view), [view]);
	const { records, isResolving, totalItems, totalPages } = useEntityRecords('root', 'comment', query);
	const comments = useMemo(() => records ?? [], [records]);
	const extras = useRowExtras(
		comments.map((comment) => comment.id),
		CONFIG.extras,
	);

	// A moderated comment leaves its view: read the list again, and bring the counts and the
	// menu's pending bubble up to date from a fresh render.
	const onChanged = useCallback(() => {
		setSelection([]);
		invalidateResolutionForStoreSelector('getEntityRecords');
		refreshChrome()
			.then((result) => {
				const fresh = result.doc ? countsIn(result.doc) : null;

				if (fresh) {
					setCounts(fresh);
				}
			})
			.catch(() => {});
	}, [invalidateResolutionForStoreSelector]);

	const fields = useMemo(() => getFields(extras), [extras]);
	const actions = useMemo(
		() => getActions({ extras, saveEntityRecord, deleteEntityRecord, notifySuccess, notifyError, onChanged }),
		[extras, saveEntityRecord, deleteEntityRecord, notifySuccess, notifyError, onChanged],
	);

	const views = [
		{ id: 'all', label: __('All', 'admin-redesign-exploration'), count: counts.all, filters: [] },
		{
			id: 'mine',
			label: __('Mine', 'admin-redesign-exploration'),
			count: counts.mine,
			filters: [{ field: 'author', operator: 'isAny', value: [CONFIG.currentUserId] }],
		},
		{
			id: 'hold',
			label: __('Pending', 'admin-redesign-exploration'),
			count: counts.hold,
			filters: [{ field: 'status', operator: 'isAny', value: ['hold'] }],
		},
		{
			id: 'approved',
			label: __('Approved', 'admin-redesign-exploration'),
			count: counts.approved,
			filters: [{ field: 'status', operator: 'isAny', value: ['approved'] }],
		},
		{
			id: 'spam',
			label: __('Spam', 'admin-redesign-exploration'),
			count: counts.spam,
			filters: [{ field: 'status', operator: 'isAny', value: ['spam'] }],
		},
		{
			id: 'trash',
			label: __('Trash', 'admin-redesign-exploration'),
			count: counts.trash,
			filters: [{ field: 'status', operator: 'isAny', value: ['trash'] }],
		},
	].filter((entry) => entry.id === 'all' || entry.count > 0);

	const subtitle = (
		<span aria-live="polite">
			{isResolving && !records
				? __('Loading…', 'admin-redesign-exploration')
				: sprintf(
						/* translators: %d: number of comments. */
						_n('%d comment', '%d comments', totalItems ?? 0, 'admin-redesign-exploration'),
						totalItems ?? 0,
					)}
		</span>
	);

	return (
		<AdminPageLayout
			title={
				CONFIG.post
					? sprintf(
							/* translators: %s: post title. */
							__('Comments on “%s”', 'admin-redesign-exploration'),
							CONFIG.post.title,
						)
					: CONFIG.title || __('Comments', 'admin-redesign-exploration')
			}
			subtitle={subtitle}
			navigation={<ViewsNav views={views} ownFields={['status', 'author']} view={view} onChangeView={setView} />}
			actions={
				!!CONFIG.classicUrl && (
					<Button variant="tertiary" href={CONFIG.classicUrl}>
						{__('Classic view', 'admin-redesign-exploration')}
					</Button>
				)
			}
			contentClassName="admin-redesign-boot-content--flush"
		>
			<div className="admin-redesign-screen">
				<div className="admin-redesign-screen__records admin-redesign-comments__records">
					<DataViews
						data={comments}
						fields={fields}
						view={view}
						onChangeView={setView}
						actions={actions}
						defaultLayouts={DEFAULT_LAYOUTS}
						paginationInfo={{ totalItems: totalItems ?? 0, totalPages: totalPages ?? 0 }}
						isLoading={isResolving && !records}
						getItemId={(comment) => String(comment.id)}
						selection={selection}
						onChangeSelection={setSelection}
						searchLabel={__('Search comments', 'admin-redesign-exploration')}
						empty={
							<div className="admin-redesign-screen__no-results">
								<h2>{__('No comments in this view', 'admin-redesign-exploration')}</h2>
								<p>{__('Try a different search, or another view above.', 'admin-redesign-exploration')}</p>
							</div>
						}
					/>
				</div>
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(CommentsStage);
