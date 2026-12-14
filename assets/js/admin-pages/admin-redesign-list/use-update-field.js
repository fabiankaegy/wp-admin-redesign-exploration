/**
 * Inline edits from the list's cells: the title, and registered meta.
 *
 * Writes through core's route (see `save-row.js`): the title as `title`, a meta field as `meta`
 * under the key it is exposed by, so core applies the key's own `sanitize_callback` and
 * `auth_callback`.
 */

import { useCallback, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { getMetaEntries } from './config';
import useSaveRow from './save-row';
import useNotices from '../../admin-shared/use-notices';

export default function useUpdateField() {
	const [isSaving, setIsSaving] = useState(false);
	const { notifySuccess, notifyError } = useNotices();
	const saveRow = useSaveRow();

	const updateField = useCallback(
		async (postId, field, value) => {
			const meta = getMetaEntries().find((entry) => entry.fieldId === field);
			const changes = meta ? { meta: { [meta.restKey]: value } } : { [field]: value };

			setIsSaving(true);

			try {
				const saved = await saveRow({ id: postId, ...changes });

				// One stable id, so three quick edits replace one "Saved." rather than stacking three.
				notifySuccess(__('Saved.', 'admin-redesign-exploration'), { id: 'admin-redesign/saved' });

				return saved;
			} catch (failure) {
				notifyError(
					failure?.message ||
						__('That change could not be saved.', 'admin-redesign-exploration'),
				);

				throw failure;
			} finally {
				setIsSaving(false);
			}
		},
		[saveRow, notifySuccess, notifyError],
	);

	return { updateField, isSaving };
}
