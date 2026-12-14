/**
 * The preview canvases, loaded on first use: the block editor first (`ensureEditorStack()`), then
 * the chunk that renders with it (`preview-editor.jsx`).
 *
 * Each canvas takes the fallback it shows while that happens, and keeps showing if it fails: a
 * preview that cannot load leaves the card's plain media, or a message in the pane, rather than
 * taking the list down with it.
 */

import { Component, Suspense, lazy } from '@wordpress/element';

import ensureEditorStack from './editor-stack';

let chunk = null;

/**
 * The editor stack, then the canvas chunk. Shared, and retried after a failure.
 *
 * @returns {Promise<object>} The `preview-editor.jsx` module.
 */
export function loadPreviewEditor() {
	if (!chunk) {
		chunk = ensureEditorStack()
			.then(() => import('./preview-editor'))
			.catch((error) => {
				chunk = null;
				throw error;
			});
	}

	return chunk;
}

const PaneCanvas = lazy(() => loadPreviewEditor().then((module) => ({ default: module.PaneCanvas })));
const CardCanvas = lazy(() => loadPreviewEditor().then((module) => ({ default: module.CardCanvas })));

/**
 * Shows `fallback` in place of children that failed to load or render.
 */
class PreviewBoundary extends Component {
	constructor(props) {
		super(props);
		this.state = { failed: false };
	}

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch(error) {
		// eslint-disable-next-line no-console
		console.warn('The preview could not be loaded.', error);
	}

	render() {
		return this.state.failed ? this.props.fallback : this.props.children;
	}
}

/**
 * Wrap a lazily loaded canvas in its fallback for both loading and failure.
 *
 * @param {object} props          Component props.
 * @param {object} props.fallback Element shown while loading and after a failure.
 * @param {object} props.children The canvas.
 * @returns {object} The wrapped canvas.
 */
const Lazy = ({ fallback, children }) => (
	<PreviewBoundary fallback={fallback}>
		<Suspense fallback={fallback}>{children}</Suspense>
	</PreviewBoundary>
);

/**
 * The split view's canvas.
 *
 * @param {object} props             Component props.
 * @param {object} props.post        The post record.
 * @param {object} [props.template]  Its template, if any.
 * @param {number} [props.minHeight] The least height to draw at.
 * @param {object} props.fallback    Shown while the editor loads.
 * @returns {object} The canvas.
 */
export const LazyPaneCanvas = ({ fallback, ...props }) => (
	<Lazy fallback={fallback}>
		<PaneCanvas {...props} />
	</Lazy>
);

/**
 * One grid card's live preview.
 *
 * @param {object}   props          Component props.
 * @param {string}   props.postType The list's post type.
 * @param {number}   props.postId   The item's id.
 * @param {Function} props.fallback Renders the card's plain media.
 * @returns {object} The canvas.
 */
export const LazyCardCanvas = ({ postType, postId, fallback }) => (
	<Lazy fallback={fallback()}>
		<CardCanvas postType={postType} postId={postId} fallback={fallback} />
	</Lazy>
);
