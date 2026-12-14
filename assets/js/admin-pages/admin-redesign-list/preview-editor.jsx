/**
 * Every part of the list that renders or parses blocks, in one chunk the page imports on demand.
 *
 * A list that opens on the table does not load the block library or the canvas's settings
 * (`ListScreen::init_page()`), so this file is only imported through `lazy-preview.jsx`, after
 * `ensureEditorStack()` has put them there.
 *
 * Parsing is the reason it all lives here: `useEntityBlockEditor()` parses with whatever block
 * types are registered, and core's are registered by `wp-block-library`. Parsed on a page
 * without it, a post would come back as no blocks, and core-data would keep that.
 */

import { __ } from '@wordpress/i18n';
import { useMemo } from '@wordpress/element';
import { EditorProvider } from '@wordpress/editor';
import { BlockPreview } from '@wordpress/block-editor';
import { useEntityBlockEditor, useEntityRecord } from '@wordpress/core-data';

import { CONFIG } from './config';
import { getPreviewSettings, Placeholder } from './preview-shared';

/**
 * The width `BlockPreview` renders a card's blocks at before scaling the result down to the card:
 * the split view's idea, at a size that suits a template-free content column.
 */
const CARD_VIEWPORT_WIDTH = 1200;

/**
 * The split view's canvas: the template's blocks when there is a template, the post's own
 * otherwise, inside an `EditorProvider` that puts the post in context for `core/post-content`.
 *
 * Both hooks are called unconditionally with a possibly-undefined id, which is what core's own
 * `PostPreviewContainer` does: `useEntityBlockEditor` tolerates it and returns an empty list.
 *
 * @param {object} props            Component props.
 * @param {object} props.post       The post record.
 * @param {object} [props.template] The `wp_template` record rendering it, if any.
 * @returns {object} The canvas.
 */
const PreviewBlocks = ({ post, template }) => {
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
 * The split view's canvas, editor included.
 *
 * @param {object} props            Component props.
 * @param {object} props.post       The post record.
 * @param {object} [props.template] The `wp_template` record rendering it, if any.
 * @returns {object} The canvas.
 */
export const PaneCanvas = ({ post, template }) => (
	<EditorProvider post={post} settings={getPreviewSettings()} __unstableTemplate={template}>
		<PreviewBlocks post={post} template={template} />
	</EditorProvider>
);

/**
 * One grid card's own content blocks, once its record has resolved.
 *
 * @param {object}   props          Component props.
 * @param {number}   props.postId   The item's id.
 * @param {Function} props.fallback Renders the card's plain media while resolving, or when there
 * is nothing to draw.
 * @returns {object} The canvas, or the fallback.
 */
export const CardCanvas = ({ postId, fallback }) => {
	const { editedRecord, hasResolved } = useEntityRecord('postType', CONFIG.postType, postId);
	const [blocks] = useEntityBlockEditor('postType', CONFIG.postType, { id: postId });

	// `EditorProvider` wants a post object; core-data hands back a stable reference per record,
	// so this only has to reject the empty one it returns while resolving.
	const post = useMemo(() => (editedRecord?.id ? editedRecord : null), [editedRecord]);

	if (!hasResolved || !post || !blocks?.length) {
		return fallback();
	}

	return (
		<EditorProvider post={post} settings={getPreviewSettings()}>
			<BlockPreview.Async>
				<BlockPreview blocks={blocks} viewportWidth={CARD_VIEWPORT_WIDTH} />
			</BlockPreview.Async>
		</EditorProvider>
	);
};
