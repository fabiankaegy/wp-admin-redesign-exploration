/**
 * Inline single-field writes.
 *
 * One POST per edit, against the plugin's field endpoint. The response carries the reshaped
 * row, so the caller settles the cell on the server's value rather than on what was typed —
 * a sanitized title comes back sanitized, and the cell shows what was actually stored.
 *
 * A rejected write is reported and re-thrown: the caller has to know, because the optimistic
 * value on screen is now a lie that has to be rolled back.
 */

import { useCallback, useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { __ } from '@wordpress/i18n';

import { CONFIG } from './config';
import useNotices from '../../admin-shared/use-notices';

/**
 * Field writer.
 *
 * @param {object}   [options]             Options.
 * @param {Function} [options.onSuccess]   Called with the reshaped row after a write lands.
 * @returns {{updateField: Function, isSaving: boolean}} Writer and its in-flight flag.
 */
export default function useUpdateField({ onSuccess } = {}) {
	const [isSaving, setIsSaving] = useState(false);
	const { notifySuccess, notifyError } = useNotices();

	const updateField = useCallback(
		async (postId, field, value) => {
			setIsSaving(true);

			try {
				const result = await apiFetch({
					path: CONFIG.fieldPath,
					method: 'POST',
					data: { postId, field, value },
				});

				if (result?.row) {
					onSuccess?.(result.row);
				}

				notifySuccess(__('Saved.', 'admin-redesign-exploration'));

				return result;
			} catch (failure) {
				notifyError(failure?.message || __('That change could not be saved.', 'admin-redesign-exploration'));

				throw failure;
			} finally {
				setIsSaving(false);
			}
		},
		[onSuccess, notifySuccess, notifyError],
	);

	return { updateField, isSaving };
}
