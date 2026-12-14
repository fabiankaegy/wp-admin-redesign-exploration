/**
 * Remembering where in the library the actor was.
 *
 * The library loads in batches as it is scrolled, so "where" is two numbers: how many batches were
 * loaded, and how far down the scroll was. Both are kept for the tab, against the search and
 * filters they belong to, and put back only when the page is returned to: with the browser's back
 * button (from editing an image, say) or a reload. Arriving from the menu is a fresh visit and
 * starts at the top.
 */

import { useEffect, useRef } from '@wordpress/element';

const STORAGE_KEY = 'admin-redesign-media-scroll';

/**
 * Whether this page load is a return rather than a fresh visit.
 *
 * @returns {boolean} True for back, forward and reload.
 */
function isReturnVisit() {
	const [entry] = performance.getEntriesByType?.('navigation') ?? [];

	return ['back_forward', 'reload'].includes(entry?.type);
}

/**
 * What was remembered for a query, or nothing.
 *
 * @param {string} queryKey Identifies the search and filters the position belongs to.
 * @returns {{batches: number, top: number}|null} The remembered position.
 */
export function readScrollMemory(queryKey) {
	if (!isReturnVisit()) {
		return null;
	}

	try {
		const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY));

		return stored?.queryKey === queryKey && stored.batches >= 1 ? stored : null;
	} catch {
		return null;
	}
}

/**
 * Keep the position remembered, and put a remembered one back once the list is long enough.
 *
 * @param {object}  options           Options.
 * @param {object}  options.ref       Ref to an element inside the scrolling region.
 * @param {string}  options.queryKey  Identifies the search and filters.
 * @param {number}  options.batches   Batches currently shown.
 * @param {boolean} options.isSettled Whether every batch asked for has arrived.
 * @param {number}  [options.restore] Scroll offset to put back, once.
 */
export default function useScrollMemory({ ref, queryKey, batches, isSettled, restore }) {
	const pending = useRef(restore ?? 0);
	const state = useRef({ queryKey, batches });
	state.current = { queryKey, batches };

	useEffect(() => {
		const scroller = ref.current?.closest('.admin-redesign-boot-content');

		if (!scroller) {
			return undefined;
		}

		let frame = 0;
		let restoreFrame = 0;

		const save = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				try {
					window.sessionStorage.setItem(
						STORAGE_KEY,
						JSON.stringify({ ...state.current, top: Math.round(scroller.scrollTop) }),
					);
				} catch {
					// Storage is full or blocked; the position is a convenience.
				}
			});
		};

		/*
		 * Put a remembered position back once there is that much list to scroll. The records
		 * arriving is not enough: the grid draws its tiles a few frames later, after it has
		 * measured itself, and a scroll offset set before then is clamped to nothing. So this
		 * looks again each frame, and after about two seconds takes whatever it can get.
		 */
		if (isSettled && pending.current) {
			let tries = 0;

			const restoreWhenTall = () => {
				const reachable = scroller.scrollHeight - scroller.clientHeight;

				tries += 1;

				if (reachable < pending.current && tries < 120) {
					restoreFrame = requestAnimationFrame(restoreWhenTall);
					return;
				}

				scroller.scrollTop = pending.current;
				pending.current = 0;
			};

			restoreWhenTall();
		}

		// A position waiting to be restored must not be overwritten by the top it starts at.
		const onScroll = () => {
			if (!pending.current) {
				save();
			}
		};

		if (!pending.current) {
			save();
		}

		scroller.addEventListener('scroll', onScroll, { passive: true });

		return () => {
			scroller.removeEventListener('scroll', onScroll);
			cancelAnimationFrame(frame);
			cancelAnimationFrame(restoreFrame);
		};
	}, [ref, queryKey, batches, isSettled]);
}
