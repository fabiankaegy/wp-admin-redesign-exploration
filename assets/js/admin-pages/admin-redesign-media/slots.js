/**
 * SlotFills for extending the Media screen's chrome.
 *
 * `HeaderActions` sits in the page header beside "Add media"; `PageExtras` sits below the DataViews
 * region; `DetailsExtras` sits at the end of the details panel, below the form, and receives the
 * selected attachment as `fillProps.item`. That last one is where a plugin puts what it knows about
 * a file that the library does not: where it is used, a replace button, a rights summary.
 *
 * ```jsx
 * import { DetailsExtrasFill } from '.../admin-pages/admin-redesign-media/slots';
 *
 * const Usage = () => (
 *     <DetailsExtrasFill>{ ( { item } ) => <UsedIn attachmentId={ item.id } /> }</DetailsExtrasFill>
 * );
 * ```
 */

import { createSlotFill } from '@wordpress/components';

import createPageSlots from '../../admin-shared/slots';

export const { HeaderActionsFill, HeaderActionsSlot, PageExtrasFill, PageExtrasSlot } =
	createPageSlots('adminRedesign.media');

const details = createSlotFill('adminRedesign.media.DetailsExtras');

export const DetailsExtrasFill = details.Fill;
export const DetailsExtrasSlot = details.Slot;
