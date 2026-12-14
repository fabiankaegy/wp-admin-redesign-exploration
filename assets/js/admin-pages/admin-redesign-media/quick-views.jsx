/**
 * The library's views: All media, Mine and Unattached, as the row under the page title.
 *
 * The same row the post lists have (see `admin-shared/views-nav.jsx`), with the three looks at a
 * library people ask for by name: the top of the sidebar in the design this screen follows, and the
 * classic library's own shortcuts. A view is a set of filters on the author and attachment fields,
 * so choosing one edits the view, the filter bar shows what it did, and the URL carries it.
 */

import { __ } from '@wordpress/i18n';

import ViewsNav from '../../admin-shared/views-nav';
import { CONFIG } from './config';
import { ATTACHED_FIELD } from './view-url';

const OWN_FIELDS = ['author', ATTACHED_FIELD];

const VIEWS = [
	{ id: 'all', label: __('All media', 'admin-redesign-exploration'), filters: [] },
	{
		id: 'mine',
		label: __('Mine', 'admin-redesign-exploration'),
		filters: [{ field: 'author', operator: 'isAny', value: [CONFIG.currentUserId] }],
	},
	{
		id: 'unattached',
		label: __('Unattached', 'admin-redesign-exploration'),
		filters: [{ field: ATTACHED_FIELD, operator: 'isAny', value: ['no'] }],
	},
];

/**
 * @param {object}   props              Component props.
 * @param {object}   props.view         The DataViews view.
 * @param {Function} props.onChangeView Change the view.
 * @returns {object} The views row.
 */
const QuickViews = ({ view, onChangeView }) => (
	<ViewsNav views={VIEWS} ownFields={OWN_FIELDS} view={view} onChangeView={onChangeView} />
);

export default QuickViews;
