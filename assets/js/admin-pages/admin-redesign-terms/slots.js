/**
 * SlotFills for extending a term screen's chrome.
 *
 * `HeaderActions` sits in the page header beside "Add new"; `PageExtras` sits below the DataViews
 * region. Namespaced to this screen, so a fill meant for the term header does not also appear on
 * the post list — see `admin-shared/slots.js`.
 *
 * One namespace for every taxonomy rather than one per taxonomy, because one bundle serves them
 * all: a fill can read `CONFIG.taxonomy` to decide whether it belongs on the screen it landed on,
 * which is a decision only the fill can make.
 *
 * ```jsx
 * import { HeaderActionsFill } from '.../admin-pages/admin-redesign-terms/slots';
 *
 * const ImportButton = () => (
 *     <HeaderActionsFill>
 *         <Button variant="secondary" href={ importerUrl }>Import terms</Button>
 *     </HeaderActionsFill>
 * );
 * ```
 */

import createPageSlots from '../../admin-shared/slots';

export const { HeaderActionsFill, HeaderActionsSlot, PageExtrasFill, PageExtrasSlot } =
	createPageSlots('adminRedesign.terms');
