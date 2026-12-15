/**
 * Load the block editor onto a list page that opened without it.
 *
 * A list that opens on the table leaves out what only a preview canvas uses (`ListScreen::init_page()`):
 * the core block library and its registration, every block's and plugin's editor assets
 * (`enqueue_block_editor_assets`) and the canvas's block-editor settings. `wp-editor` itself is
 * always there; core's boot renders from it. The first time a view needs a canvas, this adds the
 * rest.
 *
 * It asks the server for this same screen with `?admin_redesign_editor=1`, which renders it with
 * the stack enqueued, and adds whatever styles and classic scripts that page has and this one
 * lacks, in the order the server printed them. That is the shape of the block directory's
 * `loadAssets()`, and it is why there is no asset endpoint: the response is the real screen, so
 * the current screen, `enqueue_block_editor_assets`, plugin handles, translations and inline
 * scripts all come out exactly as they do on an eager load.
 *
 * WordPress prints every style and script with an id derived from its handle (`wp-editor-js`,
 * `wp-editor-js-after`, `wp-block-editor-css`…), so "already on the page" is an id lookup.
 * Script modules are left alone: the import map is fixed once the page has one, and none of the
 * canvas's code is a module.
 */

import { addQueryArgs, removeQueryArgs } from '@wordpress/url';
import parseAdminHtml from '../../admin-shared/parse-html';

const EDITOR_STACK_ARG = 'admin_redesign_editor';

let loading = null;

/**
 * Whether the stack is already here: loaded eagerly, or by an earlier call.
 *
 * @returns {boolean} True when the canvas can render.
 */
const isLoaded = () => Boolean(window.wp?.blockLibrary && window.adminRedesignListPreviewSettings);

/**
 * Copy one parsed `<script>` into a live one (a parsed script never runs), and wait for it if it
 * loads a file: classic scripts depend on the ones before them.
 *
 * @param {HTMLScriptElement} parsed Script from the fetched page.
 * @returns {Promise<void>} Resolves once it ran.
 */
function runScript(parsed) {
	const script = document.createElement('script');

	for (const { name, value } of parsed.attributes) {
		script.setAttribute(name, value);
	}

	if (!parsed.src) {
		script.textContent = parsed.textContent;
		document.body.appendChild(script);
		return Promise.resolve();
	}

	return new Promise((resolve, reject) => {
		script.async = false;
		script.onload = () => resolve();
		script.onerror = () => reject(new Error(`Could not load ${parsed.src}`));
		document.body.appendChild(script);
	});
}

/**
 * Add one fetched page's missing assets to this one, in document order.
 *
 * @param {Document} fetched The parsed page.
 * @returns {Promise<void>} Resolves once every new script ran.
 */
async function applyAssets(fetched) {
	const nodes = fetched.querySelectorAll(
		'link[rel="stylesheet"][id], style[id], script[id]:not([type="module"]):not([type="importmap"]):not([type="speculationrules"])',
	);

	for (const node of nodes) {
		if (document.getElementById(node.id)) {
			continue;
		}

		if (node.tagName === 'SCRIPT') {
			// eslint-disable-next-line no-await-in-loop -- order is the point.
			await runScript(node);
		} else {
			document.head.appendChild(document.importNode(node, true));
		}
	}
}

/**
 * Make sure the block editor is on the page.
 *
 * @returns {Promise<void>} Resolves once the block library and the canvas's settings are there. Shared by every caller; a failure lets the next caller try again.
 */
export default function ensureEditorStack() {
	if (isLoaded()) {
		return Promise.resolve();
	}

	if (!loading) {
		const url = addQueryArgs(removeQueryArgs(window.location.href, 'p'), { [EDITOR_STACK_ARG]: 1 });

		loading = fetch(url, { credentials: 'same-origin' })
			.then((response) => {
				if (!response.ok) {
					throw new Error(`The editor could not be loaded (${response.status}).`);
				}
				return response.text();
			})
			.then((html) => applyAssets(parseAdminHtml(html)))
			.then(() => {
				if (!isLoaded()) {
					throw new Error('The editor loaded without its scripts.');
				}
			})
			.catch((error) => {
				loading = null;
				throw error;
			});
	}

	return loading;
}
