/**
 * Make this document the one another screen's request returned, without loading it.
 *
 * A boot screen's document says everything the screen needs: its stylesheets and scripts, its
 * config, the REST responses it preloads, the toolbar and the admin menu as they are on that
 * screen. A navigation fetches that document and applies the difference in two steps:
 *
 * - `prepare()` adds what cannot hurt the screen still showing — new stylesheets and scripts —
 *   and can take a moment;
 * - `commit()` switches everything that belongs to one screen at a time, in one go.
 */

import { adoptDocument, insertAndWait, liveCopy, morph } from '../../admin-shared/refresh-chrome';
import { screenKey } from './urls';

const SCREEN_ID = 'admin-redesign-shell-screen';
const STYLES = 'link[rel="stylesheet"][id], style[id]';

/**
 * Body classes the browser owns once the page has loaded: scripts add them, or the person sets
 * them (folding the menu), and a document fetched a moment ago can be behind on them.
 */
const OWN_BODY_CLASSES = ['js', 'no-js', 'customize-support', 'no-customize-support', 'sticky-menu', 'folded', 'auto-fold'];

/**
 * Stylesheets the server printed for one screen or another, by id. A screen's own are switched
 * off when another screen shows, and back on when it returns: removed, they would have to load
 * again.
 */
const knownStyles = new Set();

/** The stylesheets each screen's document carried, by screen. */
const screenStyles = new Map();

/** The body classes of the last server render applied. */
let serverBodyClasses = new Set();

/** Where the next server stylesheet goes: after the server's, before what scripts inject. */
let styleAnchor = null;

/**
 * Take stock of the document the page was loaded as.
 */
export function adoptLoadedDocument() {
	document.querySelectorAll(STYLES).forEach((node) => knownStyles.add(node.id));
	screenStyles.set(screenKey(window.location.href), new Set(knownStyles));
	serverBodyClasses = new Set(document.body.classList);

	styleAnchor = document.createComment(' admin-redesign-shell: screen stylesheets above ');
	document.head.appendChild(styleAnchor);
}

/**
 * Switch a screen's stylesheets on beside the current screen's, for its last frame to be painted
 * before its document is back.
 *
 * @param {string} key The screen (`screenKey()`).
 * @returns {boolean} False when this page has never shown the screen, so does not have its stylesheets.
 */
export function styleFor(key) {
	const styles = screenStyles.get(key);

	styles?.forEach((id) => {
		const node = document.getElementById(id);

		if (node) {
			node.disabled = false;
		}
	});

	return !!styles;
}

/**
 * Which screen a document is, as `Shell::print_screen()` printed it.
 *
 * @param {Document} doc A document.
 * @returns {object|null} The screen, or null when the document is not a boot screen's.
 */
export function readScreen(doc) {
	try {
		return JSON.parse(doc.getElementById(SCREEN_ID)?.textContent ?? 'null');
	} catch {
		return null;
	}
}

/**
 * Where a document's import map points a module.
 *
 * @param {Document} doc A document.
 * @param {string}   id  Script Module id.
 * @returns {string|undefined} The module's URL.
 */
export function moduleUrl(doc, id) {
	try {
		return JSON.parse(doc.querySelector('script[type="importmap"]')?.textContent ?? '{}').imports?.[id];
	} catch {
		return undefined;
	}
}

/**
 * The inline scripts that hand a screen its config: `window.adminRedesign… = {…};`.
 *
 * @param {Document} doc A document.
 * @returns {string[]} Their source.
 */
function configScripts(doc) {
	return Array.from(doc.querySelectorAll('script:not([src])'), (script) => script.textContent ?? '').filter((text) =>
		/^\s*window\.adminRedesign[A-Za-z]+\s*=/.test(text),
	);
}

/**
 * The config a document hands its screen, as text: two documents with the same text are the same
 * screen in the same state.
 *
 * @param {Document} doc A document.
 * @returns {string} Source of the config scripts.
 */
export function configOf(doc) {
	return configScripts(doc).join('\n');
}

/**
 * Set the globals a document's screen reads its config from.
 *
 * @param {Document} doc A document.
 */
export function applyConfig(doc) {
	configScripts(doc).forEach((text) => {
		// The server's own inline scripts, from a same-origin admin page.
		// eslint-disable-next-line no-new-func
		new Function(text)();
	});
}

/**
 * The REST responses a document preloads, as its inline scripts hand them to `wp.apiFetch`.
 *
 * @param {Document} doc A document.
 * @returns {object} Preload data, in `createPreloadingMiddleware()`'s shape.
 */
export function preloadOf(doc) {
	const text = doc.getElementById('wp-api-fetch-js-after')?.textContent ?? '';
	const data = {};

	// `wp_add_inline_script()` entries are joined by newlines; JSON has none of its own.
	for (const line of text.split('\n')) {
		const match = line.match(/^\s*wp\.apiFetch\.use\(\s*wp\.apiFetch\.createPreloadingMiddleware\(\s*(.*?)\s*\)\s*\);?\s*$/);

		if (!match) {
			continue;
		}

		try {
			const { OPTIONS, ...paths } = JSON.parse(match[1]);

			Object.assign(data, paths);

			if (OPTIONS) {
				data.OPTIONS = { ...data.OPTIONS, ...OPTIONS };
			}
		} catch {
			// Not preload data after all.
		}
	}

	return data;
}

/**
 * Keep core's user-settings clock up to date.
 *
 * Folding the menu is stored in a cookie stamped with the time the page was loaded
 * (`userSettings.time`), and the server takes the cookie over its own copy only when that stamp is
 * newer than its last save. Every admin request can save, including the ones the shell makes, so
 * in a page that never reloads the stamp falls behind after the first and every later change is
 * thrown away. A page load gets a new stamp from each document; so does this.
 *
 * @param {Document} doc A fetched document.
 */
export function adoptSettingsClock(doc) {
	const time = (doc.getElementById('utils-js-extra')?.textContent ?? '').match(/"time":"(\d+)"/)?.[1];

	if (time && window.userSettings) {
		window.userSettings.time = time;
	}
}

/**
 * Insert a stylesheet among the server's, not after the CSS that scripts have injected since, and
 * wait for it when it loads a file. A failure resolves too.
 *
 * @param {HTMLElement} element A live `<link>` or `<style>`.
 * @returns {Promise<void>} Resolves once it applies.
 */
function insertStyle(element) {
	return new Promise((resolve) => {
		if ('LINK' === element.tagName) {
			element.addEventListener('load', () => resolve(), { once: true });
			element.addEventListener('error', () => resolve(), { once: true });
		}

		document.head.insertBefore(element, styleAnchor?.parentNode === document.head ? styleAnchor : null);

		if ('LINK' !== element.tagName) {
			resolve();
		}
	});
}

/**
 * Add what a document has and this one lacks, and wait for it: stylesheets, then classic scripts
 * in the order the server printed them, their inline data first.
 *
 * Nothing is taken away here, so the screen still showing is left as it is.
 *
 * @param {Document} doc The fetched document.
 * @returns {Promise<void>} Resolves once every new stylesheet and script has loaded.
 */
export async function prepare(doc) {
	const styles = Array.from(doc.querySelectorAll(STYLES)).filter((node) => !document.getElementById(node.id));

	await Promise.all(
		styles.map((node) => {
			knownStyles.add(node.id);

			return insertStyle(liveCopy(node));
		}),
	);

	const scripts = doc.querySelectorAll('script[id]:not([type]), script[id][type="text/javascript"]');

	for (const node of scripts) {
		// The other screen's bootstrap would start the shell again.
		if (document.getElementById(node.id) || node.id.endsWith('-prerequisites-js-after')) {
			continue;
		}

		// eslint-disable-next-line no-await-in-loop -- order matters: a script's dependencies load first.
		await insertAndWait(liveCopy(node), document.body);
	}
}

/**
 * The `pagenow`, `typenow` and `adminpage` core prints in every admin page's head.
 *
 * @param {Document} doc A document.
 * @returns {object|null} The three globals.
 */
function screenGlobals(doc) {
	for (const script of doc.head.querySelectorAll('script:not([src])')) {
		const match = (script.textContent ?? '').match(/pagenow = '([^']*)',\s*typenow = '([^']*)',\s*adminpage = '([^']*)'/);

		if (match) {
			return { pagenow: match[1], typenow: match[2], adminpage: match[3] };
		}
	}

	return null;
}

/**
 * Whether an element in the content area belongs to the screen's app, not to its server markup.
 *
 * @param {Element} node  A child of `#wpbody-content`.
 * @param {string}  mount Id of the app's mount in that document.
 * @returns {boolean} True for the mount, the snapshot and the shell's own elements, and anything that is code.
 */
function isAppNode(node, mount) {
	return node.id === mount || node.tagName.startsWith('ADMIN-REDESIGN-') || ['STYLE', 'SCRIPT', 'LINK'].includes(node.tagName);
}

/**
 * Replace the server markup around the app with another document's: admin notices, and whatever
 * a screen prints for its app to adopt (a classic form plugins add fields to, say).
 *
 * The mount stays where it is. Styles are left out on purpose: each generated page prints a rule
 * that hides every `div` in the content area but its own mount, and another page's would hide
 * this one's.
 *
 * @param {Document} doc        The fetched document.
 * @param {string}   liveMount  Id of this document's mount.
 * @param {string}   freshMount Id of the fetched document's mount.
 */
function swapServerMarkup(doc, liveMount, freshMount) {
	const live = document.getElementById('wpbody-content');
	const fresh = doc.getElementById('wpbody-content');
	const mount = document.getElementById(liveMount);

	if (!live || !fresh || !mount) {
		return;
	}

	Array.from(live.children)
		.filter((node) => !isAppNode(node, liveMount))
		.forEach((node) => node.remove());

	let after = false;

	for (const node of Array.from(fresh.children)) {
		if (node.id === freshMount) {
			after = true;
		} else if (!isAppNode(node, freshMount)) {
			live.insertBefore(document.importNode(node, true), after ? null : mount);
		}
	}
}

/**
 * Switch this document over to the fetched one: everything that belongs to one screen at a time.
 *
 * @param {Document} doc        The fetched document, already prepared.
 * @param {string}   key        The screen the document is (`screenKey()`).
 * @param {string}   liveMount  Id of this document's mount.
 * @param {string}   freshMount Id of the fetched document's mount.
 */
export function commit(doc, key, liveMount, freshMount) {
	const freshStyles = new Set(Array.from(doc.querySelectorAll(STYLES), (node) => node.id));

	screenStyles.set(key, freshStyles);

	knownStyles.forEach((id) => {
		const node = document.getElementById(id);

		if (node) {
			node.disabled = !freshStyles.has(id);
		}
	});

	const freshClasses = new Set(Array.from(doc.body.classList).filter((name) => !OWN_BODY_CLASSES.includes(name)));

	serverBodyClasses.forEach((name) => {
		if (!freshClasses.has(name) && !OWN_BODY_CLASSES.includes(name)) {
			document.body.classList.remove(name);
		}
	});
	freshClasses.forEach((name) => document.body.classList.add(name));
	serverBodyClasses = freshClasses;

	Object.assign(window, screenGlobals(doc));

	swapServerMarkup(doc, liveMount, freshMount);

	const toolbar = document.getElementById('wpadminbar');
	const freshToolbar = doc.getElementById('wpadminbar');

	if (toolbar && freshToolbar) {
		morph(toolbar, freshToolbar);
	}

	document.title = doc.title;
	adoptDocument(doc);
}
