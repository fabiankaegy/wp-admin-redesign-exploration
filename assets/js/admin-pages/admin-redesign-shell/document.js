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

import { adoptDocument, insertAndWait, liveCopy, morph, syncLooseMarkup } from '../../admin-shared/refresh-chrome';
import { screenKey } from './urls';

const SCREEN_ID = 'admin-redesign-shell-screen';
const STYLES = 'link[rel="stylesheet"][id], style[id]';

/**
 * Body classes the browser owns once the page has loaded: scripts add them, or the person sets
 * them (folding the menu), and a document fetched a moment ago can be behind on them.
 */
const OWN_BODY_CLASSES = ['js', 'no-js', 'customize-support', 'no-customize-support', 'sticky-menu', 'folded', 'auto-fold'];

/** Core's inline script that sets `pagenow` and its neighbours: one `Object.assign` since 7.2, a `var` statement before. */
const SCREEN_GLOBALS = /^\s*Object\.assign\(\s*window,\s*(\{.*"pagenow".*\})\s*\);?\s*$/s;
const SCREEN_GLOBALS_LEGACY = /pagenow = '([^']*)',\s*typenow = '([^']*)',\s*adminpage = '([^']*)'/;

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
	rememberShapes(document);
	// As the server printed them (`Shell::print_body_classes()`): scripts have added their own since.
	serverBodyClasses = new Set((window.adminRedesignShellBody ?? document.body.className).split(/\s+/).filter(Boolean));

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

/** Inline scripts whose text differs from screen to screen, and which the shell applies itself. */
const OWN_INLINE = /^(utils-js-extra|wp-api-fetch-js-after|admin-redesign-.*)$/;

/** Inline scripts without an id that the shell applies itself, or that only matter to a page load. */
const OWN_ANONYMOUS = [SCREEN_GLOBALS, SCREEN_GLOBALS_LEGACY, /^\s*document\.querySelectorAll\("\.hide-if-js \.notice"\)/, /^\s*window\.adminRedesign[A-Za-z]+\s*=/];

/** What `wp_localize_script()` prints: data, and nothing else. */
const LOCALIZED = /-js-extra$/;

/**
 * @param {Element} script A `<script>`.
 * @returns {boolean} Whether it is JavaScript the browser would run, classic or module.
 */
function isCode(script) {
	const type = (script.getAttribute('type') ?? '').trim().toLowerCase();

	return !type || 'module' === type || /^(text|application)\/(x-)?(java|ecma)script$/.test(type);
}

/**
 * A script's code without its data: every string and number replaced. Two scripts with the same
 * shape are the same code run with other values, such as the URL of the page it was printed on.
 *
 * @param {string} text Source.
 * @returns {string} Shape.
 */
function shapeOf(text) {
	return text
		.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""')
		.replace(/\d+/g, '0')
		.replace(/\s+/g, ' ')
		.trim();
}

/** The shapes of the id-less inline scripts this page has run. */
const ranShapes = new Set();

/**
 * @param {Document} doc A document whose scripts have run here.
 */
function rememberShapes(doc) {
	for (const script of doc.querySelectorAll('script:not([src]):not([id])')) {
		if (isCode(script)) {
			ranShapes.add(shapeOf(script.textContent ?? ''));
		}
	}
}

/**
 * The script modules a document loads that this page has not: by file, not the shell's own.
 *
 * @param {Document} doc A document.
 * @returns {HTMLScriptElement[]} Module scripts.
 */
function newModules(doc) {
	return Array.from(doc.querySelectorAll('script[type="module"][src]')).filter(
		(script) => !script.id.startsWith('admin-redesign-') && !(script.id && document.getElementById(script.id)),
	);
}

/**
 * The specifiers a document's import map maps, without the shell's own screens.
 *
 * @param {Document} doc A document.
 * @returns {string[]} Specifiers.
 */
function importKeys(doc) {
	try {
		const map = JSON.parse(doc.querySelector('script[type="importmap"]')?.textContent ?? '{}');

		return Object.keys(map.imports ?? {}).filter((key) => !key.startsWith('admin-redesign/'));
	} catch {
		return [];
	}
}

/**
 * Whether this page's import map resolves everything a document's modules could import. An
 * import map cannot grow once the page has one.
 *
 * @param {Document} doc A document.
 * @returns {boolean} True when its modules can run here.
 */
function canResolveModules(doc) {
	const live = new Set(importKeys(document));

	return importKeys(doc).every((key) => live.has(key));
}

/**
 * What a fetched document carries that this page cannot be brought up to date with.
 *
 * `prepare()` adds the scripts a document has and this page lacks, which covers a script the
 * server prints under an id. It does not cover:
 *
 * - an inline script with no id that this page has never run in any version (`shapeOf()`):
 *   there is no telling what it sets up, or whether it can be run late;
 * - a plugin's script module, when the document's import map names something this page's does
 *   not: the map cannot grow after load, so the module's imports may not resolve. Core's own
 *   modules in that position are left out instead (the block editor's, behind a preview).
 *
 * Either means the screen is loaded as a page: correct, and only slower.
 *
 * What is deliberately let through is an inline script the page HAS run, printed again with
 * other values. Plugins that load on every admin screen print those everywhere, with the page's
 * URL or the time in them (WooCommerce's settings and tracking, for two), and calling that
 * unaccountable would load a page on every click on most sites. `prepare()` refreshes the ones
 * that are pure data (`wp_localize_script`); the rest keep the values of the screen the page was
 * loaded on.
 *
 * @param {Document} doc The fetched document.
 * @returns {string[]} What the page cannot account for; empty when it can show the screen.
 */
export function unaccounted(doc) {
	const reasons = [];

	for (const script of doc.querySelectorAll('script')) {
		if (!isCode(script) || script.closest('admin-redesign-snapshot')) {
			continue;
		}

		const text = (script.textContent ?? '').trim();

		const isInline = !script.id && !script.hasAttribute('src');

		if (isInline) {
			// Classic or module: core's emoji loader is an inline module on every screen.
			if (text && !OWN_ANONYMOUS.some((own) => own.test(text)) && !ranShapes.has(shapeOf(text))) {
				reasons.push(`inline script without an id: ${text.replace(/\s+/g, ' ').slice(0, 60)}`);
			}
		}
	}

	// A plugin's module that could not import what it needs would fail without a word.
	if (!canResolveModules(doc)) {
		newModules(doc)
			.filter((script) => !new URL(script.src, window.location.href).pathname.includes('/wp-includes/'))
			.forEach((script) => reasons.push(`script module: ${script.id || script.getAttribute('src')}`));
	}

	return reasons;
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

/** Scripts from core and from this plugin: known not to need a page of their own. */
const KNOWN_SOURCE = /\/(wp-includes|wp-admin)\/|\/dist\/(modules|assets)\//;

/**
 * Watch for scripts that wait for the page to load.
 *
 * A script that registers for `DOMContentLoaded` or the window's `load` sets itself up when a
 * page arrives, and on this page both have long fired: added now, it would load and do nothing
 * (Elementor's navigation on its own post type's list, for one). Calling its listener by hand
 * would only move the problem, because what it sets up cannot be taken down when the screen is
 * left. Such a screen is a page.
 *
 * @returns {Function} Stops watching; returns whether a plugin's script registered for either.
 */
function watchForPageScripts() {
	let found = false;

	for (const target of [document, window]) {
		const add = target.addEventListener;

		// An own property over the prototype's method; deleting it brings the method back.
		target.addEventListener = function addEventListener(type, ...rest) {
			const source = document.currentScript?.src ?? '';

			if (('DOMContentLoaded' === type || ('load' === type && window === this)) && document.currentScript && !KNOWN_SOURCE.test(source)) {
				found = true;
			}

			return add.call(this, type, ...rest);
		};
	}

	return () => {
		delete document.addEventListener;
		delete window.addEventListener;

		return found;
	};
}

/**
 * Add what a document has and this one lacks, and wait for it: stylesheets, then classic scripts
 * in the order the server printed them, their inline data first.
 *
 * Nothing is taken away here, so the screen still showing is left as it is.
 *
 * @param {Document} doc The fetched document.
 * @returns {Promise<boolean>} Resolves once every new stylesheet and script has loaded: false when one of the scripts turned out to need a page load (`watchForPageScripts()`).
 */
export async function prepare(doc) {
	const styles = Array.from(doc.querySelectorAll(STYLES)).filter((node) => !document.getElementById(node.id));

	await Promise.all(
		styles.map((node) => {
			knownStyles.add(node.id);

			return insertStyle(liveCopy(node));
		}),
	);

	// Markup printed outside any region goes in before the scripts that look for it.
	syncLooseMarkup(doc);

	const scripts = doc.querySelectorAll('script[id]:not([type]), script[id][type="text/javascript"]');
	const stopWatching = watchForPageScripts();

	for (const node of scripts) {
		const live = document.getElementById(node.id);

		// The other screen's bootstrap would start the shell again.
		if (node.id.endsWith('-prerequisites-js-after')) {
			continue;
		}

		if (live) {
			// Data for a script this page already has, as this screen has it.
			if (LOCALIZED.test(node.id) && !OWN_INLINE.test(node.id) && live.textContent !== node.textContent) {
				live.replaceWith(liveCopy(node));
			}

			continue;
		}

		// eslint-disable-next-line no-await-in-loop -- order matters: a script's dependencies load first.
		await insertAndWait(liveCopy(node), document.body);
	}

	if (stopWatching()) {
		return false;
	}

	// Modules run on their own time, after the classic scripts, as on a page load.
	if (canResolveModules(doc)) {
		newModules(doc).forEach((node) => document.body.appendChild(liveCopy(node)));
	}

	return true;
}

/**
 * The `pagenow`, `typenow` and `adminpage` core prints in every admin page's head.
 *
 * @param {Document} doc A document.
 * @returns {object|null} The globals.
 */
function screenGlobals(doc) {
	for (const script of doc.head.querySelectorAll('script:not([src])')) {
		const text = script.textContent ?? '';
		const assigned = text.match(SCREEN_GLOBALS);

		if (assigned) {
			try {
				return JSON.parse(assigned[1]);
			} catch {
				return null;
			}
		}

		const legacy = text.match(SCREEN_GLOBALS_LEGACY);

		if (legacy) {
			return { pagenow: legacy[1], typenow: legacy[2], adminpage: legacy[3] };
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
