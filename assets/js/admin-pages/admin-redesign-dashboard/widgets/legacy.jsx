/**
 * Compatibility mode: markup PHP printed, moved into the page.
 *
 * Moved, not copied: a plugin's scripts bound their handlers to these nodes on DOM ready, and
 * a copy would have none. The nodes go back to the hidden holder if the host ever unmounts, so
 * nothing a plugin holds a reference to is detached.
 */

import { useEffect, useRef } from '@wordpress/element';

import { CONFIG } from '../shared';

const holder = () => document.getElementById(CONFIG.legacyElementId);

/**
 * Tell a widget it has a size now. Charts drawn while their box was `display: none` measured
 * nothing; most chart libraries redraw on `resize`.
 */
export const announceResize = () => window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));

/**
 * Host for one element PHP printed into the holder.
 *
 * @param {object} props           Props.
 * @param {string} props.selector  Selector of the element, inside the holder.
 * @param {string} [props.className] Host class.
 * @returns {object} The host element.
 */
export const AdoptedMarkup = ({ selector, className }) => {
	const ref = useRef(null);

	useEffect(() => {
		const source = holder();
		const element = source?.querySelector(selector);
		const host = ref.current;

		if (!element || !host) {
			return undefined;
		}

		host.appendChild(element);
		announceResize();

		return () => {
			holder()?.appendChild(element);
		};
	}, [selector]);

	return <div ref={ref} className={className} />;
};

/**
 * A compatibility-mode widget's body: its `postbox`, with the widget's id and its `inside`.
 *
 * @param {object} props    Props.
 * @param {string} props.id Box id.
 * @returns {object} The host.
 */
const LegacyWidget = ({ id }) => (
	<AdoptedMarkup selector={`#${CSS.escape(id)}`} className="admin-redesign-dashboard-legacy" />
);

export default LegacyWidget;
