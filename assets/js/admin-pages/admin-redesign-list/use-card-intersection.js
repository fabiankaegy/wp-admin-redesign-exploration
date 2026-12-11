/**
 * One shared `IntersectionObserver` for every grid card on the page, rather than one per row.
 *
 * A grid page can hold up to `Constants::PER_PAGE_MAX` cards, and each one wants to know the same
 * thing — "am I near the viewport yet" — so they share a single observer instance keyed by the
 * `rootMargin` it was built with (the only thing that would ever differentiate two callers on
 * this page), rather than each mounting its own. The shared observer is disconnected once the
 * last hook instance relying on it unmounts, so navigating away from the grid does not leak it.
 */

import { useEffect, useRef, useState } from '@wordpress/element';

/**
 * Shared observer entries, keyed by `rootMargin`.
 *
 * @type {Map<string, {observer: IntersectionObserver, callbacks: Map<Element, Function>, refCount: number}>}
 */
const registry = new Map();

/**
 * Borrow the shared observer for a `rootMargin`, creating it on the first caller.
 *
 * @param {string} rootMargin Root margin, e.g. `'400px 0px'`.
 * @returns {{observer: IntersectionObserver, callbacks: Map<Element, Function>}} The shared entry.
 */
function acquireObserver(rootMargin) {
	let entry = registry.get(rootMargin);

	if (!entry) {
		const callbacks = new Map();

		const observer = new IntersectionObserver(
			(entries) => {
				entries.forEach((intersectionEntry) => {
					callbacks.get(intersectionEntry.target)?.(intersectionEntry.isIntersecting);
				});
			},
			{ rootMargin },
		);

		entry = { observer, callbacks, refCount: 0 };
		registry.set(rootMargin, entry);
	}

	entry.refCount += 1;

	return entry;
}

/**
 * Release a hook instance's hold on the shared observer, disconnecting it once nothing on the
 * page is using that `rootMargin` any more.
 *
 * @param {string} rootMargin Root margin the entry was acquired with.
 * @returns {void}
 */
function releaseObserver(rootMargin) {
	const entry = registry.get(rootMargin);

	if (!entry) {
		return;
	}

	entry.refCount -= 1;

	if (entry.refCount <= 0) {
		entry.observer.disconnect();
		registry.delete(rootMargin);
	}
}

/**
 * Whether an element is near the viewport, via the shared observer for its `rootMargin`.
 *
 * One generous margin does two jobs at once: an element well inside it is worth the cost of
 * rendering something expensive, and one that has actually crossed back out of it is worth
 * reclaiming that cost from — a scroll that only grazes the edge does not thrash the elements
 * sitting right at the boundary.
 *
 * @param {object} [options]            Options.
 * @param {string} [options.rootMargin] Root margin passed to `IntersectionObserver`. Default `'0px'`.
 * @returns {[import('@wordpress/element').RefObject, boolean]} A ref to attach to the watched
 * element, and whether it is currently within `rootMargin` of the viewport.
 */
export default function useCardIntersection({ rootMargin = '0px' } = {}) {
	const [isIntersecting, setIsIntersecting] = useState(false);
	const elementRef = useRef(null);

	useEffect(() => {
		const node = elementRef.current;

		if (!node || typeof IntersectionObserver === 'undefined') {
			// No observer support: render live rather than staying on the fallback forever.
			setIsIntersecting(true);
			return undefined;
		}

		const { observer, callbacks } = acquireObserver(rootMargin);

		callbacks.set(node, setIsIntersecting);
		observer.observe(node);

		return () => {
			callbacks.delete(node);
			observer.unobserve(node);
			releaseObserver(rootMargin);
		};
	}, [rootMargin]);

	return [elementRef, isIntersecting];
}
