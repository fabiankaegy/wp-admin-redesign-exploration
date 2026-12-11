/**
 * Whether two router-search objects encode the same URL.
 *
 * The view codecs (`searchFromView`) emit flat objects of primitive values, so a shallow
 * key-union comparison is exact. Used by every DataViews screen's `onChangeView` to skip the
 * URL-sync `navigate()` when the encoded search hasn't changed: a same-location `replace`
 * still makes `@wordpress/route`'s router reload its matches, and that reload runs core
 * boot's default whole-page view transition — a visible cross-fade — even though nothing in
 * the URL moved. View changes that live only in preferences (density, field visibility,
 * layout styles) hit exactly that path on every click without this guard.
 *
 * @param {object} [a] One search object.
 * @param {object} [b] The other search object.
 * @returns {boolean} Whether both encode the same search params.
 */
export function isSameSearch(a = {}, b = {}) {
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

	for (const key of keys) {
		if (a[key] !== b[key]) {
			return false;
		}
	}

	return true;
}
