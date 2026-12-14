/**
 * The grid layout's per-card media slot: the item's featured image when it has one, and otherwise
 * a live mini preview of its own content blocks.
 *
 * The featured image wins because it is the picture the item chose for itself — a card of
 * scaled-down body text in its place reads as a broken thumbnail. The live preview is for the
 * items with no image to show (most pages, many drafts), where it beats an empty box.
 *
 * Reuses the split view's composition (`preview-pane.jsx`, `preview-shared.jsx`) with one
 * deliberate difference: no template resolution. The split view's canvas renders the TEMPLATE's
 * blocks so it reads like the front end, header and footer included — but a grid card is a few
 * hundred pixels wide, too small for that chrome to matter, and resolving a template per card
 * (a second entity fetch, per row, on every page of the grid) would be pure cost for no visible
 * benefit. So this renders the post's own content blocks only.
 *
 * Perf is the point of this file, not the preview itself:
 *
 * - Nothing fetches until a card is near the viewport. `useCardIntersection()` shares ONE
 *   `IntersectionObserver` across every card on the page rather than instantiating one per row —
 *   see that module — so a 100-item grid (`Constants::PER_PAGE_MAX`) never opens 100 observers,
 *   and, by the same gate, never opens 100 core-data requests either: `useEntityRecord` and
 *   `useEntityBlockEditor` below are only reached once a card has actually intersected.
 * - `BlockPreview.Async` (used exactly as the split view's canvas uses it) keeps the
 *   parse-and-render off the interaction that made the card intersect.
 * - The canvas itself (`preview-editor.jsx`) loads with the block editor, the first time a card
 *   needs one: a list that opens on the table never loads either.
 * - Leaving the intersection margin tears the live preview back down to the cheap fallback
 *   rather than keeping every previously-seen card's editor mounted for the rest of the session.
 */

import { useState } from '@wordpress/element';
import { useMergeRefs } from '@wordpress/compose';

import { CONFIG } from './config';
import { LazyCardCanvas } from './lazy-preview';
import useCardIntersection from './use-card-intersection';
import useFrameSettled from './use-frame-settled';

/**
 * Field id the grid's media slot renders under when a layout opts into live previews.
 *
 * Exported rather than declared twice, so `fields.jsx` (which registers the field) and
 * `layouts.js` (which points a layout's `mediaField` at it) agree on the id without importing
 * each other.
 */
export const LIVE_PREVIEW_FIELD_ID = 'livePreviewMedia';

/**
 * How far outside the viewport a card starts loading, and how far back out it has to travel
 * before its live preview is torn back down. See `useCardIntersection()` for why one margin
 * serves both.
 */
const INTERSECTION_ROOT_MARGIN = '400px 0px';

/**
 * The plain media: the item's own featured image, or — when it has neither an image nor any
 * content — a neutral placeholder box. Always shown for an item with a featured image; for the
 * rest, shown before a card has ever intersected, while its record is still resolving, and when
 * `BlockPreview` genuinely has nothing to draw.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Row.
 * @returns {object} The fallback element.
 */
const CardFallback = ({ item }) => {
	// A featured image whose file is gone (deleted from disk, a missed migration, a CDN miss)
	// shows the placeholder rather than the browser's broken-image glyph.
	const [failedSrc, setFailedSrc] = useState(null);

	if (item?.featuredImage && failedSrc !== item.featuredImage) {
		return (
			<img
				className="admin-redesign__card-preview-image"
				src={item.featuredImage}
				// Decorative: the card's own title already names the item.
				alt=""
				loading="lazy"
				decoding="async"
				onError={() => setFailedSrc(item.featuredImage)}
			/>
		);
	}

	return (
		<div className="admin-redesign__card-preview-placeholder" aria-hidden="true" />
	);
};

/**
 * The live preview's lazy shell: the cheap fallback until the card nears the viewport.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Row.
 * @returns {object} The card preview element.
 */
const LiveCardPreview = ({ item }) => {
	const [nodeRef, isIntersecting] = useCardIntersection({ rootMargin: INTERSECTION_ROOT_MARGIN });
	// The live preview fades in over the card's tint once drawn, rather than as a white box first.
	const [frameRef, frame] = useFrameSettled();
	const ref = useMergeRefs([nodeRef, frameRef]);

	return (
		<div ref={ref} className="admin-redesign__card-preview" data-preview-frame={frame}>
			{isIntersecting && item?.id ? (
				<LazyCardCanvas postType={CONFIG.postType} postId={item.id} fallback={() => <CardFallback item={item} />} />
			) : (
				<CardFallback item={item} />
			)}
		</div>
	);
};

/**
 * The grid card's media slot. DataViews calls this as an ordinary field `render`, so it takes
 * exactly the one prop every other field render gets: the row.
 *
 * An item with a featured image shows it and never loads its record or an editor; only the rest
 * get the live preview.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Row.
 * @returns {object} The card preview element.
 */
const CardPreview = ({ item }) => {
	if (item?.featuredImage) {
		return (
			<div className="admin-redesign__card-preview">
				<CardFallback item={item} />
			</div>
		);
	}

	return <LiveCardPreview item={item} />;
};

export default CardPreview;
