/**
 * The right-hand drawer a record is edited in, over the list it came from.
 *
 * `@wordpress/ui`'s `Drawer`, which brings the focus trap, Escape, the backdrop, swipe to dismiss
 * and the slide in both directions; nothing here animates on its own.
 *
 * `record` is what decides whether the drawer is open, and it flips the moment the caller clears
 * it. The drawer keeps rendering the last record until it has finished sliding out
 * (`onOpenChangeComplete`), so the content never blanks mid-slide.
 *
 * `children( record )` renders the drawer's inside: `Drawer.Header`, then `Drawer.Content` and
 * `Drawer.Footer`, or a form that lays out its own scrolling body and actions.
 */

import { useEffect, useState } from '@wordpress/element';
import { Drawer } from '@wordpress/ui';

import './edit-panel.css';

const RecordDrawer = ({ record, onClose, className = '', children }) => {
	const [shown, setShown] = useState(record);

	useEffect(() => {
		if (record) {
			setShown(record);
		}
	}, [record]);

	return (
		<Drawer.Root
			open={!!record}
			onOpenChange={(isOpen) => !isOpen && onClose()}
			onOpenChangeComplete={(isOpen) => !isOpen && setShown(null)}
			swipeDirection="right"
		>
			<Drawer.Popup className={`admin-redesign-drawer ${className}`.trim()} size="large">
				{shown ? children(shown) : null}
			</Drawer.Popup>
		</Drawer.Root>
	);
};

export default RecordDrawer;
