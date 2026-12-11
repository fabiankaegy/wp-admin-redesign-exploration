/**
 * Save a list row through core-data.
 *
 * Every write the list makes goes through here: quick edit and the inline title and meta edits.
 * Through core-data, so the saved record replaces the row in place. The request asks for the
 * row's extras (`admin_redesign_row`) and the embedded author and featured image, so the cells
 * those feed keep rendering after the save rather than going blank until the next read.
 */

import apiFetch from '@wordpress/api-fetch';
import { useCallback } from '@wordpress/element';
import { useDispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { addQueryArgs } from '@wordpress/url';

import { CONFIG } from './config';

const fetchRow = (options) =>
	apiFetch({
		...options,
		path: addQueryArgs(options.path, {
			admin_redesign_row: 1,
			_embed: 'author,wp:featuredmedia',
		}),
	});

/**
 * A function that saves `{ id, ...changes }` and resolves to the saved record.
 *
 * @returns {(record: object) => Promise<object>} Save.
 */
export default function useSaveRow() {
	const { saveEntityRecord } = useDispatch(coreStore);

	return useCallback(
		(record) =>
			saveEntityRecord('postType', CONFIG.postType, record, {
				throwOnError: true,
				__unstableFetch: fetchRow,
			}),
		[saveEntityRecord],
	);
}
