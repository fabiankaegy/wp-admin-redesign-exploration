/**
 * Which file the details panel is showing.
 *
 * Kept outside React's tree, in a store of its own, for one reason: opening a file must not
 * re-render the library. DataViews re-renders every tile whenever one of its props changes, its
 * selection included, and with a few hundred files loaded that is long enough for a click to feel
 * late. So a click on a file is not a DataViews selection at all. It sets this, and only what
 * subscribes re-renders: the details panel, and the two tiles whose "open" mark changes.
 *
 * Ticking a file's checkbox is still DataViews' selection, and is what the bulk actions act on.
 * The two are different questions: "which file am I looking at" and "which files will this do
 * something to".
 */

import { useSyncExternalStore } from '@wordpress/element';

let openId = null;
const listeners = new Set();

const subscribe = (listener) => {
	listeners.add(listener);

	return () => listeners.delete(listener);
};

/**
 * Show a file in the details panel, or nothing.
 *
 * @param {number|null} id Attachment ID, or null.
 */
export function setOpenFile(id) {
	if (id === openId) {
		return;
	}

	openId = id;
	listeners.forEach((listener) => listener());
}

/**
 * The ID of the file the details panel is showing.
 *
 * @returns {number|null} Attachment ID, or null.
 */
export const useOpenFile = () => useSyncExternalStore(subscribe, () => openId);

/**
 * Whether one file is the open one. A component that asks this is re-rendered only when the
 * answer for its own file changes.
 *
 * @param {number} id Attachment ID.
 * @returns {boolean} True for the open file.
 */
export const useIsOpenFile = (id) => useSyncExternalStore(subscribe, () => openId === id);
