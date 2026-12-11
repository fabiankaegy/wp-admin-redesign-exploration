/**
 * The term form in the shared record drawer, for the layouts with no pane to put it in.
 *
 * `target` is the term being edited, or `null` for a new one, or `undefined` when closed. The
 * drawer needs something truthy to stay open on, so the target travels wrapped.
 *
 * The form keeps its own scrolling body and actions row (it also lives in the split view's pane),
 * so it sits under the drawer's header directly rather than in `Drawer.Content`.
 */

import { __, sprintf } from '@wordpress/i18n';
import { Drawer } from '@wordpress/ui';

import RecordDrawer from '../../admin-shared/record-drawer';
import { CONFIG } from './config';
import TermForm from './term-form';
import { termName } from './fields';

const titleFor = (item) =>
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
			);

const TermPanel = ({
	isOpen,
	target,
	onSaved,
	onClose,
	onError,
	onDeleted,
	notifySuccess,
	notifyError,
}) => (
	<RecordDrawer
		record={isOpen ? { target } : null}
		onClose={onClose}
		className="admin-redesign-term-drawer"
	>
		{({ target: item }) => (
			<>
				<Drawer.Header>
					<Drawer.Title>{titleFor(item)}</Drawer.Title>
					<Drawer.CloseIconButton />
				</Drawer.Header>
				<TermForm
					key={item?.id ?? 'new'}
					item={item}
					onSaved={onSaved}
					onCancel={onClose}
					onError={onError}
					onDeleted={onDeleted}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
				/>
			</>
		)}
	</RecordDrawer>
);

export default TermPanel;
