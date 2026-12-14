/**
 * Which widget goes in which column, and moving them: by dragging, or from a card's menu.
 *
 * The stored layout is core's: four contexts (`normal`, `side`, `column3`, `column4`), each an
 * ordered list of box ids, saved to `meta-box-order_dashboard`. How many of them show depends on
 * the width, as on the classic screen. When fewer columns fit than there are contexts, the extra
 * contexts fold into the visible columns, and nothing moves in storage until the user moves a
 * widget. A move saves the arrangement as it looks: one context per visible column.
 */

import { useCallback, useEffect, useRef, useState } from '@wordpress/element';
import { speak } from '@wordpress/a11y';
import { __, sprintf } from '@wordpress/i18n';

import { CONTEXTS, saveOrder } from './shared';

/** Columns for a content width. Core switches at similar viewport widths. */
const columnsFor = (width) => {
	if (width < 680) {
		return 1;
	}
	if (width < 1440) {
		return 2;
	}
	if (width < 1800) {
		return 3;
	}
	return 4;
};

/**
 * The visible columns: context `j` shows in column `j % count`.
 *
 * @param {string[][]} layout Ids per context.
 * @param {number}     count  Visible columns.
 * @returns {string[][]} Ids per visible column.
 */
const fold = (layout, count) =>
	Array.from({ length: count }, (_, column) => layout.filter((_ids, context) => context % count === column).flat());

const without = (columns, id) => columns.map((ids) => ids.filter((item) => item !== id));

/**
 * Track the grid's width and report how many columns fit.
 *
 * @param {object} ref The grid element.
 * @returns {number} Columns.
 */
const useColumnCount = (ref) => {
	const [count, setCount] = useState(2);

	useEffect(() => {
		const element = ref.current;
		if (!element) {
			return undefined;
		}
		const observer = new window.ResizeObserver(([entry]) => setCount(columnsFor(entry.contentRect.width)));
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref]);

	return count;
};

/**
 * Where a pointer at `x, y` would drop `id`.
 *
 * @param {string[][]} columns Current columns.
 * @param {string}     id      Dragged id.
 * @param {number}     x       Pointer x.
 * @param {number}     y       Pointer y.
 * @returns {string[][]|null} The columns with `id` moved there, or null over nothing.
 */
const dropAt = (columns, id, x, y) => {
	const target = document.elementFromPoint(x, y);
	const column = target?.closest('[data-column]');

	if (!column) {
		return null;
	}

	const index = Number(column.dataset.column);
	const next = without(columns, id);
	const cards = [...column.querySelectorAll(':scope > * > [data-widget]:not([hidden])')].filter(
		(card) => card.dataset.widget !== id,
	);

	// Before the first card whose middle is below the pointer; otherwise at the end.
	const before = cards.find((card) => {
		const rect = card.getBoundingClientRect();
		return y < rect.top + rect.height / 2;
	});
	const position = before ? next[index].indexOf(before.dataset.widget) : next[index].length;

	next[index] = [...next[index].slice(0, position), id, ...next[index].slice(position)];
	return next;
};

/**
 * The layout, folded to the width, with the moves the page offers.
 *
 * @param {object}     props         Props.
 * @param {string[][]} props.initial Ids per context, as stored.
 * @param {object}     props.gridRef The grid element.
 * @param {Function}   props.titleOf A widget's title, for announcements.
 * @returns {object} Columns, drag state and move functions.
 */
export default function useLayout({ initial, gridRef, titleOf }) {
	const [layout, setLayout] = useState(initial);
	const [drag, setDrag] = useState(null);
	const count = useColumnCount(gridRef);
	const columns = fold(layout, count);
	const dragRef = useRef(null);
	dragRef.current = drag;

	const commit = useCallback(
		(next) => {
			const stored = CONTEXTS.map((_context, index) => next[index] ?? []);
			setLayout(stored);
			saveOrder(stored);
		},
		[],
	);

	/** Move from a card's menu: up, down, or to the neighbouring column. */
	const move = useCallback(
		(id, direction) => {
			const from = columns.findIndex((ids) => ids.includes(id));
			const index = columns[from].indexOf(id);
			const next = columns.map((ids) => [...ids]);

			if (direction === 'up' || direction === 'down') {
				const to = direction === 'up' ? index - 1 : index + 1;
				next[from].splice(index, 1);
				next[from].splice(to, 0, id);
			} else {
				const to = from + (direction === 'left' ? -1 : 1);
				next[from].splice(index, 1);
				next[to].splice(Math.min(index, next[to].length), 0, id);
			}

			commit(next);

			const at = next.findIndex((ids) => ids.includes(id));
			speak(
				sprintf(
					/* translators: 1: widget title, 2: column number, 3: position in the column. */
					__('%1$s moved to column %2$d, position %3$d.', 'admin-redesign-exploration'),
					titleOf(id),
					at + 1,
					next[at].indexOf(id) + 1,
				),
			);
		},
		[columns, commit, titleOf],
	);

	/** Which menu moves make sense for a card. */
	const canMove = useCallback(
		(id) => {
			const from = columns.findIndex((ids) => ids.includes(id));
			const index = columns[from]?.indexOf(id) ?? -1;
			return {
				up: index > 0,
				down: index > -1 && index < columns[from].length - 1,
				left: from > 0,
				right: from > -1 && from < columns.length - 1,
			};
		},
		[columns],
	);

	/** Start dragging from a card's handle. */
	const startDrag = useCallback(
		(id, event) => {
			if (event.button !== 0) {
				return;
			}
			event.preventDefault();
			setDrag({ id, x: event.clientX, y: event.clientY, preview: columns, origin: columns });
		},
		[columns],
	);

	useEffect(() => {
		if (!drag?.id) {
			return undefined;
		}

		const onMove = (event) => {
			const current = dragRef.current;
			const preview = dropAt(current.preview, current.id, event.clientX, event.clientY) ?? current.preview;
			setDrag({ ...current, x: event.clientX, y: event.clientY, preview });
		};
		const onUp = () => {
			const current = dragRef.current;
			setDrag(null);
			if (JSON.stringify(current.preview) !== JSON.stringify(current.origin)) {
				commit(current.preview);
			}
		};
		const onKey = (event) => {
			if (event.key === 'Escape') {
				setDrag(null);
			}
		};

		/*
		 * Scroll the page's content region while the pointer is near its top or bottom edge,
		 * faster the closer it gets, so a widget can be dragged past what is on screen.
		 */
		const scroller = gridRef.current?.closest('.admin-redesign-boot-content');
		let frame = 0;
		const edgeScroll = () => {
			const current = dragRef.current;
			if (scroller && current) {
				const rect = scroller.getBoundingClientRect();
				const zone = 64;
				const above = rect.top + zone - current.y;
				const below = current.y - (rect.bottom - zone);
				const speed = above > 0 ? -above : below > 0 ? below : 0;
				if (speed) {
					scroller.scrollTop += Math.round(speed / 3);
					const preview = dropAt(current.preview, current.id, current.x, current.y) ?? current.preview;
					if (preview !== current.preview) {
						setDrag({ ...current, preview });
					}
				}
			}
			frame = window.requestAnimationFrame(edgeScroll);
		};
		frame = window.requestAnimationFrame(edgeScroll);

		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('keydown', onKey);
		document.body.classList.add('admin-redesign-dashboard-is-dragging');

		return () => {
			window.cancelAnimationFrame(frame);
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('keydown', onKey);
			document.body.classList.remove('admin-redesign-dashboard-is-dragging');
		};
		// Only when a drag starts or ends; positions are read from the ref.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [drag?.id, commit]);

	return { columns: drag ? drag.preview : columns, drag, move, canMove, startDrag };
}
