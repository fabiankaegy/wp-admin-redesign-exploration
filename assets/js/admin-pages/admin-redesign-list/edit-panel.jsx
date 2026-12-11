/**
 * Quick edit's surface: the shared record drawer, hosting this screen's quick-edit form.
 *
 * Rendered all the time and opened by `item`, so the drawer can slide out after `item` is
 * cleared. The form renders the drawer's header, content and footer itself. `key` gives each
 * row a fresh form, so a draft never carries from one row to the next.
 */

import RecordDrawer from '../../admin-shared/record-drawer';
import QuickEditForm from './quick-edit-form';

const EditPanel = ({ item, onSaved, onClose, onError }) => (
	<RecordDrawer record={item} onClose={onClose} className="admin-redesign-quick-edit-drawer">
		{(shown) => (
			<QuickEditForm
				key={shown.id}
				item={shown}
				onSaved={onSaved}
				onCancel={onClose}
				onError={onError}
			/>
		)}
	</RecordDrawer>
);

export default EditPanel;
