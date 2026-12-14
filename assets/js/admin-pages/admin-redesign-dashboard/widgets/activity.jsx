/**
 * Activity, rewritten: publishing soon, recently published, and recent comments with
 * everything core's widget can do to one: approve or unapprove, reply in place, edit, spam,
 * trash, view, and whatever row actions plugins add. Moderation runs through core's own
 * `dim-comment` and `delete-comment` actions, so the hooks they fire still fire, and Spam and
 * Trash can be undone from the snackbar the way core's undo row offers.
 */

import { createInterpolateElement, useRef, useState } from '@wordpress/element';
import { Button, TextareaControl } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { addQueryArgs } from '@wordpress/url';
import apiFetch from '@wordpress/api-fetch';

import { formatNumber } from '../../../admin-shared/format-number';
import useNotices from '../../../admin-shared/use-notices';
import { CONFIG, Empty, list, moderate, relativeDate } from '../shared';

const PostList = ({ title, posts }) => (
	<div className="admin-redesign-dashboard-activity__block">
		<h3 className="admin-redesign-dashboard-subheading">{title}</h3>
		<ul className="admin-redesign-dashboard-rows">
			{posts.map((post) => (
				<li key={post.id} className="admin-redesign-dashboard-row">
					<time className="admin-redesign-dashboard-row__meta" dateTime={post.date}>
						{relativeDate(post.date)}
					</time>
					<a className="admin-redesign-dashboard-row__title" href={post.url}>
						{post.title || __('(no title)', 'admin-redesign-exploration')}
					</a>
				</li>
			))}
		</ul>
	</div>
);

/** The byline core writes for each comment type. */
const byline = (comment) => {
	const title = comment.postTitle || __('(no title)', 'admin-redesign-exploration');
	let format;
	if (comment.type === 'pingback') {
		/* translators: 1: pingback source, 2: post title. */
		format = __('Pingback from <author>%1$s</author> on <post>%2$s</post>', 'admin-redesign-exploration');
	} else if (comment.type === 'trackback') {
		/* translators: 1: trackback source, 2: post title. */
		format = __('Trackback from <author>%1$s</author> on <post>%2$s</post>', 'admin-redesign-exploration');
	} else {
		/* translators: 1: comment author, 2: post title. */
		format = __('<author>%1$s</author> on <post>%2$s</post>', 'admin-redesign-exploration');
	}
	return createInterpolateElement(sprintf(format, comment.author, title), {
		author: <strong />,
		post: <a href={comment.postUrl} />,
	});
};

const ReplyForm = ({ comment, onReplied, onCancel }) => {
	const [text, setText] = useState('');
	const [isSaving, setIsSaving] = useState(false);
	const { notifyError } = useNotices();
	const isPending = comment.status === 'hold';

	const submit = async (event) => {
		event.preventDefault();
		if (!text.trim() || isSaving) {
			return;
		}
		setIsSaving(true);
		try {
			// Core approves a pending comment when it is answered.
			if (isPending) {
				await moderate({ action: 'dim-comment', id: comment.id, new: 'approved', _ajax_nonce: comment.nonces.approve });
			}
			const reply = await apiFetch({
				path: '/wp/v2/comments',
				method: 'POST',
				data: { post: comment.postId, parent: comment.id, content: text },
			});
			onReplied(reply, isPending);
		} catch (error) {
			notifyError(error?.message || __('The reply could not be saved.', 'admin-redesign-exploration'));
			setIsSaving(false);
		}
	};

	return (
		<form className="admin-redesign-dashboard-reply" onSubmit={submit}>
			<TextareaControl
				label={sprintf(
					/* translators: %s: comment author. */
					__('Reply to %s', 'admin-redesign-exploration'),
					comment.author,
				)}
				value={text}
				onChange={setText}
				rows={3}
				// The form opens because someone asked to reply: focus belongs in it.
				// eslint-disable-next-line jsx-a11y/no-autofocus
				autoFocus
				onKeyDown={(event) => {
					if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
						submit(event);
					} else if (event.key === 'Escape') {
						onCancel();
					}
				}}
			/>
			<div className="admin-redesign-dashboard-reply__actions">
				<Button type="submit" variant="primary" size="compact" isBusy={isSaving} disabled={!text.trim() || isSaving} accessibleWhenDisabled>
					{isPending ? __('Approve and Reply', 'admin-redesign-exploration') : __('Reply', 'admin-redesign-exploration')}
				</Button>
				<Button variant="tertiary" size="compact" onClick={onCancel}>
					{__('Cancel', 'admin-redesign-exploration')}
				</Button>
			</div>
		</form>
	);
};

const Comment = ({ comment, canModerate, onModerate, onReplied }) => {
	const [busy, setBusy] = useState('');
	const [isReplying, setIsReplying] = useState(false);
	const replyButton = useRef(null);
	const isPending = comment.status === 'hold';
	const canAct = canModerate && comment.canEdit && comment.nonces;

	const run = async (action) => {
		setBusy(action);
		await onModerate(comment, action);
		setBusy('');
	};

	return (
		<li className={`admin-redesign-dashboard-comment${isPending ? ' is-pending' : ''}${isReplying ? ' is-replying' : ''}`}>
			<img className="admin-redesign-dashboard-comment__avatar" src={comment.avatar} alt="" width="32" height="32" loading="lazy" />
			<div className="admin-redesign-dashboard-comment__main">
				<p className="admin-redesign-dashboard-comment__byline">
					{byline(comment)}
					{isPending && <span className="admin-redesign-dashboard-pill">{__('Pending', 'admin-redesign-exploration')}</span>}
				</p>
				<p className="admin-redesign-dashboard-comment__excerpt">{comment.excerpt}</p>
				{canAct && !isReplying && (
					<div className="admin-redesign-dashboard-comment__actions">
						<Button size="small" variant="tertiary" isBusy={busy === 'approve' || busy === 'unapprove'} disabled={!!busy} onClick={() => run(isPending ? 'approve' : 'unapprove')}>
							{isPending ? __('Approve', 'admin-redesign-exploration') : __('Unapprove', 'admin-redesign-exploration')}
						</Button>
						<Button ref={replyButton} size="small" variant="tertiary" disabled={!!busy} onClick={() => setIsReplying(true)}>
							{__('Reply', 'admin-redesign-exploration')}
						</Button>
						<Button size="small" variant="tertiary" href={comment.editUrl}>
							{__('Edit', 'admin-redesign-exploration')}
						</Button>
						<Button size="small" variant="tertiary" isBusy={busy === 'spam'} disabled={!!busy} onClick={() => run('spam')}>
							{__('Spam', 'admin-redesign-exploration')}
						</Button>
						<Button size="small" variant="tertiary" isDestructive isBusy={busy === 'trash'} disabled={!!busy} onClick={() => run('trash')}>
							{__('Trash', 'admin-redesign-exploration')}
						</Button>
						<Button size="small" variant="tertiary" href={comment.link}>
							{__('View', 'admin-redesign-exploration')}
						</Button>
						{list(comment.extraActions).map((html) => (
							// A plugin's own action link, printed as core prints row actions.
							// eslint-disable-next-line react/no-danger
							<span key={html} className="admin-redesign-dashboard-comment__extra" dangerouslySetInnerHTML={{ __html: html }} />
						))}
					</div>
				)}
				{isReplying && (
					<ReplyForm
						comment={comment}
						onCancel={() => {
							setIsReplying(false);
							window.requestAnimationFrame(() => replyButton.current?.focus());
						}}
						onReplied={(reply, approved) => {
							setIsReplying(false);
							onReplied(comment, reply, approved);
						}}
					/>
				)}
			</div>
		</li>
	);
};

/** What each action changes in the counts, and how it is undone. */
const EFFECTS = {
	approve: { field: { new: 'approved' }, done: __('Comment approved.', 'admin-redesign-exploration') },
	unapprove: { field: { new: 'unapproved' }, done: __('Comment unapproved.', 'admin-redesign-exploration') },
	spam: { field: { spam: '1' }, undo: { unspam: '1' }, to: 'spam', done: __('Comment marked as spam.', 'admin-redesign-exploration') },
	trash: { field: { trash: '1' }, undo: { untrash: '1' }, to: 'trash', done: __('Comment moved to the Trash.', 'admin-redesign-exploration') },
};

/** The views core lists under its comments, with their counts. */
const CountLinks = ({ counts }) => {
	const base = CONFIG.activity?.commentsUrl;
	const views = [
		['all', __('All', 'admin-redesign-exploration'), {}],
		['mine', __('Mine', 'admin-redesign-exploration'), { comment_status: 'mine', user_id: CONFIG.activity?.userId }],
		['moderated', __('Pending', 'admin-redesign-exploration'), { comment_status: 'moderated' }],
		['approved', __('Approved', 'admin-redesign-exploration'), { comment_status: 'approved' }],
		['spam', __('Spam', 'admin-redesign-exploration'), { comment_status: 'spam' }],
		['trash', __('Trash', 'admin-redesign-exploration'), { comment_status: 'trash' }],
	];

	return (
		<ul className="admin-redesign-dashboard-counts">
			{views.map(([key, label, args]) => (
				<li key={key}>
					<a href={addQueryArgs(base, args)}>
						{label} <span className="admin-redesign-dashboard-counts__number">{formatNumber(counts[key] ?? 0)}</span>
					</a>
				</li>
			))}
		</ul>
	);
};

const ActivityWidget = () => {
	const activity = CONFIG.activity ?? {};
	const [comments, setComments] = useState(() => list(activity.comments));
	const [counts, setCounts] = useState(() => activity.counts ?? {});
	const { notifySuccess, notifyError } = useNotices();
	const future = list(activity.future);
	const recent = list(activity.recent);

	const adjust = (changes) =>
		setCounts((current) => {
			const next = { ...current };
			Object.entries(changes).forEach(([key, delta]) => {
				next[key] = Math.max(0, (next[key] ?? 0) + delta);
			});
			return next;
		});

	const statusKey = (comment) => (comment.status === 'hold' ? 'moderated' : 'approved');

	const onModerate = async (comment, action) => {
		const effect = EFFECTS[action];
		const isDim = action === 'approve' || action === 'unapprove';
		const index = comments.findIndex((item) => item.id === comment.id);

		try {
			await moderate({
				action: isDim ? 'dim-comment' : 'delete-comment',
				id: comment.id,
				_ajax_nonce: isDim ? comment.nonces.approve : comment.nonces.delete,
				...effect.field,
			});
		} catch (error) {
			notifyError(error.message);
			return;
		}

		if (isDim) {
			const status = action === 'approve' ? 'approved' : 'hold';
			setComments((current) => current.map((item) => (item.id === comment.id ? { ...item, status } : item)));
			adjust(action === 'approve' ? { moderated: -1, approved: 1 } : { moderated: 1, approved: -1 });
			notifySuccess(effect.done);
			return;
		}

		const from = statusKey(comment);
		setComments((current) => current.filter((item) => item.id !== comment.id));
		adjust({ [from]: -1, [effect.to]: 1, all: -1 });

		notifySuccess(effect.done, {
			actions: [
				{
					label: __('Undo', 'admin-redesign-exploration'),
					onClick: async () => {
						try {
							await moderate({ action: 'delete-comment', id: comment.id, _ajax_nonce: comment.nonces.delete, ...effect.undo });
							setComments((current) => {
								const next = [...current];
								next.splice(Math.min(index, next.length), 0, comment);
								return next;
							});
							adjust({ [from]: 1, [effect.to]: -1, all: 1 });
						} catch (error) {
							notifyError(error.message);
						}
					},
				},
			],
		});
	};

	const onReplied = (parent, reply, approved) => {
		setComments((current) => [
			{
				id: reply.id,
				author: reply.author_name,
				avatar: reply.author_avatar_urls?.['48'] ?? '',
				excerpt: (reply.content?.raw ?? '').slice(0, 200),
				type: 'comment',
				status: reply.status === 'approved' ? 'approved' : 'hold',
				postId: parent.postId,
				postTitle: parent.postTitle,
				postUrl: parent.postUrl,
				link: reply.link,
				canEdit: false,
			},
			...current.map((item) => (approved && item.id === parent.id ? { ...item, status: 'approved' } : item)),
		]);
		const replyKey = reply.status === 'approved' ? 'approved' : 'moderated';
		const changes = { all: 1, mine: 1, approved: 0, moderated: 0 };
		changes[replyKey] += 1;
		if (approved) {
			changes.moderated -= 1;
			changes.approved += 1;
		}
		adjust(changes);
		notifySuccess(__('Reply posted.', 'admin-redesign-exploration'), {
			actions: [{ label: __('View', 'admin-redesign-exploration'), url: reply.link }],
		});
	};

	if (!future.length && !recent.length && !comments.length) {
		return <Empty>{__('No activity yet!', 'admin-redesign-exploration')}</Empty>;
	}

	return (
		<div className="admin-redesign-dashboard-activity">
			{future.length > 0 && <PostList title={__('Publishing soon', 'admin-redesign-exploration')} posts={future} />}
			{recent.length > 0 && <PostList title={__('Recently published', 'admin-redesign-exploration')} posts={recent} />}
			{comments.length > 0 && (
				<div className="admin-redesign-dashboard-activity__block">
					<h3 className="admin-redesign-dashboard-subheading">{__('Recent comments', 'admin-redesign-exploration')}</h3>
					<ul className="admin-redesign-dashboard-comments">
						{comments.map((comment) => (
							<Comment
								key={comment.id}
								comment={comment}
								canModerate={activity.canModerate}
								onModerate={onModerate}
								onReplied={onReplied}
							/>
						))}
					</ul>
					{activity.canModerate && <CountLinks counts={counts} />}
				</div>
			)}
		</div>
	);
};

export default ActivityWidget;
