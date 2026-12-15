/**
 * Markup core printed for the screen, taken into the page.
 *
 * Core's file still renders these screens, and the generated page hides what it printed. A
 * screen reads what it needs from that markup, and MOVES (not copies) what it shows, so scripts
 * bound to it (core's, a plugin's) keep working.
 */

import { useEffect, useRef, useState } from '@wordpress/element';

/**
 * Core's markup for this screen: the first match in the content area outside the app.
 *
 * Read once, on the first render: the shell swaps a screen's server markup in before its stage
 * renders, and once moved the element is inside the app.
 *
 * @param {string} selector CSS selector.
 * @returns {Element|null} The element.
 */
export function useCoreMarkup(selector) {
	const [element] = useState(() => {
		const mount = document.querySelector('#wpbody-content > .boot-layout-container');

		return Array.from(document.querySelectorAll(`#wpbody-content ${selector}`)).find((node) => !mount?.contains(node)) ?? null;
	});

	return element;
}

/**
 * A host element core's markup is moved into.
 *
 * @param {Element|null} element The element to move in.
 * @returns {object} Ref for the host.
 */
export function useAdopt(element) {
	const ref = useRef(null);

	useEffect(() => {
		if (element && ref.current && element.parentNode !== ref.current) {
			ref.current.appendChild(element);
		}
	}, [element]);

	return ref;
}
