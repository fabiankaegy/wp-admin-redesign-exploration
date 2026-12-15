/**
 * Pieces of the Media Library that the screen and the picker modal share.
 *
 * The screen (`content.jsx`) and the picker (`media-picker.jsx`) draw the same library: the same
 * dense grid, the same batch loading as it scrolls, the same upload button. Only what is around it
 * differs, so the pieces that do not care live here.
 */

import { __ } from '@wordpress/i18n';
import { useEffect, useRef } from '@wordpress/element';
import { Button, FormFileUpload, Spinner } from '@wordpress/components';
import { upload as uploadIcon } from '@wordpress/icons';

/**
 * The tile size the grid uses when the view does not name one, and the gap its own arithmetic
 * assumes between tiles. Both are DataViews' constants, repeated here because the column count
 * below has to come out the same as the one DataViews computes.
 */
export const DEFAULT_PREVIEW_SIZE = 230;
export const ASSUMED_GAP = 32;

/**
 * Keep the grid's column count in a CSS variable, updated in the same frame its width changes.
 *
 * DataViews counts columns from a width it stores in React state, so its count arrives a few
 * frames after the layout it belongs to. In between, the old number of columns is stretched or
 * squeezed into the new width and then jumps. That is what made opening the details panel, and
 * resizing the window, look broken.
 *
 * A ResizeObserver callback runs after layout and before paint, and a style it writes is laid out
 * in that same frame. So this does the same sum DataViews does, on the same element, and writes
 * the answer straight to the DOM. `admin.css` lays the tiles out from the variable, and the count
 * DataViews reaches a moment later is the same number, so nothing moves when it lands.
 *
 * @param {object} ref         Ref to an element that contains the grid.
 * @param {number} previewSize The view's tile size.
 * @param {string} layoutType  The view's layout, so the grid is found again after a switch.
 */
export function useGridColumns(ref, previewSize, layoutType) {
	useEffect(() => {
		const host = ref.current;

		if (!host || typeof ResizeObserver !== 'function') {
			return undefined;
		}

		let observed = null;
		let observedBar = null;

		// The bar of ticked files sticks under the search bar, so it needs that bar's height.
		const bar = new ResizeObserver(([entry]) => {
			// Rounded down: a sliver of overlap is hidden, a sliver of gap shows the tiles.
			const size = `${Math.floor(entry.borderBoxSize[0].blockSize)}px`;

			// Only when it changes: every element under the host inherits it.
			if (host.style.getPropertyValue('--admin-redesign-media-toolbar-size') !== size) {
				host.style.setProperty('--admin-redesign-media-toolbar-size', size);
			}
		});

		const sizes = new ResizeObserver(([entry]) => {
			const width = Math.floor(entry.borderBoxSize[0].inlineSize);
			const columns = Math.max(1, Math.floor((width + ASSUMED_GAP) / (previewSize + ASSUMED_GAP)));

			// On the grid itself and not inherited (`@property` in admin.css), so writing it
			// does not restyle the tiles.
			entry.target.style.setProperty('--admin-redesign-media-columns', String(columns));
		});

		// The grid element is DataViews' to create and replace (loading, empty, a layout
		// switch), so it is looked for again whenever the tree under the host changes.
		const attach = () => {
			const toolbar = host.querySelector('.dataviews__view-actions');

			if (toolbar !== observedBar) {
				bar.disconnect();
				observedBar = toolbar;

				if (toolbar) {
					bar.observe(toolbar, { box: 'border-box' });
				}
			}

			const grid = host.querySelector('.dataviews-view-grid');

			if (grid === observed) {
				return;
			}

			sizes.disconnect();
			observed = grid;

			if (grid) {
				// Marks the grid as laid out by admin.css.
				grid.setAttribute('data-media-columns', '');
				sizes.observe(grid, { box: 'border-box' });
			}
		};

		const tree = new MutationObserver(attach);

		tree.observe(host, { childList: true, subtree: true });
		attach();

		return () => {
			tree.disconnect();
			sizes.disconnect();
			bar.disconnect();
		};
	}, [ref, previewSize, layoutType]);
}

/**
 * The "Add media" button: a file input behind a button.
 *
 * @param {object}   props            Component props.
 * @param {Function} props.onFiles    Called with the chosen files.
 * @param {string}   [props.variant]  Button variant.
 * @param {string}   [props.accept]   The file input's `accept`, for a picker that wants one kind.
 * @param {boolean}  [props.multiple] Whether several files can be chosen at once.
 * @param {string}   [props.label]    The button's text, "Add media" by default.
 * @param {*}        [props.icon]     The button's icon, the upload arrow by default. `null` for none.
 * @returns {object} The button.
 */
export const AddMediaButton = ({
	onFiles,
	variant = 'primary',
	accept,
	multiple = true,
	label,
	icon = uploadIcon,
}) => (
	<FormFileUpload
		multiple={multiple}
		accept={accept}
		onChange={(event) => {
			onFiles(event.currentTarget.files);
			// The same file can be chosen twice in a row only if the input forgets the first.
			event.currentTarget.value = '';
		}}
		render={({ openFileDialog }) => (
			<Button variant={variant} icon={icon ?? undefined} onClick={openFileDialog}>
				{label ?? __('Add media', 'admin-redesign-exploration')}
			</Button>
		)}
	/>
);

/**
 * How far below the screen the end of the list starts the next batch, in pixels.
 */
const LOAD_MORE_MARGIN = 200;

/**
 * The end of the list: loads the next batch as it comes near the bottom of the screen.
 *
 * An observed element rather than a scroll listener, so nothing runs while the library is being
 * scrolled except the one time the end approaches. The margin starts the request a row or two
 * early. Not a screen early: a first batch that nearly fills the screen would then pull in a second
 * at once, and every tile on the page is paid for again whenever DataViews re-renders.
 * The button is the same action for a keyboard, and for the case where the observer never fires.
 *
 * @param {object}   props            Component props.
 * @param {boolean}  props.hasMore    Whether there is another batch.
 * @param {boolean}  props.isLoading  Whether one is on its way.
 * @param {Function} props.onLoadMore Ask for the next batch.
 * @param {string}   [props.scrollRoot] Selector for the element the library scrolls in.
 * @returns {object|null} The sentinel, or nothing at the end of the library.
 */
export const LoadMore = ({
	hasMore,
	isLoading,
	onLoadMore,
	scrollRoot = '.admin-redesign-boot-content',
}) => {
	const ref = useRef(null);

	useEffect(() => {
		const element = ref.current;

		if (!element || !hasMore || typeof IntersectionObserver !== 'function') {
			return undefined;
		}

		const root = element.closest(scrollRoot);
		let frame;

		/*
		 * The observer's first answer can come from the frame before `useGridColumns` has set the
		 * column count, when DataViews' own, shorter grid leaves this element on screen. It then
		 * moved below the fold a frame later, after a second batch had already been asked for on
		 * most first loads. So a sighting is checked again on the next frame, against the layout
		 * as it has settled.
		 */
		const isNear = () =>
			element.getBoundingClientRect().top <
			(root?.getBoundingClientRect().bottom ?? window.innerHeight) + LOAD_MORE_MARGIN;

		const observer = new IntersectionObserver(
			([entry]) => {
				cancelAnimationFrame(frame);

				if (entry.isIntersecting) {
					frame = requestAnimationFrame(() => {
						if (isNear()) {
							onLoadMore();
						}
					});
				}
			},
			{ root, rootMargin: `0px 0px ${LOAD_MORE_MARGIN}px 0px` },
		);

		observer.observe(element);

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [hasMore, onLoadMore, scrollRoot]);

	if (!hasMore && !isLoading) {
		return null;
	}

	return (
		<div className="admin-redesign-media__load-more" ref={ref}>
			{isLoading ? (
				<Spinner />
			) : (
				<Button variant="tertiary" onClick={onLoadMore}>
					{__('Load more', 'admin-redesign-exploration')}
				</Button>
			)}
		</div>
	);
};
