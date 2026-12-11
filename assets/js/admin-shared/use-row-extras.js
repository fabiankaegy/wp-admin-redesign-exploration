/**
 * What a classic list adds to the rows on screen that REST does not carry: plugin column cells,
 * plugin row links, and whatever else the screen's PHP class returns. One admin-ajax request per
 * set of rows, because plugins add those filters for the admin (often only when `is_admin()`).
 */

import { useEffect, useState } from '@wordpress/element';

/**
 * Extras for the rows on screen, by id. Rows seen before keep theirs while new ones load.
 *
 * @param {number[]} ids    Row ids on screen.
 * @param {object}   config `{ url, action, nonce }` from the screen's config.
 * @returns {object} Extras by row id.
 */
export default function useRowExtras(ids, config) {
	const [extras, setExtras] = useState({});
	const key = ids.join(',');

	useEffect(() => {
		if (!key || !config?.url) {
			return undefined;
		}

		const controller = new AbortController();
		const body = new FormData();
		body.append('action', config.action);
		body.append('_ajax_nonce', config.nonce);
		key.split(',').forEach((id) => body.append('ids[]', id));

		window
			.fetch(config.url, { method: 'POST', body, credentials: 'same-origin', signal: controller.signal })
			.then((response) => response.json())
			.then((result) => {
				if (result?.success) {
					setExtras((current) => ({ ...current, ...result.data }));
				}
			})
			.catch(() => {});

		return () => controller.abort();
	}, [key, config]);

	return extras;
}
