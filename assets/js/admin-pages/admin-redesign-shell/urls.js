/**
 * Which URLs are screens the shell can show, and how two URLs are told apart as screens.
 */

let config = { adminUrl: '', pagePrefix: 'admin-redesign-', files: [], ready: '', module: '' };

/**
 * @param {object} next What the server printed about the shell (`Shell::print_screen()`).
 */
export function configure(next) {
	config = { ...config, ...next };
}

export const getConfig = () => config;

/** Where the screens that have to be loaded as pages are kept, for the tab's session. */
const AS_PAGES = 'adminRedesignShellPages';

/**
 * Screens whose documents the shell could not account for (`unaccounted()`, `prepare()`). They
 * are loaded as pages from then on, and left by loading a page too: what their scripts set up
 * cannot be taken down again.
 */
const asPages = new Set();

try {
	JSON.parse(window.sessionStorage.getItem(AS_PAGES) ?? '[]').forEach((key) => asPages.add(key));
} catch {
	// No storage, or not ours: every screen gets a first try.
}

function storePages() {
	try {
		window.sessionStorage.setItem(AS_PAGES, JSON.stringify([...asPages]));
	} catch {
		// Remembered for this page only.
	}
}

/**
 * Leave a screen to the browser from here on.
 *
 * @param {string|URL} url The screen's URL.
 */
export function loadAsPage(url) {
	asPages.add(screenKey(url));
	storePages();
}

/**
 * @param {string|URL} url A screen's URL.
 * @returns {boolean} Whether the screen is one the browser loads.
 */
export function isPage(url) {
	return asPages.has(screenKey(url));
}

/** Give every screen another try: what their documents carry may have changed. */
export function forgetPageLoads() {
	asPages.clear();
	storePages();
}

/**
 * Query arguments that make a link something other than "show me this screen": an action the
 * server performs on the way, or the way back to a classic screen.
 */
const NOT_A_VIEW = ['_wpnonce', 'action', 'classic', 'admin_redesign_editor'];

/**
 * A screen: its URL without boot's route (`p`), which is only state inside the screen.
 *
 * @param {string|URL} url URL.
 * @returns {string} Path and query.
 */
export function screenKey(url) {
	const parsed = new URL(url, window.location.href);

	parsed.searchParams.delete('p');

	const query = parsed.searchParams.toString();

	return parsed.pathname + (query ? `?${query}` : '');
}

/**
 * Boot's route in a URL, as the router reads it.
 *
 * @param {string|URL} url URL.
 * @returns {string} The `p` argument, `/` without one.
 */
export function routeOf(url) {
	return new URL(url, window.location.href).searchParams.get('p') || '/';
}

/**
 * Whether a URL is a boot screen the shell can show without loading a page.
 *
 * A guess from the URL alone, so a click can be answered before the server has: the document that
 * comes back has the last word (see `navigate()`).
 *
 * @param {string|URL} url URL.
 * @returns {boolean} True for a boot screen's view.
 */
export function isShellUrl(url) {
	let parsed;

	try {
		parsed = new URL(url, window.location.href);
	} catch {
		return false;
	}

	if (parsed.origin !== window.location.origin || !config.adminUrl) {
		return false;
	}

	const admin = new URL(config.adminUrl).pathname;

	if (!parsed.pathname.startsWith(admin)) {
		return false;
	}

	const file = parsed.pathname.slice(admin.length) || 'index.php';

	// The network and user admins keep their own screens.
	if (file.includes('/') || NOT_A_VIEW.some((name) => parsed.searchParams.has(name))) {
		return false;
	}

	if (isPage(parsed)) {
		return false;
	}

	const page = parsed.searchParams.get('page');

	return page ? page.startsWith(config.pagePrefix) : config.files.includes(file);
}
