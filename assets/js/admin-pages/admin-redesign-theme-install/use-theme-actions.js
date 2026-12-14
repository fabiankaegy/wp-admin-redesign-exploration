/**
 * Install and activate, from a card or from the details drawer.
 *
 * Both writes are this plugin's own routes, because core's REST API has neither: installing is
 * `REST\ThemeDirectoryController`, activating is `REST\ThemesController`, the route the Themes
 * screen uses.
 *
 * The server said where each theme stood when the list was read. What happens after that is kept
 * here as a patch per theme, layered over the list's answer, so a card changes the moment its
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
	install: __('The theme could not be installed.', 'admin-redesign-exploration'),
	activate: __('The theme could not be activated.', 'admin-redesign-exploration'),
};

const DONE = {
	/* translators: %s: theme name. */
	install: __('Installed %s.', 'admin-redesign-exploration'),
	/* translators: %s: theme name. */
	activate: __('Activated %s.', 'admin-redesign-exploration'),
};

const REQUESTS = {
	install: async (item) => {
		const { state, canAct, blocked, isBlockTheme, livePreviewUrl, version } = await apiFetch({
			path: `${CONFIG.directoryPath}/${encodeURIComponent(item.slug)}/install`,
			method: 'POST',
		});

		return { state, canAct, blocked, isBlockTheme, livePreviewUrl, version: version || item.version };
	},
	activate: async (item) => {
		await apiFetch({ path: CONFIG.activatePath, method: 'POST', data: { stylesheet: item.slug } });

		return { state: 'active', canAct: false, blocked: '', livePreviewUrl: '' };
	},
};

/** The id of the snackbar that offers to activate a theme just installed. */
const installedNoticeId = (item) => `admin-redesign-theme-installed-${item.slug}`;

/**
 * @param {object}   options            Options.
 * @param {Function} options.onChanged  Called after a theme changed, to re-read the list.
 * @param {Function} options.onActivate Ask before activating: `( item )`.
 * @returns {{resolve: Function, busy: object, act: Function}} `resolve( item )` is the theme as it
 * stands now, `busy[ slug ]` the request in flight for it, `act( item, kind )` starts one.
 */
export default function useThemeActions({ onChanged, onActivate }) {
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

				setPatches((current) => {
					const others = { ...current };

					// One theme is active. Whichever was, in this session, is not any more.
					if (kind === 'activate') {
						Object.keys(others).forEach((slug) => {
							if (others[slug].state === 'active') {
								others[slug] = { ...others[slug], state: 'installed', canAct: true };
							}
						});
					}

					return { ...others, [item.slug]: { ...current[item.slug], ...patch } };
				});

				notifySuccess(
					sprintf(DONE[kind], item.name),
					// An install is half of what the person came for.
					kind === 'install' && next.canAct
						? {
								id: installedNoticeId(item),
								actions: [{ label: __('Activate', 'admin-redesign-exploration'), onClick: () => onActivate(next) }],
							}
						: undefined,
				);

				// The Themes screen reads the same store, and may already be loaded.
				void invalidateResolution('getEntityRecords', ['root', 'theme', {}]);

				// Another theme brings another Appearance menu: the Site Editor, or the Customizer.
				if (kind === 'activate') {
					void invalidateResolution('getCurrentTheme', []);
					syncChrome(notifySuccess);
				}

				onChanged?.();
			} catch (error) {
				notifyError(error?.message || FALLBACK[kind]);
			}

			running.current.delete(item.slug);
			setBusy(({ [item.slug]: done, ...rest }) => rest);
		},
		[notifySuccess, notifyError, invalidateResolution, removeNotice, onChanged, onActivate],
	);

	return { resolve, busy, act };
}
