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
 * @returns {{notifySuccess: Function, notifyError: Function}} Notice dispatchers.
 */
export default function useNotices() {
	const { createSuccessNotice, createErrorNotice } = useDispatch(noticesStore);

	const notifySuccess = useCallback(
		(message, options) => createSuccessNotice(message, { type: 'snackbar', ...options }),
		[createSuccessNotice],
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
				isDismissible: true,
				explicitDismiss: true,
			}),
		[createErrorNotice],
	);

	return { notifySuccess, notifyError };
}
