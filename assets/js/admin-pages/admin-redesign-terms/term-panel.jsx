/**
 * The term slideover: the shared panel, hosting the add/edit form.
 *
 * One component for both, because the panel's job is identical either way and the heading is the
 * only thing that differs. `item` being null is what says "this is a create" — one piece of state,
 * so there is no way to be open on a create and an edit at the same time.
 */

import { __, sprintf } from '@wordpress/i18n';

import SlideOver from '../../admin-shared/slide-over';
import { CONFIG } from './config';
import TermForm from './term-form';
import { termName } from './fields';

/**
 * The add/edit slideover.
 *
 * @param {object}      props                 Component props.
 * @param {object|null} props.item            The row being edited, or null to create a term.
 * @param {Function}    props.onSaved         Called as `(row, message)` after a successful write.
 * @param {Function}    props.onClose         Close the panel, no questions asked.
 * @param {Function}    [props.onError]       Called with a human-readable failure message.
 * @param {Function}    [props.onDeleted]     Called after the term in the panel is deleted.
 * @param {Function}    [props.notifySuccess] Success snackbar dispatcher, for the delete.
 * @param {Function}    [props.notifyError]   Error snackbar dispatcher, for the delete.
 * @returns {object} The panel.
 */
const TermPanel = ({ item, onSaved, onClose, onError, onDeleted, notifySuccess, notifyError }) => (
	<SlideOver
		title={
			item?.id
				? sprintf(
						/* translators: %s: term name. */
						__('Edit: %s', 'admin-redesign-exploration'),
						termName(item) || __('(no name)', 'admin-redesign-exploration'),
					)
				: sprintf(
						/* translators: %s: lowercase singular taxonomy label, e.g. "category". */
						__('Add new %s', 'admin-redesign-exploration'),
						CONFIG.singularLabel,
					)
		}
		onClose={onClose}
		discardPrompt={
			item?.id
				? __('Discard unsaved changes to this term?', 'admin-redesign-exploration')
				: __('Discard this new term?', 'admin-redesign-exploration')
		}
	>
		{({ requestClose }) => (
			<TermForm
				item={item}
				onSaved={onSaved}
				onCancel={requestClose}
				onError={onError}
				onDeleted={onDeleted}
				notifySuccess={notifySuccess}
				notifyError={notifyError}
			/>
		)}
	</SlideOver>
);

export default TermPanel;
