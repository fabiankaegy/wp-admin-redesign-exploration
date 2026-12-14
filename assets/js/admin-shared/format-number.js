/**
 * Locale-aware number formatting for counts shown in the interface.
 *
 * A raw integer reads as "1310" in one place and "1,310" in the DataViews footer beside it. The
 * locale is the admin's own (`<html lang>`, which WordPress sets from the user's locale), so a
 * German admin sees "1.310".
 */

let formatter;

/**
 * Format a count for display.
 *
 * @param {number} value Count.
 * @returns {string} Formatted count.
 */
export function formatNumber(value) {
	if (!formatter) {
		try {
			formatter = new Intl.NumberFormat(document.documentElement.lang || undefined);
		} catch {
			formatter = new Intl.NumberFormat();
		}
	}

	return formatter.format(Number(value) || 0);
}
