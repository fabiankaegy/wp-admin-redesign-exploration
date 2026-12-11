/**
 * SlotFills for extending the list screen's chrome.
 *
 * Two regions, both rendered by `content.jsx` inside a `SlotFillProvider`:
 *
 * - `HeaderActions` sits in the page header beside "Add new" — for a bulk importer button,
 *   a link into a report, an editorial dashboard toggle.
 * - `PageExtras` sits below the DataViews region — for a panel, a legend, a summary.
 *
 * A consuming plugin imports the Fill from this module's public path and renders it
 * anywhere; the slot's position is this screen's business, not the filler's.
 *
 * The names are unprefixed (`adminRedesign.HeaderActions`) because this screen shipped
 * first and they are public API. The Plugins and Themes screens have their own, namespaced ones
 * — see `admin-shared/slots.js` for why every screen gets its own pair.
 *
 * ```jsx
 * import { HeaderActionsFill } from '.../admin-pages/list/slots';
 *
 * const MyButton = () => (
 *     <HeaderActionsFill>
 *         <Button variant="secondary" href={ importerUrl }>Import</Button>
 *     </HeaderActionsFill>
 * );
 * ```
 */

import createPageSlots from '../../admin-shared/slots';

export const { HeaderActionsFill, HeaderActionsSlot, PageExtrasFill, PageExtrasSlot } =
	createPageSlots('adminRedesign');
