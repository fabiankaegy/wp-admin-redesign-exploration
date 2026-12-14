/**
 * The shell's state, outside React: the menu and the stage are two React roots (the stage is
 * inside core's boot app, the menu is not), and navigation runs outside both.
 */

import { useSyncExternalStore } from '@wordpress/element';

/**
 * @typedef {object} Screen
 * @property {number}        id    One per commit: the stage remounts when it changes.
 * @property {string}        key   The screen's URL without boot's route (`p`).
 * @property {Function|null} Stage The screen's stage component; null while its document is on the way.
 * @property {object|null}   gate  Set when the router has yet to take the screen's own route state: `{ from }`.
 */

let state = {
	/** @type {Screen|null} The screen the stage shows. */
	screen: null,
	/** @type {string|null} The screen a navigation is on its way to. */
	pendingUrl: null,
	/** @type {object|null} The admin menu, as the last document carried it. */
	menu: null,
};

const listeners = new Set();

export const getState = () => state;

/**
 * @param {object} patch Keys to replace.
 */
export function setState(patch) {
	state = { ...state, ...patch };
	listeners.forEach((listener) => listener());
}

/**
 * @param {Function} listener Called after every change.
 * @returns {Function} Unsubscribe.
 */
export function subscribe(listener) {
	listeners.add(listener);

	return () => listeners.delete(listener);
}

/**
 * Read one value of the shell's state in a component.
 *
 * @param {Function} selector Picks the value; it has to return the same reference for the same state.
 * @returns {*} The value.
 */
export function useShell(selector) {
	return useSyncExternalStore(subscribe, () => selector(state));
}
