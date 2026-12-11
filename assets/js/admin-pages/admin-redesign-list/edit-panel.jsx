/**
 * Quick edit's surface: the shared slideover, hosting this screen's quick-edit form.
 *
 * Everything about the panel itself — the scrim, the focus management, the unsaved-changes
 * question, the one `requestClose` every dismissal path funnels through — lives in
 * `admin-shared/slide-over.jsx`, because the term screens need the identical thing. What is left
 * here is the two decisions that ARE about this screen: what the heading says, and what goes
 * inside.
 */

import { __, sprintf } from '@wordpress/i18n';

import SlideOver from '../../admin-shared/slide-over';
import { renderedTitle } from './fields';
import QuickEditForm from './quick-edit-form';

/**
 * The quick-edit slideover for one row.
 *
 * @param {object}   props           Component props.
 * @param {object}   props.item      The row being edited.
 * @param {Function} props.onSaved   Called as `(savedRecord, message)` after a successful write.
 * @param {Function} props.onClose   Close the panel, no questions asked.
 * @param {Function} [props.onError] Called with a human-readable failure message.
 * @returns {object} The panel.
 */
const EditPanel = ({ item, onSaved, onClose, onError }) => (
	<SlideOver
		title={sprintf(
			/* translators: %s: item title. */
			__('Quick edit: %s', 'admin-redesign-exploration'),
			renderedTitle(item) || __('(no title)', 'admin-redesign-exploration'),
		)}
		onClose={onClose}
		discardPrompt={__('Discard unsaved changes to this item?', 'admin-redesign-exploration')}
	>
		{({ requestClose }) => (
			<QuickEditForm
				item={item}
				onSaved={onSaved}
				onCancel={requestClose}
				onError={onError}
			/>
		)}
	</SlideOver>
);

export default EditPanel;
