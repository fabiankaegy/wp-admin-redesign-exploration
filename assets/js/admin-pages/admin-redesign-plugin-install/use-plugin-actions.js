/**
 * Install, activate and update, from a card or from the details drawer.
 *
 * Where each write goes:
 *
 * - **Install** is core's `POST /wp/v2/plugins` with the directory slug. Core downloads the
 *   package, checks it and unpacks it; the response names the plugin file, which activating needs.
 * - **Activate** is core's `status` write on `/wp/v2/plugins/<plugin>`.
 * - **Update** is this plugin's own route, because core's REST API has none (see
 *   `REST\PluginsController`).
 *
 * The server said where each plugin stood when the list was read. What happens after that is kept
 * here as a patch per plugin, layered over the list's answer, so a card changes the moment its
 * request returns and stays right on every list it appears in.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useCallback, useRef, useState } from '@wordpress/element';
import { useDispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { store as noticesStore } from '@wordpress/notices';
import apiFetch from '@wordpress/api-fetch';

import useNotices from '../../admin-shared/use-notices';
import { syncChrome } from '../admin-redesign-plugins/sync-chrome';
import { CONFIG } from './config';

/** What to say when a request fails without saying why. */
const FALLBACK = {
	install: __('The plugin could not be installed.', 'admin-redesign-exploration'),
	activate: __('The plugin could not be activated.', 'admin-redesign-exploration'),
	update: __('The plugin could not be updated.', 'admin-redesign-exploration'),
};

/**
 * What a plugin can do next once it is installed but not active.
 *
 * @param {object} item The plugin.
 * @returns {object} The fields of the patch that say so.
 */
const whenInstalled = (item) => {
	const inactive = (item.requires ?? []).filter((dependency) => !dependency.isActive).map((dependency) => dependency.name);

	return {
		state: 'installed',
		isActive: false,
		canAct: inactive.length === 0,
		blocked: inactive.length
			? sprintf(
					/* translators: %s: comma-separated plugin names. */
					__('Activate %s first.', 'admin-redesign-exploration'),
					inactive.join(', '),
				)
			: '',
	};
};

const REQUESTS = {
	install: async (item) => {
		const result = await apiFetch({ path: '/wp/v2/plugins', method: 'POST', data: { slug: item.slug, status: 'inactive' } });

		return { ...whenInstalled(item), plugin: result.plugin, version: result.version || item.version };
	},
	activate: async (item) => {
		await apiFetch({ path: `/wp/v2/plugins/${item.plugin}`, method: 'POST', data: { status: 'active' } });

		return { state: 'active', isActive: true, canAct: false, blocked: '' };
	},
	update: async (item) => {
		const result = await apiFetch({ path: CONFIG.updatePath, method: 'POST', data: { plugin: item.plugin } });
		const next = item.isActive ? { state: 'active', canAct: false, blocked: '' } : whenInstalled(item);

		return { ...next, isActive: item.isActive, newVersion: '', version: result?.version || item.newVersion || item.version };
	},
};

/** The id of the snackbar that offers to activate a plugin just installed. */
const installedNoticeId = (item) => `admin-redesign-plugin-installed-${item.slug}`;

const DONE = {
	/* translators: %s: plugin name. */
	install: __('Installed %s.', 'admin-redesign-exploration'),
	/* translators: %s: plugin name. */
	activate: __('Activated %s.', 'admin-redesign-exploration'),
	/* translators: 1: plugin name, 2: version number. */
	update: __('Updated %1$s to version %2$s.', 'admin-redesign-exploration'),
};

/**
 * @param {object}   options           Options.
 * @param {Function} options.onChanged Called after a plugin changed, to re-read the list.
 * @returns {{resolve: Function, busy: object, act: Function}} `resolve( item )` is the plugin as
 * it stands now, `busy[ slug ]` the request in flight for it, `act( item, kind )` starts one.
 */
export default function usePluginActions({ onChanged }) {
	const [patches, setPatches] = useState({});
	const [busy, setBusy] = useState({});
	const running = useRef(new Set());
	const { notifySuccess, notifyError } = useNotices();
	const { invalidateResolution } = useDispatch(coreStore);
	const { removeNotice } = useDispatch(noticesStore);

	const resolve = useCallback((item) => (item && patches[item.slug] ? { ...item, ...patches[item.slug] } : item), [patches]);

	const act = useCallback(
		async (item, kind) => {
			// A second click while the first request is out is the same request.
			if (!REQUESTS[kind] || running.current.has(item.slug)) {
				return;
			}

			running.current.add(item.slug);
			// "Installed X. Activate" has been answered, from its own button or the card's.
			void removeNotice(installedNoticeId(item));
			setBusy((current) => ({ ...current, [item.slug]: kind }));

			try {
				const patch = await REQUESTS[kind](item);
				const next = { ...item, ...patch };

				setPatches((current) => ({ ...current, [item.slug]: { ...current[item.slug], ...patch } }));

				notifySuccess(
					sprintf(DONE[kind], item.name, next.version),
					// An install is half of what the person came for.
					kind === 'install' && next.canAct
						? {
								id: installedNoticeId(item),
								actions: [{ label: __('Activate', 'admin-redesign-exploration'), onClick: () => act(next, 'activate') }],
							}
						: undefined,
				);

				// The Installed Plugins screen reads the same store, and may already be loaded.
				void invalidateResolution('getEntityRecords', ['root', 'plugin', {}]);

				// A plugin that is now running may have added to the menu and the toolbar, and an
				// update takes one off the counts both of them show.
				if (next.isActive || kind === 'update') {
					syncChrome(notifySuccess);
				}

				onChanged?.();
			} catch (error) {
				notifyError(error?.message || FALLBACK[kind]);
			}

			running.current.delete(item.slug);
			setBusy(({ [item.slug]: done, ...rest }) => rest);
		},
		[notifySuccess, notifyError, invalidateResolution, removeNotice, onChanged],
	);

	return { resolve, busy, act };
}
