/**
 * The post list's views: All, Mine, then one per status that has rows.
 *
 * Rendered by `admin-shared/views-nav.jsx`; see there for how views map onto filters.
 * Statuses with no rows are left out once counts are known, as the classic list's status
 * links do. Counts come from the server only for someone who sees every row (see
 * `ListScreen::get_status_counts()`); anyone else gets every status, without numbers.
 */

import { __ } from '@wordpress/i18n';

import ViewsNav from '../../admin-shared/views-nav';
import { AUTHOR_ELEMENTS, CONFIG, STATUS_ELEMENTS } from './config';

const OWN_FIELDS = ['status', 'author'];

/**
 * @returns {Array} The views, in order.
 */
const getViews = () => {
	const counts = CONFIG.statusCounts ?? {};
	const hasCounts = Object.keys(counts).length > 0;
	const me = CONFIG.currentUserId;

	const views = [{ id: 'all', label: __('All', 'admin-redesign-exploration'), filters: [] }];

	if (me && AUTHOR_ELEMENTS.some((element) => element.value === me)) {
		views.push({
			id: 'mine',
			label: __('Mine', 'admin-redesign-exploration'),
			filters: [{ field: 'author', operator: 'isAny', value: [me] }],
		});
	}

	STATUS_ELEMENTS.forEach((status) => {
		const count = hasCounts ? Number(counts[status.value] ?? 0) : undefined;

		if (count === 0) {
			return;
		}

		views.push({
			id: `status-${status.value}`,
			label: status.label,
			count,
			filters: [{ field: 'status', operator: 'isAny', value: [status.value] }],
		});
	});

	return views;
};

const VIEWS = getViews();

/**
 * @param {object}   props              Component props.
 * @param {object}   props.view         The DataViews view.
 * @param {Function} props.onChangeView View setter.
 * @returns {object} The views row.
 */
const ListViewsNav = ({ view, onChangeView }) => (
	<ViewsNav views={VIEWS} ownFields={OWN_FIELDS} view={view} onChangeView={onChangeView} />
);

export default ListViewsNav;
