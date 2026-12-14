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
import { getBlockBindingsSource, registerBlockBindingsSource } from '@wordpress/blocks';
import { store as coreStore, useEntityBlockEditor, useEntityRecord } from '@wordpress/core-data';

import { getPreviewSettings, Placeholder } from './preview-shared';

/*
 * Post Date reads its date through a block binding (`core/post-data`), and with no source by that
 * name it falls back to `new Date()`: every date in the canvas, the related posts' "a second ago"
 * included, would read now. The editor's sources are registered by the post and site editors'
 * own bootstraps through a private API, so on this screen nobody registers them. This is that
 * source's read half — a preview never writes — keyed on the same block context.
 */
if (!getBlockBindingsSource('core/post-data')) {
	registerBlockBindingsSource({
		name: 'core/post-data',
		label: __('Post Data', 'admin-redesign-exploration'),
		getValues: ({ select, context, bindings }) => {
			const record = select(coreStore).getEditedEntityRecord('postType', context?.postType, context?.postId);

			return Object.fromEntries(
				Object.entries(bindings).map(([attribute, { args }]) => [attribute, record?.[args?.field]]),
			);
		},
	});
}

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
 * @param {object} props             Component props.
 * @param {object} props.post        The post record.
 * @param {object} [props.template]  The `wp_template` record rendering it, if any.
 * @param {number} [props.minHeight] The least height to draw at, in the pane's pixels.
 * @returns {object} The canvas.
 */
const PreviewBlocks = ({ post, template, minHeight }) => {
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
			<BlockPreview blocks={blocks} minHeight={minHeight} />
		</BlockPreview.Async>
	);
};

/**
 * The split view's canvas, editor included.
 *
 * @param {object} props             Component props.
 * @param {object} props.post        The post record.
 * @param {object} [props.template]  The `wp_template` record rendering it, if any.
 * @param {number} [props.minHeight] The least height to draw at, in the pane's pixels.
 * @returns {object} The canvas.
 */
export const PaneCanvas = ({ post, template, minHeight }) => (
	<EditorProvider post={post} settings={getPreviewSettings()} __unstableTemplate={template}>
		<PreviewBlocks post={post} template={template} minHeight={minHeight} />
	</EditorProvider>
);

/**
 * One grid card's own content blocks, once its record has resolved.
 *
 * The post type is a prop rather than read from `./config`: this chunk is shared by every list on
 * the page (the app shell shows one after another), and the config belongs to one of them.
 *
 * @param {object}   props          Component props.
 * @param {string}   props.postType The list's post type.
 * @param {number}   props.postId   The item's id.
 * @param {Function} props.fallback Renders the card's plain media while resolving, or when there
 * is nothing to draw.
 * @returns {object} The canvas, or the fallback.
 */
export const CardCanvas = ({ postType, postId, fallback }) => {
	const { editedRecord, hasResolved } = useEntityRecord('postType', postType, postId);
	const [blocks] = useEntityBlockEditor('postType', postType, { id: postId });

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
