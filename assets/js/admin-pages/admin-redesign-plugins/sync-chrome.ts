/**
 * After a plugin is activated or deactivated: bring the admin chrome up to date, and say what changed.
 *
 * `refreshChrome()` does the work; this turns its result into what the person sees — the menu items
 * that arrived, a plugin's first-run screen, the notices a plugin printed (boot pages hide the area
 * notices render in), and a "Reload" when only a reload can finish.
 *
 * Calls coalesce: flipping five switches in a row is one refresh after the last write, not five.
 */

import { __, _n, sprintf } from '@wordpress/i18n';

import { refreshChrome } from '../../admin-shared/refresh-chrome';

type NoticeAction = { label: string; url?: string; onClick?: () => void };
type Notify = (
	message: string,
	options?: { actions?: NoticeAction[]; explicitDismiss?: boolean },
) => void;

let running: Promise<void> | null = null;
let queued = false;

/** Notice text gets long; a snackbar is one or two lines. */
function shorten(text: string): string {
	return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text;
}

async function run(notify: Notify): Promise<void> {
	const result = await refreshChrome();

	if (result.status === 'failed') {
		// Nothing the person can act on: the chrome stays as it was, and the next load fixes it.
		// eslint-disable-next-line no-console -- the one place a failed refresh is visible.
		console.warn('[admin-redesign] chrome refresh failed:', result.reasons);
		return;
	}

	/*
	 * One follow-up snackbar, never several: core shows only the last three, so a burst of them
	 * pushes the "Activated X. Undo" the person just got off the screen. The message says
	 * everything that changed; the one action is the most useful next step — a plugin's setup
	 * screen, then the reload that finishes the change, then the link in the plugin's own notice.
	 */
	const parts: string[] = [];
	let action: NoticeAction | undefined;

	if (result.addedMenuItems.length) {
		parts.push(
			sprintf(
				/* translators: %s: comma-separated admin menu labels. */
				_n(
					'Added %s to the menu.',
					'Added %s to the menu.',
					result.addedMenuItems.length,
					'admin-redesign-exploration',
				),
				result.addedMenuItems.join(', '),
			),
		);
	}

	if (result.redirectTo) {
		parts.push(__('It has a setup screen.', 'admin-redesign-exploration'));
		action = { label: __('Open setup', 'admin-redesign-exploration'), url: result.redirectTo };
	}

	// The first notice only; a plugin that prints several is rarely saying several things.
	const [notice] = result.notices;

	if (notice) {
		parts.push(shorten(notice.text));
	}

	if (result.status === 'reload') {
		parts.push(__('Reload to finish the change.', 'admin-redesign-exploration'));
		action ??= { label: __('Reload', 'admin-redesign-exploration'), onClick: () => window.location.reload() };
	}

	if (notice?.link) {
		action ??= { label: notice.link.label, url: notice.link.url };
	}

	if (!parts.length) {
		return;
	}

	notify(parts.join(' '), {
		actions: action ? [action] : undefined,
		// A message the person has to act on stays until they do.
		explicitDismiss: !!result.redirectTo || result.status === 'reload',
	});
}

/**
 * Refresh the chrome after a status write, once per burst of writes.
 *
 * @param notify Snackbar dispatcher (`notifySuccess` from `useNotices`).
 */
export function syncChrome(notify: Notify): void {
	if (running) {
		queued = true;
		return;
	}

	running = run(notify).finally(() => {
		running = null;

		if (queued) {
			queued = false;
			syncChrome(notify);
		}
	});
}

/**
 * Whether a row is this plugin. Turning it off removes the page the person is on, so that write
 * ends in a navigation to the classic screen instead of a refresh.
 *
 * @param plugin The row's `plugin` id.
 */
export function isThisPlugin(plugin: string): boolean {
	return plugin.startsWith('admin-redesign/');
}
