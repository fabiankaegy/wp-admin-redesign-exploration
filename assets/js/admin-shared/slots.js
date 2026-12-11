/**
 * The two extension regions every DataViews screen in this plugin renders.
 *
 * A factory rather than a fixed pair of SlotFills, because the NAME is per screen: a Fill that
 * a plugin renders to add an "Import recipes" button to the post list has no business also
 * appearing in the header of the Plugins screen. Sharing the slot names would make every fill
 * global, and there would be no way to target one screen.
 *
 * Each screen calls this once at module scope and re-exports the four components from its own
 * `slots` module, which is the public path a consumer imports.
 */

import { createSlotFill } from '@wordpress/components';

/**
 * A screen's `HeaderActions` and `PageExtras` SlotFills.
 *
 * - `HeaderActions` sits in the page header beside the screen's own buttons — for an importer,
 *   a link into a report, a dashboard toggle.
 * - `PageExtras` sits below the DataViews region — for a panel, a legend, a summary.
 *
 * @param {string} namespace Unique name for this screen, e.g. `adminRedesign.plugins`.
 * @returns {{HeaderActionsFill: object, HeaderActionsSlot: object, PageExtrasFill: object, PageExtrasSlot: object}} The four components.
 */
export default function createPageSlots(namespace) {
	const header = createSlotFill(`${namespace}.HeaderActions`);
	const extras = createSlotFill(`${namespace}.PageExtras`);

	return {
		HeaderActionsFill: header.Fill,
		HeaderActionsSlot: header.Slot,
		PageExtrasFill: extras.Fill,
		PageExtrasSlot: extras.Slot,
	};
}
