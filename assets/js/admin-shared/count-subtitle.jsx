/**
 * The "Showing 20 of 1,310 items" line beside a screen's title.
 *
 * While a query runs it keeps the last count, dimmed and `aria-busy`, rather than swapping to
 * "Loading…": the swap changed the header's width on every search keystroke and made the live
 * region announce two strings per query. "Loading…" shows only before the first count exists.
 */

import { useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

/**
 * @param {object}  props           Component props.
 * @param {boolean} props.isLoading Whether the screen's query is in flight.
 * @param {string}  props.label     The resolved count line.
 * @returns {object} The subtitle.
 */
export default function CountSubtitle({ isLoading, label }) {
	const lastLabel = useRef(null);

	if (!isLoading) {
		lastLabel.current = label;
	}

	const text = isLoading
		? (lastLabel.current ?? __('Loading…', 'admin-redesign-exploration'))
		: label;

	return (
		<span
			className="admin-redesign-boot-header__count"
			aria-live="polite"
			aria-busy={isLoading || undefined}
			data-loading={isLoading || undefined}
		>
			{text}
		</span>
	);
}
