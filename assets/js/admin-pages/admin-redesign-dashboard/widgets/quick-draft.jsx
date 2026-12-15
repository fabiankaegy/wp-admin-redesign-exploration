/**
 * Quick Draft, rewritten: a title and a few paragraphs saved as a draft over `/wp/v2/posts`,
 * and the user's latest drafts under it. The text is saved as paragraph blocks, so the draft
 * opens in the editor as blocks rather than one Classic block.
 */

import { useRef, useState } from '@wordpress/element';
import { Button, TextControl, TextareaControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { addQueryArgs } from '@wordpress/url';
import { escapeHTML } from '@wordpress/escape-html';
import apiFetch from '@wordpress/api-fetch';

import useNotices from '../../../admin-shared/use-notices';
import { CONFIG, list, relativeDate } from '../shared';

/**
 * Paragraph blocks from plain text: one per blank-line-separated chunk, line breaks kept.
 *
 * @param {string} text Text as typed.
 * @returns {string} Serialized blocks.
 */
const toBlocks = (text) =>
	text
		.split(/\n\s*\n/)
		.map((chunk) => chunk.trim())
		.filter(Boolean)
		.map((chunk) => `<!-- wp:paragraph -->\n<p>${escapeHTML(chunk).replace(/\n/g, '<br>')}</p>\n<!-- /wp:paragraph -->`)
		.join('\n\n');

const editUrl = (id) => addQueryArgs('post.php', { post: id, action: 'edit' });

const QuickDraftWidget = () => {
	const quickDraft = CONFIG.quickDraft ?? {};
	const [title, setTitle] = useState('');
	const [content, setContent] = useState('');
	const [isSaving, setIsSaving] = useState(false);
	const [drafts, setDrafts] = useState(() => list(quickDraft.drafts));
	const titleRef = useRef(null);
	const { notifySuccess, notifyError } = useNotices();

	const canSave = (title.trim() || content.trim()) && !isSaving;

	const save = async (event) => {
		event.preventDefault();
		if (!canSave) {
			return;
		}

		setIsSaving(true);
		try {
			const post = await apiFetch({
				path: '/wp/v2/posts',
				method: 'POST',
				data: { title, content: toBlocks(content), status: 'draft' },
			});

			setDrafts((current) =>
				[
					{
						id: post.id,
						title: post.title?.raw ?? title,
						url: editUrl(post.id),
						date: new Date().toISOString(),
						excerpt: content.trim().split(/\s+/).slice(0, 10).join(' '),
					},
					...current,
				].slice(0, 3),
			);
			setTitle('');
			setContent('');
			titleRef.current?.focus();
			notifySuccess(__('Draft saved.', 'admin-redesign-exploration'), {
				actions: [{ label: __('Edit draft', 'admin-redesign-exploration'), url: editUrl(post.id) }],
			});
		} catch (error) {
			notifyError(error?.message || __('The draft could not be saved.', 'admin-redesign-exploration'));
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<div className="admin-redesign-dashboard-quick-draft">
			<form className="admin-redesign-dashboard-quick-draft__form" onSubmit={save}>
				<TextControl
					ref={titleRef}
					__next40pxDefaultSize
					label={__('Title', 'admin-redesign-exploration')}
					value={title}
					onChange={setTitle}
					autoComplete="off"
				/>
				<TextareaControl
					label={__('Content', 'admin-redesign-exploration')}
					placeholder={__('What’s on your mind?', 'admin-redesign-exploration')}
					value={content}
					onChange={setContent}
					rows={4}
					onKeyDown={(event) => {
						if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
							save(event);
						}
					}}
				/>
				<div>
					<Button
						type="submit"
						variant="secondary"
						isBusy={isSaving}
						disabled={!canSave}
						accessibleWhenDisabled
						__next40pxDefaultSize
					>
						{__('Save Draft', 'admin-redesign-exploration')}
					</Button>
				</div>
			</form>

			{drafts.length > 0 && (
				<div className="admin-redesign-dashboard-quick-draft__drafts">
					<h3 className="admin-redesign-dashboard-subheading">
						{__('Your recent drafts', 'admin-redesign-exploration')}
						{(quickDraft.hasMore || drafts.length >= 3) && (
							<a href={quickDraft.allUrl}>{__('View all', 'admin-redesign-exploration')}</a>
						)}
					</h3>
					<ul className="admin-redesign-dashboard-rows">
						{drafts.map((draft) => (
							<li key={draft.id} className="admin-redesign-dashboard-draft">
								<div className="admin-redesign-dashboard-draft__line">
									<a className="admin-redesign-dashboard-row__title" href={draft.url}>
										{draft.title || __('(no title)', 'admin-redesign-exploration')}
									</a>
									<time className="admin-redesign-dashboard-row__meta" dateTime={draft.date}>
										{relativeDate(draft.date)}
									</time>
								</div>
								{!!draft.excerpt && <p className="admin-redesign-dashboard-draft__excerpt">{draft.excerpt}</p>}
							</li>
						))}
					</ul>
				</div>
			)}
		</div>
	);
};

export default QuickDraftWidget;
