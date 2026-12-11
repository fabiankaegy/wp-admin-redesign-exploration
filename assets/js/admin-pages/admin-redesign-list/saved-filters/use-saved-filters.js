/**
 * CRUD for per-user saved filter sets.
 *
 * The first page rides along in the config payload, so the shelf has content the moment it
 * opens without a request on mount; every write re-reads from the response rather than
 * guessing, because the server owns the ID, the timestamps, and the sanitized filters.
 */

import { useCallback, useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';

import { CONFIG } from '../config';

/**
 * Saved-set store for the current list.
 *
 * @returns {{sets: Array, isSaving: boolean, createSet: Function, updateSet: Function,
 * deleteSet: Function}} Store.
 */
export default function useSavedFilters() {
	const [sets, setSets] = useState(CONFIG.savedFilters);
	const [isSaving, setIsSaving] = useState(false);

	const itemPath = useCallback(
		(id) => addQueryArgs(`${CONFIG.savedFiltersPath}/${id}`, { postType: CONFIG.postType }),
		[],
	);

	const createSet = useCallback(async ({ name, filters }) => {
		setIsSaving(true);

		try {
			const created = await apiFetch({
				path: CONFIG.savedFiltersPath,
				method: 'POST',
				data: { postType: CONFIG.postType, name, filters },
			});

			setSets((current) => [...current, created]);

			return created;
		} finally {
			setIsSaving(false);
		}
	}, []);

	const updateSet = useCallback(
		async (id, payload) => {
			setIsSaving(true);

			try {
				const updated = await apiFetch({
					path: itemPath(id),
					method: 'PUT',
					data: { postType: CONFIG.postType, ...payload },
				});

				setSets((current) => current.map((set) => (set.id === id ? updated : set)));

				return updated;
			} finally {
				setIsSaving(false);
			}
		},
		[itemPath],
	);

	const deleteSet = useCallback(
		async (id) => {
			setIsSaving(true);

			try {
				await apiFetch({ path: itemPath(id), method: 'DELETE' });

				setSets((current) => current.filter((set) => set.id !== id));
			} finally {
				setIsSaving(false);
			}
		},
		[itemPath],
	);

	return { sets, isSaving, createSet, updateSet, deleteSet };
}
