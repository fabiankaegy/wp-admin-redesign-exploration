/**
 * Snackbar notices, shared by every boot screen in this plugin.
 *
 * `@wordpress/boot`'s single-page shell already renders the core notices snackbar region,
 * so dispatching into the `core/notices` store is enough: no local notice list, no second
 * snackbar stack, and screen readers get core's own announcement behaviour for free.
 */

import { useCallback } from '@wordpress/element';
import { useDispatch } from '@wordpress/data';
import { store as noticesStore } from '@wordpress/notices';

/**
 * Success and error snackbar dispatchers, both backed by the `core/notices` store.
 *
 * `notifySuccess` takes optional notice options, which is how an action offers a follow-up:
 * `{ actions: [ { label, url } ] }` puts a link in the snackbar, so duplicating an item can hand
 * over an "Edit" without navigating anywhere on its own.
 *
 * `context` sends the notices somewhere other than the page's snackbars, for a modal that draws its
 * own (the media picker): the page's list sits under the modal and would announce them a second
 * time.
 *
 * @param {string} [context] A `core/notices` context. The page's own when left out.
 * @returns {{notifySuccess: Function, notifyError: Function}} Notice dispatchers.
 */
export default function useNotices(context) {
	const { createSuccessNotice, createErrorNotice } = useDispatch(noticesStore);

	const notifySuccess = useCallback(
		(message, options) => createSuccessNotice(message, { type: 'snackbar', context, ...options }),
		[createSuccessNotice, context],
	);

	/*
	 * Errors stay until dismissed. The snackbar's own 6s timer does not pause on hover, focus or a
	 * hidden tab, so a failure that lands while the actor is in another tab would be gone before
	 * they see it — and an unseen failed save is worse than no notice at all.
	 */
	const notifyError = useCallback(
		(message) =>
			createErrorNotice(message, {
				type: 'snackbar',
				context,
				isDismissible: true,
				explicitDismiss: true,
			}),
		[createErrorNotice, context],
	);

	return { notifySuccess, notifyError };
}
