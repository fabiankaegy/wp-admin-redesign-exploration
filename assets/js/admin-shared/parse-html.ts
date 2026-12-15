/**
 * Parse a fetched admin page into a document, for reading its regions and assets.
 *
 * WordPress 7.2 prints `<link rel="expect" href="#wpcontent" blocking="render">` in every admin
 * head (core's `wp_print_view_transitions_render_blocking_link()`), and `BootSnapshot` prints one
 * of its own. WebKit 27.2 crashes the tab when `DOMParser` builds a document holding one: a
 * parsed document has no window to block rendering in. An `expect` link only means something to
 * the page that loads it, never to a copy read through `DOMParser`, so it is taken out first.
 *
 * @param html The page's HTML.
 * @returns The parsed document.
 */
export default function parseAdminHtml(html: string): Document {
	const safe = html.replace(/<link\b[^>]*\brel\s*=\s*["']?expect\b[^>]*>/gi, '');

	return new DOMParser().parseFromString(safe, 'text/html');
}
