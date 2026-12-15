/**
 * Moving between boot screens without loading a page.
 *
 * A navigation asks the server for the screen's own URL, as a page load would, and takes from the
 * document that comes back only what this one lacks (`document.js`). So the request that renders
 * a screen for a reload, a bookmark or a new tab is the one that renders it for a click, with the
 * same hooks run, the same assets enqueued and the same config printed: there is no second
 * description of a screen for the two to disagree about.
 *
 * What makes it quick is everything a page load would have redone and this does not: the admin
 * menu and toolbar stay, React and core's packages are already running, and the data stores keep
 * what they loaded. The request itself is started when a link is pointed at, so by the click it is
 * usually back.
 */

import apiFetch from '@wordpress/api-fetch';
import { flushSync } from '@wordpress/element';
import { speak } from '@wordpress/a11y';

import { setMenuRenderer } from '../../admin-shared/refresh-chrome';
import {
	adoptLoadedDocument,
	adoptSettingsClock,
	applyConfig,
	commit as commitDocument,
	configOf,
	moduleUrl,
	preloadOf,
	prepare,
	readScreen,
	styleFor,
	unaccounted,
} from './document';
import { mountMenu, parseMenu } from './menu';
import { hideCopy, settle, showCopy } from './overlay';
import { getState, setState } from './store';
import { configure, forgetPageLoads, isPage, isShellUrl, loadAsPage, routeOf, screenKey } from './urls';
import parseAdminHtml from '../../admin-shared/parse-html';

/** Kept out of the bundler's sight: core serves it, through the import map. */
const BOOT = '@wordpress/boot';

/** How long a fetched document may answer a click. Any write through `wp.apiFetch` ends it sooner. */
const FRESH_MS = 30000;

/** How long a document's preloaded REST responses may answer the screen's requests. */
const PRELOAD_MS = 10000;

/** How long a link is pointed at before its screen is asked for. */
const INTENT_MS = 80;

/** How long a navigation runs before the stage says it is busy. */
const BUSY_MS = 150;

const BUSY_CLASS = 'admin-redesign-shell-is-busy';

let started = false;
let mountId = '';
let navigation = 0;
let commits = 0;
let busyTimer;

/** Fetched documents, by URL. */
const pages = new Map();

/** Screen modules that have been evaluated, by URL: one instance per config they were given. */
const instances = new Map();

/** One screen module is evaluated at a time: each reads its config off `window` as it does. */
let evaluating = Promise.resolve();

/** The preloaded REST responses of the screen last arrived at, as an apiFetch middleware. */
let preload = null;
let preloadTimer;

/**
 * What the stage last rendered with: the router's search, and the URL it was read at. A screen
 * keeps its own state in boot's route (`p`), which the router takes a moment to read after the
 * URL changes; see `commitScreen()`.
 */
export const rendered = { search: null, href: window.location.href };

/**
 * Ask for a screen's document, or reuse the one asked for a moment ago.
 *
 * @param {string} href The screen's URL.
 * @returns {Promise<object>} `{ doc, url, screen, isolated }`.
 */
function request(href) {
	const hit = pages.get(href);

	if (hit && Date.now() - hit.at < FRESH_MS) {
		return hit.promise;
	}

	const entry = {
		at: Date.now(),
		promise: fetch(href, { credentials: 'same-origin' }).then(async (response) => {
			if (!response.ok) {
				throw new Error(`The screen could not be loaded (${response.status}).`);
			}

			const doc = parseAdminHtml(await response.text());

			adoptSettingsClock(doc);

			return {
				doc,
				// A classic URL (`edit.php`) redirects to its screen.
				url: response.redirected ? response.url : href,
				screen: readScreen(doc),
				// A screen that asks for an isolated document (the Media Library, for uploads) cannot
				// be shown in one that is not, and the other way round.
				isolated: response.headers.has('Document-Isolation-Policy'),
			};
		}),
	};

	entry.promise.catch(() => pages.get(href) === entry && pages.delete(href));
	pages.set(href, entry);

	return entry.promise;
}

/**
 * Start loading a screen that is likely to be asked for next.
 *
 * @param {string} target The screen's URL.
 */
export function prefetch(target) {
	const href = withoutHash(target);

	if (!isShellUrl(href)) {
		return;
	}

	request(href)
		.then((page) => {
			const url = page.screen && moduleUrl(page.doc, page.screen.routes?.[0]?.content_module);

			if (url && !document.querySelector(`link[rel="modulepreload"][href="${CSS.escape(url)}"]`)) {
				const link = document.createElement('link');

				link.rel = 'modulepreload';
				link.href = url;
				document.head.appendChild(link);
			}
		})
		.catch(() => {});
}

/**
 * @param {string|URL} target URL.
 * @returns {string} The URL without its fragment.
 */
function withoutHash(target) {
	const url = new URL(target, window.location.href);

	url.hash = '';

	return url.href;
}

/**
 * A screen's stage component, from the module its document names.
 *
 * Every screen module reads its config off `window` once, as it is evaluated, and several screens
 * share a module (one list module serves Posts, Pages and every other post type). So a module is
 * evaluated once per config: the first time under its own URL, which the page preloads, and again
 * under a URL of its own for each other config. The chunks it imports are shared either way.
 *
 * @param {object} page A fetched page, or the loaded one.
 * @returns {Promise<Function>} The stage component.
 */
function loadStage(page) {
	const url = moduleUrl(page.doc, page.screen.routes?.[0]?.content_module);

	if (!url) {
		return Promise.reject(new Error('The screen names no content module.'));
	}

	const loading = evaluating.then(async () => {
		const config = configOf(page.doc);
		const known = instances.get(url) ?? [];
		let instance = known.find((entry) => entry.config === config);

		instances.set(url, known);
		applyConfig(page.doc);

		if (!instance) {
			const source = new URL(url);

			if (known.length) {
				source.searchParams.set('instance', String(known.length));
			}

			instance = { config, module: import(/* @vite-ignore */ source.href) };
			known.push(instance);
			instance.module.catch(() => known.splice(known.indexOf(instance), 1));
		}

		return (await instance.module).stage;
	});

	evaluating = loading.catch(() => {});

	return loading;
}

/**
 * Say the stage is busy, once a navigation has run long enough to notice.
 *
 * @param {boolean} busy Whether a navigation is running.
 */
function setBusy(busy) {
	clearTimeout(busyTimer);

	if (busy) {
		busyTimer = setTimeout(() => document.documentElement.classList.add(BUSY_CLASS), BUSY_MS);
	} else {
		document.documentElement.classList.remove(BUSY_CLASS);
	}
}

/**
 * Go to a screen.
 *
 * @param {string}  target        The screen's URL.
 * @param {object}  [options]     Options.
 * @param {boolean} [options.pop] The browser already went there (back or forward).
 * @returns {Promise<void>} Resolves once the screen is mounted, or the page is on its way out.
 */
export async function navigate(target, { pop = false } = {}) {
	const href = withoutHash(target);
	const mine = ++navigation;
	// Where the router stood before the browser moved, for a navigation that follows it.
	const before = { route: routeOf(rendered.href), search: rendered.search };

	const leave = () => {
		if (pop) {
			window.location.reload();
		} else {
			window.location.assign(href);
		}
	};

	// Core's small-screen menu closes by loading the next page.
	document.getElementById('wpwrap')?.classList.remove('wp-responsive-open');

	// A copy is only the screen with the screen's stylesheets under it.
	if (styleFor(screenKey(href))) {
		showCopy(href, mountId);
	} else {
		hideCopy(false);
	}

	setState({ pendingUrl: href });
	setBusy(true);

	if (pop) {
		// The URL is already the next screen's: the one showing must not act on it.
		flushSync(() => setState({ screen: { id: ++commits, key: screenKey(href), url: href, Stage: null, gate: null } }));
	}

	try {
		const page = await request(href);

		if (mine !== navigation) {
			return;
		}

		if (!page.screen || page.isolated !== Boolean(window.crossOriginIsolated)) {
			leave();
			return;
		}

		const reasons = unaccounted(page.doc);

		if (reasons.length) {
			// The next click on this screen goes straight to the browser.
			loadAsPage(href);
			// eslint-disable-next-line no-console
			console.info(`[admin-redesign] Loading the page: it carries scripts the shell cannot account for (${reasons.join('; ')}).`);
			leave();
			return;
		}

		if (!(await prepare(page.doc))) {
			loadAsPage(href);
			// eslint-disable-next-line no-console
			console.info('[admin-redesign] Loading the page: it carries scripts the shell cannot account for (a script that waits for the page to load).');
			leave();
			return;
		}

		const Stage = await loadStage(page);

		if (mine !== navigation) {
			return;
		}

		commitScreen(page, Stage, pop ? before : null);
	} catch (error) {
		if (mine === navigation) {
			// eslint-disable-next-line no-console
			console.error('[admin-redesign] Navigation failed, loading the page instead.', error);
			leave();
		}
	}
}

/**
 * Let the router take the next URL without a view transition.
 *
 * Core's boot router wraps every location change in `document.startViewTransition()`, a 250ms
 * cross-fade of the whole page during which the page takes no clicks. Inside one screen that is
 * boot's business. Between screens it means the menu ignores the next click for a quarter of a
 * second after every navigation, and cross-fades with a picture of itself while its own submenus
 * are moving. The router offers no way to say "not this time", so the one call it makes for this
 * navigation is answered here: the update runs, and nothing is captured or animated. The stage's
 * content still fades in as it mounts, as it does on a page load.
 */
function skipViewTransition() {
	if ('function' !== typeof document.startViewTransition) {
		return;
	}

	const restore = () => {
		clearTimeout(timer);
		// The own property shadows the method; without it the method is the browser's again.
		delete document.startViewTransition;
	};

	const timer = setTimeout(restore, 1000);

	document.startViewTransition = (options) => {
		restore();

		const update = 'function' === typeof options ? options : options?.update;
		const done = Promise.resolve().then(() => update?.());

		return { finished: done, ready: done, updateCallbackDone: done, skipTransition() {}, types: new Set() };
	};
}

/**
 * Show the screen a navigation prepared: switch the document over, move the URL, swap the stage.
 *
 * The router reads a screen's own state from the URL's `p`, a moment after the URL changes. When
 * that state differs between the two screens, the new stage is held (`gate`) until the router has
 * read it: mounted before, it would start with the last screen's filters and page.
 *
 * @param {object}      page   The fetched page.
 * @param {Function}    Stage  Its stage component.
 * @param {object|null} popped Where the router stood before a back or forward move; null for a link.
 */
function commitScreen(page, Stage, popped) {
	const before = popped ?? { route: routeOf(window.location.href), search: rendered.search };
	const menu = parseMenu(page.doc.getElementById('adminmenu'));

	commitDocument(page.doc, screenKey(page.url), mountId, page.screen.mountId);

	clearTimeout(preloadTimer);
	preload = apiFetch.createPreloadingMiddleware(preloadOf(page.doc));
	preloadTimer = setTimeout(() => {
		preload = null;
	}, PRELOAD_MS);

	if (!popped) {
		skipViewTransition();
		window.history.pushState(null, '', page.url);
	} else if (page.url !== withoutHash(window.location.href)) {
		window.history.replaceState(null, '', page.url);
	}

	// Still the search the last screen rendered with: the router has not caught up.
	const waiting = before.route !== routeOf(page.url) && rendered.search === before.search;

	flushSync(() =>
		setState({
			screen: {
				id: ++commits,
				key: screenKey(page.url),
				url: page.url,
				Stage,
				gate: waiting ? { from: before.search } : null,
			},
			pendingUrl: null,
			menu: menu ?? getState().menu,
		}),
	);

	setBusy(false);
	speak(document.title.split(' ‹ ')[0], 'assertive');
}

/**
 * The stage has mounted a screen (`ShellStage`).
 *
 * @param {object} screen The screen.
 */
export function onShown(screen) {
	// The screen the page was loaded as has the page's own script for this (`boot-snapshot.js`).
	if (screen.Stage && screen.id > 1) {
		settle(screen.url, mountId);
	}
}

/**
 * The link a click or a pointer is on, when it leads to a screen the shell can show.
 *
 * @param {Event} event A pointer, focus or click event.
 * @returns {string|null} The screen's URL.
 */
function shellLink(event) {
	const link = event.target instanceof Element ? event.target.closest('a[href]') : null;

	// A screen that had to be loaded as a page is left by loading one.
	if (isPage(window.location.href)) {
		return null;
	}

	if (!link || link.hasAttribute('download') || (link.target && '_self' !== link.target)) {
		return null;
	}

	// A fragment on this very screen is the screen's own business.
	if (link.hash && screenKey(link.href) === screenKey(window.location.href) && routeOf(link.href) === routeOf(window.location.href)) {
		return null;
	}

	return isShellUrl(link.href) ? link.href : null;
}

/**
 * Answer clicks on links to boot screens, and start on a screen as soon as its link is pointed at.
 */
function listen() {
	// On the way up: a link something else has dealt with (the router's own, core's small-screen menu) is left alone.
	document.addEventListener('click', (event) => {
		if (event.defaultPrevented || 0 !== event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
			return;
		}

		const href = shellLink(event);

		if (href) {
			event.preventDefault();
			navigate(href);
		}
	});

	let intent;

	document.addEventListener('pointerover', (event) => {
		const href = shellLink(event);

		clearTimeout(intent);

		if (href) {
			intent = setTimeout(() => prefetch(href), INTENT_MS);
		}
	});

	['pointerdown', 'focusin'].forEach((type) =>
		document.addEventListener(
			type,
			(event) => {
				const href = shellLink(event);

				if (href) {
					prefetch(href);
				}
			},
			{ passive: true },
		),
	);

	window.addEventListener('popstate', () => {
		// Within one screen, back and forward are the router's.
		if (screenKey(window.location.href) !== getState().screen?.key) {
			skipViewTransition();
			navigate(window.location.href, { pop: true });
		}
	});

	// The preloaded responses of the screen last arrived at, for as long as they are news.
	apiFetch.use((options, next) => (preload ? preload(options, next) : next(options)));

	// A write changes what the server would render: nothing fetched before it answers a click.
	apiFetch.use((options, next) => {
		if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) {
			pages.clear();
		}

		return next(options);
	});

	// A screen that refreshes the chrome after a change (activating a plugin) hands the menu over.
	setMenuRenderer((doc) => {
		const menu = parseMenu(doc.getElementById('adminmenu'));

		pages.clear();
		forgetPageLoads();

		if (menu) {
			flushSync(() => setState({ menu }));
		}
	});
}

/**
 * Boot the shell: the menu, core's boot app with the shell's stage as its one route, and the
 * screen this document was loaded as.
 *
 * @returns {Promise<void>} Resolves once the app is mounted.
 */
export async function start() {
	const screen = readScreen(document);

	if (started || !screen) {
		return;
	}

	started = true;
	mountId = screen.mountId;
	configure(screen.shell);
	adoptLoadedDocument();

	/*
	 * Beside the mount, where the last-frame copy goes too: over the stage, in its containing
	 * block. A custom element, like the copy's host: the generated page hides every other `div`
	 * in the content area.
	 */
	const progress = document.createElement('admin-redesign-shell-progress');

	progress.setAttribute('aria-hidden', 'true');
	document.getElementById(mountId)?.before(progress);

	const boot = import(/* @vite-ignore */ BOOT);

	try {
		const Stage = await loadStage({ doc: document, screen });

		mountMenu();
		setState({
			screen: { id: ++commits, key: screenKey(window.location.href), url: window.location.href, Stage, gate: null },
		});
		listen();

		(await boot).initSinglePage({
			mountId,
			routes: [{ path: '/', content_module: screen.shell.module }],
			initModules: [],
		});
	} catch (error) {
		// eslint-disable-next-line no-console
		console.error('[admin-redesign] The shell could not start; the screen boots on its own.', error);
		hideCopy(false);
		(await boot).initSinglePage({ mountId, routes: screen.routes, initModules: [] });
	}
}
