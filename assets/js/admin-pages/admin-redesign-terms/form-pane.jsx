/**
 * The split layout's right-hand pane: the selected term's form, in place.
 *
 * The same `TermForm` the drawer hosts, in a pane instead of over the list. That is the whole
 * point of the split layout — a term is four fields, so editing one should not cost a modal, and
 * clicking down the list should edit term after term with the form never leaving the screen.
 *
 * The form is keyed on the row, so selecting another term REMOUNTS it. That is deliberate rather
 * than incidental: `TermForm` takes its draft and its "what it opened with" baseline from `useState`
 * initialisers, which is what makes the save send only the fields that moved. A form that kept its
 * state across a selection change would diff the new term against the old one's values.
 */

import { __, sprintf } from '@wordpress/i18n';

import { CONFIG } from './config';
import TermForm from './term-form';
import { termName } from './fields';

/**
 * The pane's heading: which term is being edited, or that a new one is being added.
 *
 * @param {object|null} item      Selected row, or null when creating.
 * @param {boolean}     isCreating Whether the pane is showing a create form.
 * @returns {string} Heading.
 */
function paneTitle(item, isCreating) {
	if (isCreating) {
		return sprintf(
			/* translators: %s: lowercase singular taxonomy label, e.g. "category". */
			__('Add new %s', 'admin-redesign-exploration'),
			CONFIG.singularLabel,
		);
	}

	return termName(item) || __('(no name)', 'admin-redesign-exploration');
}

/**
 * The form pane.
 *
 * @param {object}        props                 Component props.
 * @param {object|null}   props.item            The row being edited, or null to create.
 * @param {boolean}       props.isCreating      Whether the pane is showing a create form.
 * @param {Function}      props.onSaved         Called as `(row, message)` after a successful write.
 * @param {Function}      props.onCancel        Called when the actor backs out.
 * @param {Function}      [props.onError]       Called with a human-readable failure message.
 * @param {Function}      [props.onDeleted]     Called after the term in the pane is deleted.
 * @param {Function}      [props.notifySuccess] Success snackbar dispatcher, for the delete.
 * @param {Function}      [props.notifyError]   Error snackbar dispatcher, for the delete.
 * @param {Function}      [props.onDirtyChange] Called with whether the form holds unsaved edits.
 * @param {number|string} [props.resetToken]    Changing this remounts the form, which is how
 * "Cancel" discards edits to a term that stays selected.
 * @returns {object} The pane.
 */
const FormPane = ({
	item,
	isCreating,
	onSaved,
	onCancel,
	onError,
	onDeleted,
	notifySuccess,
	notifyError,
	onDirtyChange,
	resetToken = 0,
}) => {
	// Nothing selected and nothing being added: the list is empty or still loading, and a form with
	// no subject would be four controls that write nowhere.
	if (!isCreating && !item?.id) {
		return (
			<aside className="admin-redesign__form-pane">
				<div className="admin-redesign__form-pane-empty">
					<p>
						{sprintf(
							/* translators: %s: lowercase singular taxonomy label, e.g. "category". */
							__('Select a %s to edit it.', 'admin-redesign-exploration'),
							CONFIG.singularLabel,
						)}
					</p>
				</div>
			</aside>
		);
	}

	return (
		<aside
			className="admin-redesign__form-pane"
			aria-label={paneTitle(item, isCreating)}
		>
			<header className="admin-redesign__form-pane-header">
				<h2 dir="auto">{paneTitle(item, isCreating)}</h2>
			</header>
			<TermForm
				key={isCreating ? 'new' : `${item.id}:${resetToken}`}
				item={isCreating ? null : item}
				onSaved={onSaved}
				onCancel={onCancel}
				onError={onError}
				onDeleted={onDeleted}
				notifySuccess={notifySuccess}
				notifyError={notifyError}
				onDirtyChange={onDirtyChange}
			/>
		</aside>
	);
};

export default FormPane;
