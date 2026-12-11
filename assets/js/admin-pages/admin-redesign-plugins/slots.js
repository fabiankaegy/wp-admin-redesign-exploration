/**
 * SlotFills for extending the Plugins screen's chrome.
 *
 * `HeaderActions` sits in the page header beside "Add new"; `PageExtras` sits below the DataViews
 * region. Namespaced to this screen, so a fill meant for the plugins header does not also appear on
 * the post list — see `admin-shared/slots.js`.
 *
 * ```jsx
 * import { HeaderActionsFill } from '.../admin-pages/admin-redesign-plugins/slots';
 *
 * const AuditLink = () => (
 *     <HeaderActionsFill>
 *         <Button variant="secondary" href={ auditUrl }>Security audit</Button>
 *     </HeaderActionsFill>
 * );
 * ```
 */

import createPageSlots from '../../admin-shared/slots';

export const { HeaderActionsFill, HeaderActionsSlot, PageExtrasFill, PageExtrasSlot } =
	createPageSlots('adminRedesign.plugins');
