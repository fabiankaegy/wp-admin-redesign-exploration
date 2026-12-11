/**
 * The right-hand slideover every "edit this record without leaving the list" panel is built on.
 *
 * A slideover, not a centered modal: a modal takes the list away, while a slideover leaves it
 * beside the form, so the actor keeps their place, their filters and their sense of where in the
 * list they are.
 *
 * `__experimentalUseDialog` is the primitive `Modal` itself composes internally
 * (`useConstrainedTabbing` + `useFocusOnMount` + `useFocusReturn` + Escape-to-close), so a
 * hand-rolled container keeps every accessible behaviour a real modal has: focus lands inside on
 * open, Tab stays inside, Escape closes, and focus returns to whatever opened it.
 *
 * Every dismissal path — the header close, the scrim, Escape, the hosted form's own Cancel —
 * funnels through one `requestClose`, which is the only place that can ask about unsaved work.
 * Dirtiness is tracked by listening for bubbled `input`/`change` inside the panel: coarse (it does
 * not diff values back to their originals), but it needs no cooperation from the form's own state,
 * so the form stays a form and the panel stays a container.
 *
 * `children` is a render prop, because the form's Cancel button has to go through the SAME
 * `requestClose` the panel's own chrome does. Handing the form a bare `onClose` would give it a
 * second dismissal path that skips the unsaved-changes question.
 */

import { __ } from '@wordpress/i18n';
import { useCallback, useRef } from '@wordpress/element';
import { Button } from '@wordpress/components';
// `__experimentalUseDialog` is the package's real export name.
import { __experimentalUseDialog as useDialog, useInstanceId } from '@wordpress/compose';
import { close } from '@wordpress/icons';

import './edit-panel.css';

/**
 * Right-hand slideover.
 *
 * @param {object}          props                 Component props.
 * @param {string}          props.title           Heading, and the panel's accessible name.
 * @param {Function}        props.onClose         Close the panel, no questions asked.
 * @param {string}          [props.discardPrompt] Confirmation shown when closing with unsaved
 * edits. Omit to close without asking, for a panel that saves as it goes.
 * @param {Function|object} props.children        Called with `{ requestClose }`, or plain content.
 * @returns {object} The panel.
 */
const SlideOver = ({ title, onClose, discardPrompt, children }) => {
	const isDirtyRef = useRef(false);
	const titleId = useInstanceId(SlideOver, 'admin-redesign-edit-panel-title');

	// The ref is read at dismiss time only, so tracking dirtiness costs no re-render.
	const markDirty = useCallback(() => {
		isDirtyRef.current = true;
	}, []);

	const requestClose = useCallback(() => {
		if (
			isDirtyRef.current &&
			discardPrompt &&
			// eslint-disable-next-line no-alert
			!window.confirm(discardPrompt)
		) {
			return;
		}

		onClose();
	}, [onClose, discardPrompt]);

	const [dialogRef] = useDialog({ onClose: requestClose });

	return (
		<>
			<div
				className="admin-redesign-edit-panel__scrim"
				onClick={requestClose}
				aria-hidden="true"
			/>
			<aside
				ref={dialogRef}
				className="admin-redesign-edit-panel"
				// A `dialog` element is a top-layer control opened through `showModal()`. This is
				// a slideover rendered inline inside the screen, so the role carries the semantics
				// without the element's positioning and dismissal behaviour.
				// eslint-disable-next-line jsx-a11y/prefer-tag-over-role
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				onInputCapture={markDirty}
				onChangeCapture={markDirty}
			>
				<header className="admin-redesign-edit-panel__header">
					<h2 id={titleId}>{title}</h2>
					<Button
						icon={close}
						label={__('Close', 'admin-redesign-exploration')}
						onClick={requestClose}
						size="small"
					/>
				</header>
				<div className="admin-redesign-edit-panel__body">
					{typeof children === 'function' ? children({ requestClose }) : children}
				</div>
			</aside>
		</>
	);
};

export default SlideOver;
