/**
 * The admin colour scheme on a boot screen's stage, and switching it live.
 *
 * `ColorSchemes` prints the scheme's seeds as `window.adminRedesignColorScheme`: a fully dark
 * scheme's own (Night, Slate), and for a light one core's light seeds, which give exactly the
 * tokens core's root provider does. The stage is always wrapped in a `ThemeProvider` seeded with
 * them, so the wrapper is the same element whatever the scheme, and a scheme can change under a
 * mounted screen without remounting it (and losing what someone typed). The design system
 * generates the rest: every `--wpds-*` token, and the `--wp-components-*` variables
 * `@wordpress/components` reads, follow the seeds.
 *
 * Modals, popovers and drawers portal out of the stage into slots under `body`, so the
 * provider's tokens are also copied onto `body`. Not `<html>` through `isRoot`: core's boot
 * layout already has a root provider, an ancestor of this one, and React runs its layout effect
 * after ours, so it would write the light tokens back over the dark ones. Nothing of core's
 * writes to `body`, and every portal lives inside it.
 */

import { useEffect, useRef, useState } from '@wordpress/element';
import { ThemeProvider } from '@wordpress/theme';
import parseAdminHtml from './parse-html';

/** Dispatched on `window` with the new seeds when the scheme changes under the page. */
export const COLOR_SCHEME_EVENT = 'admin-redesign:color-scheme';

const LIGHT = { primary: '#3858e9', background: '#f8f8f8' };

/**
 * Copies the custom properties of the provider it sits in onto `body`, again whenever the
 * seeds change, and takes them back off on unmount.
 *
 * @param {object} props      Props.
 * @param {string} props.seed The seeds, as a key: the tokens follow them.
 * @returns {object} An empty marker element.
 */
const BodyTokens = ({ seed }) => {
	const ref = useRef(null);

	useEffect(() => {
		const provider = ref.current?.parentElement;
		const body = ref.current?.ownerDocument.body;

		if (!provider || !body) {
			return undefined;
		}

		const names = Array.from(provider.style).filter((name) => name.startsWith('--'));

		names.forEach((name) => body.style.setProperty(name, provider.style.getPropertyValue(name)));

		return () => names.forEach((name) => body.style.removeProperty(name));
	}, [seed]);

	return <span ref={ref} hidden />;
};

/**
 * Wrap a boot screen's stage in the scheme's theme provider.
 *
 * @param {Function} Stage The stage component.
 * @returns {Function} The wrapped stage.
 */
export const withColorScheme = (Stage) => {
	const SchemedStage = (props) => {
		const [scheme, setScheme] = useState(() => window.adminRedesignColorScheme ?? LIGHT);

		useEffect(() => {
			const onChange = (event) => setScheme(event.detail ?? LIGHT);

			window.addEventListener(COLOR_SCHEME_EVENT, onChange);
			return () => window.removeEventListener(COLOR_SCHEME_EVENT, onChange);
		}, []);

		const color = { primary: scheme.primary ?? LIGHT.primary, background: scheme.background ?? LIGHT.background };

		return (
			<ThemeProvider color={color}>
				<BodyTokens seed={`${color.primary}${color.background}`} />
				<Stage {...props} />
			</ThemeProvider>
		);
	};

	return SchemedStage;
};

/**
 * The scheme seeds a server render printed.
 *
 * @param {Document} doc A rendered admin page.
 * @returns {object|null} Seeds.
 */
const seedsIn = (doc) => {
	for (const script of doc.querySelectorAll('script:not([src])')) {
		const match = script.textContent.match(/window\.adminRedesignColorScheme\s*=\s*(\{.*?\});/s);

		if (match) {
			try {
				return JSON.parse(match[1]);
			} catch {
				return null;
			}
		}
	}

	return null;
};

/**
 * Switch the admin colour scheme for the person signed in, without reloading the page.
 *
 * Saved through core's own `save-user-color-scheme` AJAX action, the one the classic profile
 * picker uses. Then the scheme's markup comes from a fresh render of this page, so nothing here
 * duplicates what the server decides a scheme looks like: the body classes, the skin's inline
 * variables, the colour stylesheet, the dark-only head nodes, and the stage's seeds.
 *
 * @param {object} args        Arguments.
 * @param {string} args.scheme Scheme key.
 * @param {string} args.nonce  Nonce for `save-color-scheme`.
 * @param {string} args.ajax   admin-ajax URL.
 * @returns {Promise<void>} Resolves once the page shows the scheme.
 */
export async function applyColorScheme({ scheme, nonce, ajax }) {
	const body = new FormData();
	body.append('action', 'save-user-color-scheme');
	body.append('color_scheme', scheme);
	body.append('nonce', nonce);

	const saved = await window.fetch(ajax, { method: 'POST', body, credentials: 'same-origin' }).then((response) => response.json());

	if (!saved?.success) {
		throw new Error(saved?.data?.message || 'The color scheme could not be saved.');
	}

	const html = await window.fetch(window.location.href, { credentials: 'same-origin' }).then((response) => response.text());
	const doc = parseAdminHtml(html);

	// Body classes: the scheme's own (`admin-color-*`) and the dark marker.
	const owned = (name) => name.startsWith('admin-color-') || name === 'admin-redesign-scheme-dark';
	[...document.body.classList].filter(owned).forEach((name) => document.body.classList.remove(name));
	[...doc.body.classList].filter(owned).forEach((name) => document.body.classList.add(name));

	// Stylesheets and inline styles that carry the scheme.
	['admin-redesign-chrome-skin-toolbar-inline-css', 'colors-css'].forEach((id) => {
		const fresh = doc.getElementById(id);
		const current = document.getElementById(id);

		if (fresh && current) {
			current.replaceWith(document.importNode(fresh, true));
		}
	});

	// The dark-only head nodes.
	document.querySelectorAll('[data-admin-redesign-scheme]').forEach((node) => node.remove());
	doc.querySelectorAll('[data-admin-redesign-scheme]').forEach((node) => document.head.appendChild(document.importNode(node, true)));

	const seeds = seedsIn(doc);
	window.adminRedesignColorScheme = seeds;
	window.dispatchEvent(new window.CustomEvent(COLOR_SCHEME_EVENT, { detail: seeds }));
}
