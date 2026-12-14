/**
 * A screen's last frame, shown the moment a navigation to it starts.
 *
 * Every boot screen keeps a copy of what it drew last (`assets/js/boot-snapshot.js`), which a page
 * load paints while the screen boots. A navigation inside the shell has the same gap to fill —
 * the screen's document is on its way, then its rows are — so it paints the same copy over the
 * stage, and files a new one once the screen has drawn itself.
 */

import { getConfig } from './urls';

const HOST_ID = 'admin-redesign-snapshot';
const FADE_MS = 150;
const GIVE_UP_MS = 5000;
const SETTLE_MS = 2500;
const CAPTURE_DELAY_MS = 1000;

/** The copy on screen: its host, and the veil that keeps clicks off the screen under it. */
let shown = null;

/** Bumped by every navigation, so what an older one scheduled can tell it is no longer current. */
let generation = 0;

/**
 * Paint a screen's copy over the stage, if it has one.
 *
 * Until the screen itself is mounted (`settle()`), a veil takes the pointer: what is under the
 * copy is still the screen being left.
 *
 * @param {string} url     The screen's URL.
 * @param {string} mountId Id of the app's mount.
 * @returns {boolean} Whether a copy was painted.
 */
export function showCopy(url, mountId) {
	hideCopy(false);
	generation++;

	const html = window.adminRedesignSnapshot?.read(url);
	const mount = document.getElementById(mountId);

	if (!html || !mount) {
		return false;
	}

	const host = document.createElement('admin-redesign-snapshot');

	host.id = HOST_ID;
	host.className = 'boot-layout-container';
	host.setAttribute('inert', '');
	host.setAttribute('aria-hidden', 'true');
	host.innerHTML = html;

	const veil = document.createElement('admin-redesign-shell-veil');

	mount.before(host, veil);
	shown = { host, veil };

	return true;
}

/**
 * Take the copy off the screen.
 *
 * @param {boolean} fade Fade it out over the screen's own content rather than drop it.
 */
export function hideCopy(fade) {
	if (!shown) {
		return;
	}

	const { host, veil } = shown;

	shown = null;
	veil.remove();

	if (!fade || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		host.remove();
		return;
	}

	host.classList.add('is-leaving');
	setTimeout(() => host.remove(), FADE_MS);
}

/**
 * Resolve once the mounted screen has drawn its content: its rows, cards or form.
 *
 * @param {HTMLElement} mount   The app's mount.
 * @param {number}      timeout How long to wait.
 * @returns {Promise<boolean>} Whether it drew in time.
 */
function whenDrawn(mount, timeout) {
	const { ready } = getConfig();

	return new Promise((resolve) => {
		if (ready && mount.querySelector(ready)) {
			resolve(true);
			return;
		}

		let queued = false;

		const done = (drawn) => {
			observer.disconnect();
			clearTimeout(timer);
			resolve(drawn);
		};

		// Checked once a frame at most, however many nodes the screen adds in it.
		const observer = new MutationObserver(() => {
			if (queued) {
				return;
			}

			queued = true;
			requestAnimationFrame(() => {
				queued = false;

				if (ready && mount.querySelector(ready)) {
					done(true);
				}
			});
		});

		const timer = setTimeout(() => done(false), timeout);

		observer.observe(mount, { childList: true, subtree: true });
	});
}

/**
 * The screen a navigation arrived at is mounted: hand over from its copy once it has drawn, and
 * file a new copy of it for next time.
 *
 * @param {string} url     The screen's URL.
 * @param {string} mountId Id of the app's mount.
 */
export function settle(url, mountId) {
	const mount = document.getElementById(mountId);
	const mine = ++generation;

	// The screen is under the copy now: a click is meant for it.
	shown?.veil.remove();

	if (!mount) {
		hideCopy(false);
		return;
	}

	let interacted = false;

	const onInteraction = () => {
		interacted = true;

		if (mine === generation) {
			hideCopy(false);
		}
	};

	['pointerdown', 'keydown', 'wheel'].forEach((type) =>
		window.addEventListener(type, onInteraction, { capture: true, once: true, passive: true }),
	);

	whenDrawn(mount, shown ? GIVE_UP_MS : SETTLE_MS).then((drawn) => {
		if (mine !== generation) {
			return;
		}

		// The next frame paints the screen with its content under the copy; then hand over.
		requestAnimationFrame(() => mine === generation && hideCopy(drawn));

		setTimeout(() => {
			(window.requestIdleCallback || setTimeout)(() => {
				// A copy is the screen as a fresh visit draws it, not as someone left it.
				if (mine === generation && !interacted && !document.hidden) {
					window.adminRedesignSnapshot?.capture(url);
				}
			});
		}, CAPTURE_DELAY_MS);
	});
}
