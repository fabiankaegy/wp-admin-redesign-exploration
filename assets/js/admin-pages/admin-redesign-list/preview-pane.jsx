/**
 * The split view's preview canvas.
 *
 * The right-hand half of a `splitPreview` layout: the selected row rendered the way the Site
 * Editor renders a page — the post's blocks inside its block TEMPLATE, so the canvas shows the
 * header, footer and everything else the reader will see, not a bare content column.
 *
 * The composition is core's own, read out of WordPress 7.1's shipped
 * `editor/dataviews/fields/content-preview` (`PostPreviewView` / `PostPreviewContainer`) rather
 * than reinvented:
 *
 *   <EditorProvider post={record} settings={…} __unstableTemplate={template}>
 *       <BlockPreview.Async><BlockPreview blocks={templateBlocks ?? postBlocks} /></BlockPreview.Async>
 *   </EditorProvider>
 *
 * Two details in there carry the whole feature. The blocks rendered are the TEMPLATE's, not the
 * post's — and the `core/post-content` block inside that template renders this post's content
 * because `EditorProvider` put the post in context. And `BlockPreview.Async` is what keeps a
 * parse-and-render off the interaction that triggered it.
 *
 * The canvas is a link, not a picture: clicking anywhere in it opens the row in the block editor,
 * the way entering the Site Editor's canvas does. Core wraps its own preview in a
 * `div role="button" tabIndex={0}` with Enter/Space handling (see `TemplateActionsPanelContent`);
 * this uses a real anchor instead, because the destination is a real URL and an anchor gets
 * middle-click, modifier-click and the browser's own focus handling for free.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useMemo, useRef } from '@wordpress/element';
import { Spinner } from '@wordpress/components';
import { EditorProvider } from '@wordpress/editor';
import { BlockPreview } from '@wordpress/block-editor';
import { useEntityBlockEditor, useEntityRecord } from '@wordpress/core-data';

import { CONFIG } from './config';
import { renderedTitle } from './fields';
import useTemplateId from './use-template-id';
import { PREVIEW_SETTINGS, Placeholder } from './preview-shared';

/**
 * How long a selection has to settle before the canvas re-renders.
 *
 * Arrowing down a list of fifty rows should not parse and render fifty documents. 150ms is below
 * the threshold where a deliberate click feels delayed and well above a key-repeat interval.
 */
const SELECTION_DEBOUNCE_MS = 150;

/**
 * The canvas itself: the template's blocks when there is a template, the post's own otherwise.
 *
 * Both hooks are called unconditionally with a possibly-undefined id, which is what core's own
 * `PostPreviewContainer` does — `useEntityBlockEditor` tolerates it and returns an empty list.
 *
 * @param {object} props            Component props.
 * @param {object} props.post       The post record.
 * @param {object} [props.template] The `wp_template` record rendering it, if any.
 * @returns {object} The canvas.
 */
const PreviewCanvas = ({ post, template }) => {
	const [postBlocks] = useEntityBlockEditor('postType', post.type, { id: post.id });
	const [templateBlocks] = useEntityBlockEditor('postType', template?.type, {
		id: template?.id,
	});

	const blocks = template && templateBlocks?.length ? templateBlocks : postBlocks;

	if (!blocks?.length) {
		return <Placeholder>{__('This item has no content to preview.', 'admin-redesign-exploration')}</Placeholder>;
	}

	return (
		<BlockPreview.Async>
			<BlockPreview blocks={blocks} />
		</BlockPreview.Async>
	);
};

/**
 * Preview canvas for one row.
 *
 * @param {object} props        Component props.
 * @param {object} [props.item] The selected row, if there is one.
 * @returns {object} The pane.
 */
const PreviewPane = ({ item }) => {
	const [settledId, setSettledId] = useState(() => item?.id);

	/*
	 * The debounce is on the ID, not the record: holding the down arrow changes the selection
	 * several times a second, and each change would otherwise mount a fresh EditorProvider and
	 * parse a document that is about to be replaced.
	 */
	const lastChangeAt = useRef(0);

	useEffect(() => {
		if (item?.id === settledId) {
			return undefined;
		}

		/*
		 * Leading edge: a change after a quiet spell renders at once, so a single click never waits.
		 * Only changes that arrive inside the window of the previous one — a run — are debounced.
		 */
		const now = performance.now();
		const isInRun = now - lastChangeAt.current < SELECTION_DEBOUNCE_MS;
		lastChangeAt.current = now;

		if (!isInRun) {
			setSettledId(item?.id);
			return undefined;
		}

		const timer = setTimeout(() => setSettledId(item?.id), SELECTION_DEBOUNCE_MS);

		return () => clearTimeout(timer);
	}, [item?.id, settledId]);

	// The row the canvas is currently drawing, which lags the list by the debounce interval.
	const settledItem = item?.id === settledId ? item : undefined;

	const { editedRecord, hasResolved } = useEntityRecord(
		'postType',
		CONFIG.postType,
		settledId ?? 0,
	);
	const template = useTemplateId(settledId);

	// `EditorProvider` wants a post object. Core-data hands back a stable reference per record,
	// so this only has to reject the empty one it returns while resolving.
	const post = useMemo(() => (editedRecord?.id ? editedRecord : null), [editedRecord]);

	// The canvas scrolls and outlives the selection, so a new row starts back at its top.
	const canvasRef = useRef(null);

	useEffect(() => {
		canvasRef.current?.scrollTo({ top: 0 });
	}, [settledId]);

	if (!settledId) {
		return (
			<div className="admin-redesign__preview">
				<Placeholder>{__('Select an item to preview it.', 'admin-redesign-exploration')}</Placeholder>
			</div>
		);
	}

	const title = renderedTitle(settledItem ?? item) || __('(no title)', 'admin-redesign-exploration');
	const editUrl = (settledItem ?? item)?.editUrl;

	return (
		<div className="admin-redesign__preview">
			<div className="admin-redesign__preview-canvas" ref={canvasRef}>
				{/*
				 * The canvas is the scroller; this is the document inside it. The overlay link
				 * is positioned against the document rather than the canvas, so it covers the
				 * whole page and scrolls with it instead of stopping at the first screenful.
				 */}
				<div className="admin-redesign__preview-document">
					{!hasResolved || !post ? (
						<div className="admin-redesign__preview-loading" aria-hidden="true">
							<Spinner />
						</div>
					) : (
						<EditorProvider
							post={post}
							settings={PREVIEW_SETTINGS}
							__unstableTemplate={template}
						>
							<PreviewCanvas post={post} template={template} />
						</EditorProvider>
					)}

					{/*
					 * The whole canvas is the click target. BlockPreview's contents are inert
					 * (`Disabled`), so an overlay owns every pointer event without competing with
					 * anything underneath — and a plain full-page navigation to post.php is what
					 * "enter the editor" means here, so the router stays out of it.
					 */}
					{!!editUrl && (
						<a
							className="admin-redesign__preview-enter"
							href={editUrl}
							aria-label={sprintf(
								/* translators: %s: item title. */
								__('Edit “%s”', 'admin-redesign-exploration'),
								title,
							)}
						>
							<span className="admin-redesign__preview-enter-label">
								{__('Edit', 'admin-redesign-exploration')}
							</span>
						</a>
					)}
				</div>
			</div>
		</div>
	);
};

export default PreviewPane;
