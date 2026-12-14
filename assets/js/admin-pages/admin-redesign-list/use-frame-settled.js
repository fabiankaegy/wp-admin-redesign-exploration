/**
 * Whether the block preview iframe inside an element has finished drawing.
 *
 * `BlockPreview` puts an iframe on screen before anything is in it: a blank white box first,
 * then the post's blocks, then — a moment later, when their entities resolve — the template's
 * header and footer, which push everything below them down. Shown as it happens, the canvas
 * flashes and jumps. This reports `'settling'` from the moment an iframe appears until its
 * document has drawn something and stopped changing, so the caller can keep it hidden behind its
 * placeholder until then and reveal it once, finished.
 *
 * Only the first iframe settles: an iframe that stays mounted while its content changes (another
 * row in the split view) is already on screen, and hiding it again would blank the canvas on
 * every selection.
 *
 * @returns {Array} A callback ref for the element that holds the preview, and its state:
 *                  `'none'` (no iframe yet), `'settling'` (an iframe still drawing) or `'settled'`.
 */

import { useEffect, useState } from '@wordpress/element';

/** How long an iframe's document has to go without a change to count as drawn. */
const QUIET_MS = 250;

/** The longest a preview stays hidden, however busy its document is: past this, a half-drawn preview beats an endless spinner. */
const CAP_MS = 6000;

export default function useFrameSettled() {
	const [root, setRoot] = useState(null);
	const [state, setState] = useState('none');
	const isSettled = 'settled' === state;

	useEffect(() => {
		if (!root || isSettled) {
			return undefined;
		}

		let frame = null;
		let frameDocument = null;
		let frameObserver = null;
		let quiet = 0;
		let cap = 0;

		const settle = () => setState('settled');

		const hasDrawn = () => {
			const body = frameDocument?.body;

			// Blocks on the page, and none still loading: a template part shows a spinner until its
			// entity resolves, then its header or footer.
			return (
				!!body &&
				!!body.querySelector('.is-root-container > *') &&
				!body.querySelector('.components-spinner')
			);
		};

		// Every change restarts the quiet window; it only closes on a document with blocks in it.
		const bump = () => {
			window.clearTimeout(quiet);
			quiet = window.setTimeout(() => {
				if (hasDrawn()) {
					settle();
				}
			}, QUIET_MS);
		};

		const watch = () => {
			const next = root.querySelector('iframe');

			if (!next) {
				return;
			}

			if (!frame) {
				frame = next;
				setState((current) => ('none' === current ? 'settling' : current));
				cap = window.setTimeout(settle, CAP_MS);
				frame.addEventListener('load', watch);
			}

			// The iframe swaps its initial blank document for the real one on load.
			if (frame.contentDocument && frame.contentDocument !== frameDocument) {
				frameDocument = frame.contentDocument;
				frameObserver?.disconnect();
				frameObserver = new window.MutationObserver(bump);
				frameObserver.observe(frameDocument.documentElement, {
					childList: true,
					subtree: true,
					attributes: true,
				});
				bump();
			}
		};

		const rootObserver = new window.MutationObserver(watch);
		rootObserver.observe(root, { childList: true, subtree: true });
		watch();

		return () => {
			rootObserver.disconnect();
			frameObserver?.disconnect();
			frame?.removeEventListener('load', watch);
			window.clearTimeout(quiet);
			window.clearTimeout(cap);
		};
	}, [root, isSettled]);

	return [setRoot, state];
}
