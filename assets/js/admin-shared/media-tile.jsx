/**
 * The media cell for a grid of things that may or may not have a picture.
 *
 * A plugin has an icon only if api.wordpress.org knows about it or it bundles one in its own
 * `assets/` folder — many vendored and private plugins have neither, and a theme with no
 * `screenshot.png` has none. The alternative to a picture is NOT a
 * grey rectangle: a grid of grey rectangles is unreadable, and the point of the grid layout is to
 * recognize a card at a glance.
 *
 * So the fallback is an initials tile: the item's own first letters, on a background derived from
 * its name. The tint is deterministic, so the same plugin is the same colour on every screen and
 * after every reload — which is what makes it a recognizable mark rather than decoration.
 */

import { useState } from '@wordpress/element';

/**
 * Up to two initials for a name.
 *
 * Words are split on whitespace and on the punctuation that shows up in plugin names (`-`, `_`,
 * `:` and `/`), so "admin-redesign" yields "IW" rather than "I". A single-word name
 * falls back to its first two characters, because one letter is not a recognizable mark.
 *
 * @param {string} name Display name.
 * @returns {string} One or two uppercase characters, or `?` for an empty name.
 */
export function initialsFor(name) {
	const words = String(name ?? '')
		.split(/[\s\-_:/]+/)
		.map((word) => word.trim())
		.filter(Boolean);

	if (!words.length) {
		return '?';
	}

	if (words.length === 1) {
		return words[0].slice(0, 2).toUpperCase();
	}

	return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * A hue for a name, stable across reloads.
 *
 * A small string hash rather than an index into a palette: the set of plugins is not ordered and
 * not stable, so an index would reshuffle every colour whenever one plugin is installed. The hash
 * only ever depends on the name.
 *
 * @param {string} name Display name.
 * @returns {number} Hue in degrees, 0–359.
 */
export function hueFor(name) {
	const value = String(name ?? '');
	let hash = 0;

	for (let index = 0; index < value.length; index += 1) {
		// The classic 31-multiplier string hash, kept in 32-bit range by the bitwise OR.
		hash = (hash * 31 + value.charCodeAt(index)) | 0;
	}

	return Math.abs(hash) % 360;
}

/**
 * The media cell: the image when there is one, an initials tile when there is not.
 *
 * @param {object} props             Component props.
 * @param {string} [props.src]       Image URL.
 * @param {string} props.name        Display name, for the initials and the tint.
 * @param {string} [props.alt]       Alternative text. Empty by default: in every layout this
 * renders in, the adjacent title field already names the item, so the image is decorative.
 * @param {string} [props.className] Extra class(es) — e.g.
 * `admin-redesign-screen__media--contain` for a square mark that wants room around it
 * rather than a crop. Applied to the image only: it is about how a picture fills its box, and the
 * initials tile fills its box by construction.
 * @returns {object} The cell element.
 */
export default function MediaTile({ src, name, alt = '', className = '' }) {
	// The URL that failed, so a new `src` gets its own try.
	const [failedSrc, setFailedSrc] = useState(null);

	// An icon that does not load (a remote host that is down, a site offline) is no better than
	// none: the initials tile, rather than the browser's broken-image glyph.
	if (src && src !== failedSrc) {
		return (
			<img
				className={`admin-redesign-screen__media ${className}`.trim()}
				src={src}
				alt={alt}
				loading="lazy"
				decoding="async"
				onError={() => setFailedSrc(src)}
			/>
		);
	}

	const hue = hueFor(name);

	return (
		<div
			className="admin-redesign-screen__media admin-redesign-screen__initials"
			style={{
				// `oklch` so every tile is the same perceived lightness and chroma whatever its
				// hue — an HSL ramp would make the yellows glare and the blues disappear.
				'--admin-redesign-tile-background': `oklch(0.92 0.05 ${hue})`,
				'--admin-redesign-tile-foreground': `oklch(0.42 0.11 ${hue})`,
			}}
			aria-hidden="true"
		>
			<span>{initialsFor(name)}</span>
		</div>
	);
}
