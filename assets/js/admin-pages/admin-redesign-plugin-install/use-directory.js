/**
 * Reads from the plugin directory, through `REST\PluginDirectoryController`.
 *
 * Answers are kept, so going back to a list or a page already seen is instant. `forget()` drops
 * them when the screen opens, and `refresh()` after an install or an activation: what the other
 * cards say about the plugins they require is out of date by then.
 */

import { useCallback, useEffect, useState } from '@wordpress/element';
import { addQueryArgs } from '@wordpress/url';
import apiFetch from '@wordpress/api-fetch';

import { CONFIG } from './config';

const cache = new Map();

/** Drop every kept answer. */
export const forget = () => cache.clear();

/**
 * The request for a list.
 *
 * @param {object} query `{ tab, search, type, page, user? }`.
 * @returns {string} REST path.
 */
export const listPath = ({ tab, search, type, page, user }) =>
	addQueryArgs(CONFIG.directoryPath, {
		tab,
		page,
		search: tab === 'search' ? search : undefined,
		type: tab === 'search' ? type : undefined,
		user: tab === 'favorites' ? user : undefined,
	});

/**
 * The request for one plugin's details.
 *
 * @param {string} slug Directory slug.
 * @returns {string} REST path.
 */
export const detailsPath = (slug) => `${CONFIG.directoryPath}/${encodeURIComponent(slug)}`;

/**
 * A directory answer, by path.
 *
 * @param {string|null} path REST path, or null to ask nothing.
 * @returns {{data: object|undefined, error: string, isLoading: boolean, reload: Function, refresh: Function}} The answer.
 */
export default function useDirectory(path) {
	const [state, setState] = useState(() => ({ path, data: cache.get(path) }));
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		if (!path) {
			return undefined;
		}

		if (cache.has(path)) {
			setState({ path, data: cache.get(path) });
			return undefined;
		}

		let isCurrent = true;

		apiFetch({ path })
			.then((data) => {
				cache.set(path, data);

				if (isCurrent) {
					setState({ path, data });
				}
			})
			.catch((error) => {
				if (isCurrent) {
					setState({ path, error: error?.message || 'error' });
				}
			});

		return () => {
			isCurrent = false;
		};
	}, [path, attempt]);

	const reload = useCallback(() => {
		cache.delete(path);
		setAttempt((count) => count + 1);
	}, [path]);

	/*
	 * Ask again without clearing the screen: what is showing stays until the new answer is in.
	 * Every other kept answer goes at once, so nothing stale is shown on the way to it.
	 */
	const refresh = useCallback(() => {
		const showing = cache.get(path);

		cache.clear();

		if (!path || !showing) {
			return;
		}

		cache.set(path, showing);

		apiFetch({ path })
			.then((data) => {
				cache.set(path, data);
				setState((current) => (current.path === path ? { path, data } : current));
			})
			// The list on screen is still right about everything but the plugin just changed.
			.catch(() => {});
	}, [path]);

	// What is in state answers another path until the effect above has run.
	const isFresh = state.path === path;
	const data = isFresh ? state.data : cache.get(path);
	const error = isFresh ? (state.error ?? '') : '';

	return {
		data,
		error,
		// Not "is it kept": `refresh()` drops what is kept while the answer is still on screen.
		isLoading: !!path && !data && !error,
		reload,
		refresh,
	};
}
