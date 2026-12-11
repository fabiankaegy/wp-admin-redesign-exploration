/**
 * Users → All Users — content module.
 *
 * DataViews over core's `/wp/v2/users`, paged, searched, sorted and filtered by role on the
 * server. The views row is the classic screen's role links: All, then each role with how many
 * people have it. Plugin columns and row links come from the classic list's own filters, for the
 * rows on screen (see `UsersScreen`).
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import { Button } from '@wordpress/components';
import { useDispatch } from '@wordpress/data';
import { store as coreStore, useEntityRecords } from '@wordpress/core-data';
import { plus } from '@wordpress/icons';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import ViewsNav from '../../admin-shared/views-nav';
import useNotices from '../../admin-shared/use-notices';
import getFields, { CONFIG } from './fields';
import getActions from './actions';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';
import './admin.css';

const ROLES = Array.isArray(CONFIG.roles) ? CONFIG.roles : [];

/** Everyone, as the classic "All" link counts: every role, and people with none. */
const TOTAL = ROLES.reduce((sum, role) => sum + role.count, 0) + (CONFIG.noRoleCount ?? 0);

/** Sortable fields, as `/wp/v2/users` names them. */
const ORDERBY = { name: 'name', email: 'email', registered_date: 'registered_date' };

const DEFAULT_VIEW = {
	type: 'table',
	page: 1,
	perPage: 20,
	search: '',
	filters: [],
	sort: { field: 'name', direction: 'asc' },
	titleField: 'name',
	mediaField: 'avatar',
	showMedia: true,
	fields: ['email', 'roles', 'posts', ...Object.keys(CONFIG.pluginColumns ?? {}).map((id) => `plugin-${id}`)],
	layout: { density: 'balanced', styles: { name: { minWidth: '260px' } } },
};

const DEFAULT_LAYOUTS = {
	table: {
		titleField: 'name',
		mediaField: 'avatar',
		showMedia: true,
	},
	list: {
		titleField: 'name',
		mediaField: 'avatar',
		descriptionField: 'email',
		showMedia: true,
	},
};

/**
 * The `/wp/v2/users` query for a view.
 *
 * @param {object} view DataViews view.
 * @returns {object} Query.
 */
const queryFromView = (view) => {
	const roles = (view.filters ?? []).find((filter) => filter.field === 'roles' && filter.value?.length);

	return {
		context: 'edit',
		page: view.page,
		per_page: view.perPage,
		search: view.search || undefined,
		orderby: ORDERBY[view.sort?.field] ?? 'name',
		order: view.sort?.direction ?? 'asc',
		roles: roles ? roles.value.join(',') : undefined,
	};
};

/**
 * Plugin cells and row links for the people on screen, from the classic list's filters.
 *
 * @param {number[]} ids User ids.
 * @returns {object} By user id.
 */
const useExtras = (ids) => {
	const [extras, setExtras] = useState({});
	const key = ids.join(',');

	useEffect(() => {
		if (!key || !CONFIG.extras?.url) {
			return undefined;
		}

		const controller = new AbortController();
		const body = new FormData();
		body.append('action', CONFIG.extras.action);
		body.append('_ajax_nonce', CONFIG.extras.nonce);
		key.split(',').forEach((id) => body.append('ids[]', id));

		window
			.fetch(CONFIG.extras.url, { method: 'POST', body, credentials: 'same-origin', signal: controller.signal })
			.then((response) => response.json())
			.then((result) => {
				if (result?.success) {
					setExtras((current) => ({ ...current, ...result.data }));
				}
			})
			.catch(() => {});

		return () => controller.abort();
	}, [key]);

	return extras;
};

const UsersStage = () => {
	const [view, setView] = useState(DEFAULT_VIEW);
	const [selection, setSelection] = useState([]);
	const { notifySuccess, notifyError } = useNotices();
	const { saveEntityRecord, deleteEntityRecord } = useDispatch(coreStore);

	const query = useMemo(() => queryFromView(view), [view]);
	const { records, isResolving, totalItems, totalPages } = useEntityRecords('root', 'user', query);
	const users = useMemo(() => records ?? [], [records]);
	const extras = useExtras(users.map((user) => user.id));

	// The result of a classic action this page was opened from ("New user created.").
	const announced = useRef(false);
	useEffect(() => {
		if (announced.current || !CONFIG.message?.text) {
			return;
		}

		announced.current = true;
		notifySuccess(
			CONFIG.message.text,
			CONFIG.message.editUrl
				? { actions: [{ label: __('Edit user', 'admin-redesign-exploration'), url: CONFIG.message.editUrl }] }
				: undefined,
		);
	}, [notifySuccess]);

	const fields = useMemo(() => getFields(extras), [extras]);

	const onDeleted = useCallback(() => setSelection([]), []);

	const actions = useMemo(
		() => getActions({ extras, saveEntityRecord, deleteEntityRecord, notifySuccess, notifyError, onDeleted }),
		[extras, saveEntityRecord, deleteEntityRecord, notifySuccess, notifyError, onDeleted],
	);

	const views = [
		{ id: 'all', label: __('All', 'admin-redesign-exploration'), count: TOTAL, filters: [] },
		...ROLES.filter((role) => role.count > 0).map((role) => ({
			id: `role-${role.value}`,
			label: role.label,
			count: role.count,
			filters: [{ field: 'roles', operator: 'isAny', value: [role.value] }],
		})),
	];

	const subtitle = (
		<span aria-live="polite">
			{isResolving && !records
				? __('Loading…', 'admin-redesign-exploration')
				: sprintf(
						/* translators: %d: number of people. */
						_n('%d person', '%d people', totalItems ?? 0, 'admin-redesign-exploration'),
						totalItems ?? 0,
					)}
		</span>
	);

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Users', 'admin-redesign-exploration')}
			subtitle={subtitle}
			navigation={<ViewsNav views={views} ownFields={['roles']} view={view} onChangeView={setView} />}
			actions={
				<>
					{!!CONFIG.classicUrl && (
						<Button variant="tertiary" href={CONFIG.classicUrl}>
							{__('Classic view', 'admin-redesign-exploration')}
						</Button>
					)}
					{!!CONFIG.newUrl && (
						<Button variant="primary" icon={plus} href={CONFIG.newUrl}>
							{__('Add user', 'admin-redesign-exploration')}
						</Button>
					)}
				</>
			}
			contentClassName="admin-redesign-boot-content--flush"
		>
			<div className="admin-redesign-screen">
				<div className="admin-redesign-screen__records">
					<DataViews
						data={users}
						fields={fields}
						view={view}
						onChangeView={setView}
						actions={actions}
						defaultLayouts={DEFAULT_LAYOUTS}
						paginationInfo={{ totalItems: totalItems ?? 0, totalPages: totalPages ?? 0 }}
						isLoading={isResolving && !records}
						getItemId={(user) => String(user.id)}
						selection={selection}
						onChangeSelection={setSelection}
						searchLabel={__('Search users', 'admin-redesign-exploration')}
						empty={
							<div className="admin-redesign-screen__no-results">
								<h2>{__('No one matches this view', 'admin-redesign-exploration')}</h2>
								<p>{__('Try a different search, or clear the filters.', 'admin-redesign-exploration')}</p>
							</div>
						}
					/>
				</div>
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(UsersStage);
