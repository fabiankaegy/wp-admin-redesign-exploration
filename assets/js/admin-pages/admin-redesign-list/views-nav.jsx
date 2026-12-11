/**
 * The split view's first column, as in the Site Editor's Pages screen: the screen's title, its
 * description, and the views of the list (All, Published, Drafts…, Trash).
 *
 * The views are core's `view_list` for the post type when its entity view configuration has one
 * (core gives `page` one); otherwise the same list, derived from the statuses registered. A view
 * here is a status filter: picking one replaces the status filter and keeps the others, so it
 * round-trips through the URL like any filter, and setting the status from the filter chips
 * lights up the matching view.
 */

import { __, sprintf } from '@wordpress/i18n';
import {
	drafts,
	notAllowed,
	pages as allIcon,
	pending,
	published,
	scheduled,
	trash,
} from '@wordpress/icons';
import { Icon } from '@wordpress/components';

import { CONFIG, STATUS_ELEMENTS } from './config';

const ICONS = {
	publish: published,
	future: scheduled,
	draft: drafts,
	pending,
	private: notAllowed,
	trash,
};

const LABELS = {
	publish: __('Published', 'admin-redesign-exploration'),
	future: __('Scheduled', 'admin-redesign-exploration'),
	draft: __('Drafts', 'admin-redesign-exploration'),
	pending: __('Pending', 'admin-redesign-exploration'),
	private: __('Private', 'admin-redesign-exploration'),
	trash: __('Trash', 'admin-redesign-exploration'),
};

/**
 * The status a view filters to, or '' for all.
 *
 * @param {object} view A `view_list` entry's view.
 * @returns {string} Status.
 */
function viewStatus(view) {
	const filter = (view?.filters ?? []).find((entry) => entry.field === 'status');

	return filter ? String([].concat(filter.value)[0] ?? '') : '';
}

/**
 * The views to offer: core's `view_list`, or one per standard status the site registers.
 *
 * @returns {Array<{slug: string, title: string, status: string}>} Views.
 */
export function getViews() {
	const known = STATUS_ELEMENTS.map((element) => element.value);
	const configured = CONFIG.viewConfig?.view_list;

	// Core's own list, when it is one: some post types' configuration names only "All".
	const views = Array.isArray(configured) && configured.length > 1
		? configured.map((entry) => ({
				slug: String(entry.slug ?? ''),
				title: String(entry.title ?? ''),
				status: viewStatus(entry.view),
			}))
		: [
				{
					slug: 'all',
					/* translators: %s: plural post type name, e.g. "Posts". */
					title: sprintf(__('All %s', 'admin-redesign-exploration'), CONFIG.pageTitle),
					status: '',
				},
				...Object.keys(LABELS).map((status) => ({
					slug: status,
					title: LABELS[status],
					status,
				})),
			];

	return views.filter((entry) => !entry.status || known.includes(entry.status));
}

/**
 * The status the view's filters select, when they select exactly one.
 *
 * @param {object} view DataViews view.
 * @returns {string} Status, or '' for none or several.
 */
function activeStatus(view) {
	const filters = (view.filters ?? []).filter((entry) => entry.field === 'status');

	if (filters.length !== 1 || filters[0].operator !== 'isAny') {
		return filters.length ? null : '';
	}

	const values = [].concat(filters[0].value ?? []);

	return values.length === 1 ? String(values[0]) : null;
}

const ViewsNav = ({ view, onChangeView }) => {
	const current = activeStatus(view);

	const choose = (status) =>
		onChangeView({
			...view,
			page: 1,
			filters: [
				...(view.filters ?? []).filter((entry) => entry.field !== 'status'),
				...(status ? [{ field: 'status', operator: 'isAny', value: [status] }] : []),
			],
		});

	return (
		<nav
			className="admin-redesign-split__nav"
			aria-label={sprintf(
				/* translators: %s: plural post type name. */
				__('%s views', 'admin-redesign-exploration'),
				CONFIG.pageTitle,
			)}
		>
			<h1 className="admin-redesign-split__title">{CONFIG.pageTitle}</h1>
			{!!CONFIG.description && (
				<p className="admin-redesign-split__description">{CONFIG.description}</p>
			)}
			<ul className="admin-redesign-split__views">
				{getViews().map((entry) => (
					<li key={entry.slug}>
						<button
							type="button"
							className="admin-redesign-split__view"
							aria-current={current === entry.status ? 'page' : undefined}
							onClick={() => choose(entry.status)}
						>
							<Icon icon={entry.status ? (ICONS[entry.status] ?? published) : allIcon} />
							<span>{entry.title}</span>
						</button>
					</li>
				))}
			</ul>
		</nav>
	);
};

export default ViewsNav;
