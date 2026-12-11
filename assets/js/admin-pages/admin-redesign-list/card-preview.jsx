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
 * - Leaving the intersection margin tears the live preview back down to the cheap fallback
 *   rather than keeping every previously-seen card's editor mounted for the rest of the session.
 */

import { useMemo, useState } from '@wordpress/element';
import { EditorProvider } from '@wordpress/editor';
import { BlockPreview } from '@wordpress/block-editor';
import { useEntityBlockEditor, useEntityRecord } from '@wordpress/core-data';

import { CONFIG } from './config';
import { PREVIEW_SETTINGS } from './preview-shared';
import useCardIntersection from './use-card-intersection';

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
 * The width `BlockPreview` renders the blocks at before scaling the result down to the card —
 * the same idea as the split view's canvas, at a size that suits a template-free content column
 * rather than a full page layout.
 */
const PREVIEW_VIEWPORT_WIDTH = 1200;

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
 * The live canvas: one card's own content blocks, once its record has resolved.
 *
 * @param {object} props        Component props.
 * @param {object} props.item   Row, for the fallback this fails through to.
 * @param {number} props.postId The item's id, read out separately so the hooks below take a
 * stable primitive rather than the row object.
 * @returns {object} The canvas, or the fallback while resolving or when there is nothing to draw.
 */
const CardCanvas = ({ item, postId }) => {
	const { editedRecord, hasResolved } = useEntityRecord('postType', CONFIG.postType, postId);
	const [blocks] = useEntityBlockEditor('postType', CONFIG.postType, { id: postId });

	// `EditorProvider` wants a post object; core-data hands back a stable reference per record,
	// so this only has to reject the empty one it returns while resolving.
	const post = useMemo(() => (editedRecord?.id ? editedRecord : null), [editedRecord]);

	if (!hasResolved || !post || !blocks?.length) {
		return <CardFallback item={item} />;
	}

	return (
		<EditorProvider post={post} settings={PREVIEW_SETTINGS}>
			<BlockPreview.Async>
				<BlockPreview blocks={blocks} viewportWidth={PREVIEW_VIEWPORT_WIDTH} />
			</BlockPreview.Async>
		</EditorProvider>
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

	return (
		<div ref={nodeRef} className="admin-redesign__card-preview">
			{isIntersecting && item?.id ? (
				<CardCanvas item={item} postId={item.id} />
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
