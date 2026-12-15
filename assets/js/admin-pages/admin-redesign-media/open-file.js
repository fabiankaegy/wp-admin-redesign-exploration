/**
 * Which file the details panel is showing.
 *
 * Kept outside React's tree, in a store of its own, for one reason: opening a file must not wait
 * for the library to re-render. DataViews re-renders every tile whenever one of its props changes,
 * its selection included, and with a few hundred files loaded that is long enough for a click to
 * feel late. So a click sets this first, and only what subscribes re-renders: the details panel,
 * and the two tiles whose "open" mark changes.
 *
 * The open file is also a ticked one, as DataViews' selection. The screen sets that second, as a
 * transition, and keeps the two in step (see `onChangeSelection` in content.jsx).
 */

import { useSyncExternalStore } from '@wordpress/element';

let openId = null;
const listeners = new Set();

const subscribe = (listener) => {
	listeners.add(listener);

	return () => listeners.delete(listener);
};

/**
 * The open file, for code that is not rendering.
 *
 * @returns {number|null} Attachment ID, or null.
 */
export const getOpenFile = () => openId;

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

/*
 * The files a picker that takes several has picked. DataViews only draws its own selection when
 * there are bulk actions, and a picker has none, so the tiles mark themselves from this instead.
 * One picked file is the open one, which is marked already; this is for a gallery's several.
 */
let picked = new Set();

/**
 * Mark these files as picked, or none.
 *
 * @param {Array<number|string>} ids Attachment IDs.
 */
export function setPickedFiles(ids) {
	picked = new Set(ids.map(Number));
	listeners.forEach((listener) => listener());
}

/**
 * Whether one file is picked, re-rendering only when that changes for it.
 *
 * @param {number} id Attachment ID.
 * @returns {boolean} True for a picked file.
 */
export const useIsPickedFile = (id) => useSyncExternalStore(subscribe, () => picked.has(id));
