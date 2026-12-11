/**
 * SlotFills for extending the Themes screen's chrome.
 *
 * `HeaderActions` sits in the page header beside "Add new"; `PageExtras` sits below the DataViews
 * region. Namespaced to this screen, so a fill meant for the themes header does not also appear on
 * the post list — see `admin-shared/slots.js`.
 *
 * ```jsx
 * import { HeaderActionsFill } from '.../admin-pages/admin-redesign-themes/slots';
 *
 * const StyleGuideLink = () => (
 *     <HeaderActionsFill>
 *         <Button variant="secondary" href={ styleGuideUrl }>Style guide</Button>
 *     </HeaderActionsFill>
 * );
 * ```
 */

import createPageSlots from '../../admin-shared/slots';

export const { HeaderActionsFill, HeaderActionsSlot, PageExtrasFill, PageExtrasSlot } =
	createPageSlots('adminRedesign.themes');
