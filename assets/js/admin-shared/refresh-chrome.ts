/**
 * Bring the server-rendered admin chrome up to date without reloading the page.
 *
 * A boot screen is a single-page app inside wp-admin's classic chrome: the admin bar, the admin menu,
 * the stylesheets and scripts all came from the one server render that loaded the page. When the
 * screen changes something that changes that render — activating a plugin that adds a menu, an
 * admin bar node or a notice — the chrome is stale until a reload. The classic screens get away with
 * this because they reload on every write.
 *
 * This does what the Interactivity API router does for front-end regions: fetch the current URL in
 * the background, then apply only the difference.
 *
 * - **Regions** (`#wpadminbar`, `#adminmenumain`) are morphed node by node, so what did not change
 *   keeps its identity — focus, an open flyout, and the jQuery handlers core bound at load.
 *   The app's own root is never touched: React owns it.
 * - **Loose markup** — what a plugin prints straight into `<body>` or `#wpwrap` rather than into a
 *   region, like Query Monitor's and Debug Bar's panels — is added when new and removed when gone,
 *   matched by id.
 * - **Stylesheets** new to the page are added and awaited before the morph, so new markup never
 *   renders unstyled; ones that left are removed.
 * - **Classic scripts** new to the page run in document order, their `-extra`/`-before`/`-after`
 *   inline data first, the way the server would have printed them.
 * - **Script modules** run when every specifier they could import is already in the page's import
 *   map. An import map cannot be extended reliably after load, so a new specifier means a reload.
 * - **Scripts that left** cannot be unloaded — their handlers and timers keep running — so they mean
 *   a reload too. That is the deactivation case for any plugin with admin JavaScript.
 *
 * Callers get a result to act on rather than a reload done behind their back: the screen decides
 * whether to say "Reload to finish", and where to surface the notices and a redirect.
 */

import parseAdminHtml from './parse-html';

/** A notice the fresh render carried that the page has not shown. */
export interface ChromeNotice {
	text: string;
	link?: { label: string; url: string };
}

export interface ChromeRefreshResult {
	/** `applied`: the page now matches the server. `reload`: only a reload can finish the job. */
	status: 'applied' | 'reload' | 'failed';
	/** Why a reload is needed, for the console and for tests. */
	reasons: string[];
	/** Where the server redirected the fetch — a plugin's first-run screen, typically. */
	redirectTo?: string;
	/** Notices in the fresh render that were not in the last one. */
	notices: ChromeNotice[];
	/** Labels of top-level admin menu items that were added. */
	addedMenuItems: string[];
	/** The fresh document, for a screen that reads its own payload out of it. */
	doc?: Document;
}

/** The event a refresh dispatches on `window` once it has applied, with the fresh document. */
export const CHROME_REFRESHED_EVENT = 'admin-redesign:chrome-refreshed';

const REGIONS = ['#wpadminbar', '#adminmenumain'];

const ASSET_SELECTOR = 'script[id], link[rel="stylesheet"][id], style[id]';

/**
 * The assets the server printed, by id. Recorded once at load (and updated after every refresh)
 * so that a stylesheet React injected at runtime is never mistaken for one the server dropped.
 */
let serverAssetIds = new Set<string>(
	Array.from(document.querySelectorAll(ASSET_SELECTOR), (node) => node.id),
);

/**
 * Where plugins print markup straight into the page instead of into a region, and which of each
 * container's children are the page's own. Query Monitor prints its panel after `</html>` (the
 * parser moves it to the end of `<body>`); Debug Bar prints its panel into `#wpwrap` from
 * `admin_footer`.
 */
const LOOSE_CONTAINERS: Array<{ parent: string; own: string[] }> = [
	{ parent: 'body', own: ['wpwrap'] },
	{ parent: '#wpwrap', own: ['adminmenumain', 'wpcontent', 'wpfooter'] },
];

/** A container's id'd children that are not its own structure. */
function looseIn(root: Document, parent: string, own: string[]): Element[] {
	return Array.from(root.querySelector(parent)?.children ?? []).filter(
		(node) =>
			node.id &&
			!own.includes(node.id) &&
			!['SCRIPT', 'STYLE', 'LINK'].includes(node.tagName),
	);
}

/**
 * The loose elements the server printed, recorded like `serverAssetIds` and for the same reason.
 *
 * Only those are ever removed. Scripts create elements in the same places at runtime (Wordfence's
 * modal box, for one), and by the time this runs they look no different, so where the app shell
 * noted the server's own ids while the page was still parsing (`adminRedesignShellLoose`), that
 * list decides.
 */
const parsedIds = (window as { adminRedesignShellLoose?: string[] }).adminRedesignShellLoose;

let serverLooseIds = new Set<string>(
	LOOSE_CONTAINERS.flatMap(({ parent, own }) =>
		looseIn(document, parent, own)
			.map((node) => node.id)
			.filter((id) => !parsedIds || parsedIds.includes(id)),
	),
);

/**
 * Bring the markup plugins print outside any region up to date with another document: added when
 * new, removed when gone, matched by id.
 */
export function syncLooseMarkup(doc: Document): void {
	const freshLooseIds = new Set<string>();

	LOOSE_CONTAINERS.forEach(({ parent, own }) => {
		const liveParent = document.querySelector(parent);

		looseIn(doc, parent, own).forEach((node) => {
			freshLooseIds.add(node.id);

			if (liveParent && !document.getElementById(node.id)) {
				liveParent.appendChild(document.importNode(node, true));
			}
		});
	});

	serverLooseIds.forEach((id) => {
		if (!freshLooseIds.has(id)) {
			document.getElementById(id)?.remove();
		}
	});

	serverLooseIds = freshLooseIds;
}

/** Notice text already surfaced, so the same notice is not shown on every refresh. */
const seenNotices = new Set<string>();

/**
 * Who draws the admin menu, when it is not the server's markup: the app shell renders it with
 * React, and markup React owns cannot be morphed from outside. Handed the fresh document, it
 * renders the menu that document carries before returning.
 */
let menuRenderer: ((doc: Document) => void) | null = null;

/** Hand the admin menu region to a renderer of its own. */
export function setMenuRenderer(renderer: (doc: Document) => void): void {
	menuRenderer = renderer;
}

/**
 * Take another document as the server render this page now stands for.
 *
 * The app shell moves between screens without loading a page, so "what the server printed" is no
 * longer what was there at load: it is the last screen's document. Without this, the first refresh
 * after a navigation would compare against the screen the page was loaded on.
 */
export function adoptDocument(doc: Document): void {
	serverAssetIds = new Set(Array.from(doc.querySelectorAll(ASSET_SELECTOR), (node) => node.id));
	serverImportKeys = importMapKeys(doc);
	collectNotices(doc).forEach((notice) => seenNotices.add(notice.text));
}

/**
 * Notices in a document's content area, as text plus the first link — boot pages hide that area,
 * so a notice has to be carried into the screen's own notice system to be seen at all.
 */
function collectNotices(doc: Document): ChromeNotice[] {
	return Array.from(doc.querySelectorAll('#wpbody-content .notice'), (node) => {
		const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
		const found = node.querySelector<HTMLAnchorElement>('a[href]');
		// Only a web link is carried over: the snackbar renders it as a plain link.
		const anchor = found && ['http:', 'https:'].includes(found.protocol) ? found : null;

		return {
			text,
			link: anchor
				? {
						label: (anchor.textContent ?? '').trim() || anchor.href,
						url: anchor.href,
					}
				: undefined,
		};
	}).filter((notice) => notice.text);
}

// The page's own notices were rendered at load, and hidden; they are not news on the first refresh.
collectNotices(document).forEach((notice) => seenNotices.add(notice.text));

/** Top-level admin menu labels. */
function menuLabels(root: ParentNode): string[] {
	return Array.from(root.querySelectorAll('#adminmenu > li.menu-top .wp-menu-name'), menuLabel);
}

/** A menu item's label without its count badge ("Yoast SEO", not "Yoast SEO 00 notifications"). */
function menuLabel(node: Element): string {
	const copy = node.cloneNode(true) as Element;

	copy.querySelectorAll(
		'.awaiting-mod, .update-plugins, .menu-counter, .screen-reader-text',
	).forEach((badge) => badge.remove());

	return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Copy `to`'s attributes onto `from`, removing the ones `to` lacks. */
function syncAttributes(from: Element, to: Element): void {
	Array.from(from.attributes).forEach(({ name }) => {
		if (!to.hasAttribute(name)) {
			from.removeAttribute(name);
		}
	});

	Array.from(to.attributes).forEach(({ name, value }) => {
		if (from.getAttribute(name) !== value) {
			from.setAttribute(name, value);
		}
	});
}

/** Whether two nodes are the same node in two renders: same type, tag and id. */
function isSameNode(a: Node, b: Node): boolean {
	if (a.nodeType !== b.nodeType) {
		return false;
	}

	if (a instanceof Element && b instanceof Element) {
		return a.tagName === b.tagName && a.id === b.id;
	}

	return true;
}

/**
 * Morph `from` (live) into `to` (fresh), keeping every live node that has a counterpart.
 *
 * Children are matched in order: an id matches its id anywhere among the remaining children,
 * anything else matches the next child of the same tag. Unmatched fresh nodes are imported,
 * unmatched live ones removed. That is enough for server chrome, where order is stable and
 * the interesting change is an item appearing or disappearing.
 */
export function morph(from: Node, to: Node): void {
	if (from instanceof Element && to instanceof Element) {
		syncAttributes(from, to);
	} else if (from.nodeType === Node.TEXT_NODE || from.nodeType === Node.COMMENT_NODE) {
		if (from.nodeValue !== to.nodeValue) {
			from.nodeValue = to.nodeValue;
		}
		return;
	}

	const live = Array.from(from.childNodes);
	let cursor = 0;

	Array.from(to.childNodes).forEach((fresh) => {
		const freshId = fresh instanceof Element ? fresh.id : '';
		let index = -1;

		if (freshId) {
			index = live.findIndex(
				(node, i) => i >= cursor && node instanceof Element && node.id === freshId,
			);
		} else if (live[cursor] && isSameNode(live[cursor], fresh)) {
			index = cursor;
		}

		if (index === -1) {
			from.insertBefore(document.importNode(fresh, true), live[cursor] ?? null);
			return;
		}

		// Anything skipped over to reach the match is gone from the fresh render.
		live.slice(cursor, index).forEach((node) => node.parentNode?.removeChild(node));
		morph(live[index], fresh);
		cursor = index + 1;
	});

	live.slice(cursor).forEach((node) => node.parentNode?.removeChild(node));
}

/** The specifiers an import map document maps. */
function importMapKeys(doc: Document): Set<string> {
	const text = doc.querySelector('script[type="importmap"]')?.textContent ?? '{}';

	try {
		const map = JSON.parse(text) as { imports?: Record<string, string> };
		return new Set(Object.keys(map.imports ?? {}));
	} catch {
		return new Set();
	}
}

/**
 * The specifiers the server's import map carried. Recorded like `serverAssetIds`: once the shell
 * has moved to another screen, that screen's own modules are in its document's map and not in
 * this page's, and they are not news.
 */
let serverImportKeys = importMapKeys(document);

/** A live copy of a parsed `<script>` or `<link>`, which (unlike the parsed one) will execute. */
export function liveCopy(node: Element): HTMLElement {
	const copy = document.createElement(node.tagName.toLowerCase());

	Array.from(node.attributes).forEach(({ name, value }) => copy.setAttribute(name, value));
	copy.textContent = node.textContent;

	return copy;
}

/** Insert an element and, when it loads something, wait for it. Failures resolve too. */
export function insertAndWait(element: HTMLElement, parent: HTMLElement): Promise<void> {
	const loads = element.hasAttribute('src') || element.tagName === 'LINK';

	return new Promise((resolve) => {
		if (loads) {
			element.addEventListener('load', () => resolve(), { once: true });
			element.addEventListener('error', () => resolve(), { once: true });
		}

		// Scripts inserted by script are async by default; in-order is what the server meant.
		if (element instanceof HTMLScriptElement) {
			element.async = false;
		}

		parent.appendChild(element);

		if (!loads) {
			resolve();
		}
	});
}

/**
 * Fetch the current URL and bring the page's chrome up to date with it.
 *
 * @returns What was done, and what is left for the caller.
 */
export async function refreshChrome(): Promise<ChromeRefreshResult> {
	const empty = { reasons: [], notices: [], addedMenuItems: [] };
	const here = new URL(window.location.href);
	here.hash = '';

	let response: Response;

	try {
		response = await fetch(here, { credentials: 'same-origin' });
	} catch {
		return { ...empty, status: 'failed', reasons: ['network'] };
	}

	// A plugin's first-run redirect fires on the first admin load after activation — this one. The
	// fetch followed it, so the body is the plugin's screen; fetch ours again for the chrome.
	let redirectTo: string | undefined;

	if (response.redirected && new URL(response.url).href !== here.href) {
		redirectTo = response.url;

		try {
			response = await fetch(here, { credentials: 'same-origin' });
		} catch {
			return { ...empty, status: 'failed', reasons: ['network'], redirectTo };
		}
	}

	if (!response.ok) {
		return { ...empty, status: 'failed', reasons: [`http ${response.status}`], redirectTo };
	}

	const doc = parseAdminHtml(await response.text());

	// A login screen, or an error page, is not a newer version of this page.
	if (!REGIONS.every((selector) => doc.querySelector(selector))) {
		return { ...empty, status: 'failed', reasons: ['regions missing'], redirectTo };
	}

	const reasons: string[] = [];
	const freshAssets = Array.from(doc.querySelectorAll(ASSET_SELECTOR));
	const freshIds = new Set(freshAssets.map((node) => node.id));

	// Assets that left. Styles can go; scripts cannot be unloaded.
	serverAssetIds.forEach((id) => {
		if (freshIds.has(id)) {
			return;
		}

		const node = document.getElementById(id);

		if (node?.tagName === 'SCRIPT') {
			reasons.push(`script removed: ${id}`);
		} else {
			node?.remove();
		}
	});

	// Module specifiers the live import map cannot resolve.
	const freshKeys = importMapKeys(doc);
	freshKeys.forEach((key) => {
		if (!serverImportKeys.has(key)) {
			reasons.push(`import map entry added: ${key}`);
		}
	});

	const added = freshAssets.filter((node) => !document.getElementById(node.id));

	// Styles first, all at once, awaited: new markup must not paint unstyled.
	await Promise.all(
		added
			.filter((node) => node.tagName !== 'SCRIPT')
			.map((node) => insertAndWait(liveCopy(node), document.head)),
	);

	const menuBefore = menuLabels(document);

	REGIONS.forEach((selector) => {
		const live = document.querySelector(selector);
		const fresh = doc.querySelector(selector);

		if ('#adminmenumain' === selector && menuRenderer) {
			menuRenderer(doc);
			return;
		}

		if (live && fresh) {
			morph(live, fresh);
		}
	});

	// Loose markup goes in before the scripts that look for it.
	syncLooseMarkup(doc);

	// Then scripts, one by one in document order, once the markup they look for exists. Modules
	// only when the import map can resolve them — otherwise they are left for the reload.
	const canRunModules = !reasons.some((reason) => reason.startsWith('import map'));

	for (const node of added) {
		if (node.tagName !== 'SCRIPT' || node.getAttribute('type') === 'importmap') {
			continue;
		}

		if (node.getAttribute('type') === 'module' && !canRunModules) {
			continue;
		}

		// eslint-disable-next-line no-await-in-loop -- order matters: a script's deps load first.
		await insertAndWait(liveCopy(node), document.body);
	}

	// Core's SVG menu icons are painted by script, once, at load.
	(window as { wp?: { svgPainter?: { paint?: () => void } } }).wp?.svgPainter?.paint?.();

	const notices = collectNotices(doc).filter((notice) => !seenNotices.has(notice.text));
	notices.forEach((notice) => seenNotices.add(notice.text));

	const before = new Set(menuBefore);
	const addedMenuItems = menuLabels(document).filter((label) => !before.has(label));

	// Point at what arrived, once: a menu item appearing far from the pointer is easy to miss.
	document.querySelectorAll('#adminmenu > li.menu-top').forEach((item) => {
		const name = item.querySelector('.wp-menu-name');
		const label = name ? menuLabel(name) : '';

		if (addedMenuItems.includes(label)) {
			item.classList.add('is-admin-redesign-new');
			item.addEventListener('animationend', () => item.classList.remove('is-admin-redesign-new'), {
				once: true,
			});
		}
	});

	serverAssetIds = freshIds;
	serverImportKeys = freshKeys;

	window.dispatchEvent(new CustomEvent(CHROME_REFRESHED_EVENT, { detail: { doc } }));

	return {
		status: reasons.length ? 'reload' : 'applied',
		reasons,
		redirectTo,
		notices,
		addedMenuItems,
		doc,
	};
}
