/**
 * Activity, rewritten: publishing soon, recently published, and recent comments with the
 * moderation actions core's widget has, over `/wp/v2/comments` instead of admin-ajax.
 */

import { createInterpolateElement, useState } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

import { formatNumber } from '../../../admin-shared/format-number';
import useNotices from '../../../admin-shared/use-notices';
import { CONFIG, Empty, list, relativeDate } from '../shared';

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

/** The REST status each action sets, and what the snackbar says. */
const ACTIONS = {
	approve: { status: 'approved', done: __('Comment approved.', 'admin-redesign-exploration') },
	unapprove: { status: 'hold', done: __('Comment unapproved.', 'admin-redesign-exploration') },
	spam: { status: 'spam', done: __('Comment marked as spam.', 'admin-redesign-exploration') },
	trash: { done: __('Comment moved to the Trash.', 'admin-redesign-exploration') },
};

const Comment = ({ comment, canModerate, onChange }) => {
	const [busy, setBusy] = useState('');
	const { notifySuccess, notifyError } = useNotices();
	const isPending = comment.status === 'hold';

	const run = async (action) => {
		setBusy(action);
		try {
			if (action === 'trash') {
				await apiFetch({ path: `/wp/v2/comments/${comment.id}`, method: 'DELETE' });
			} else {
				await apiFetch({ path: `/wp/v2/comments/${comment.id}`, method: 'POST', data: { status: ACTIONS[action].status } });
			}
			onChange(comment.id, action);
			notifySuccess(ACTIONS[action].done);
		} catch (error) {
			notifyError(error?.message || __('The comment could not be changed.', 'admin-redesign-exploration'));
		} finally {
			setBusy('');
		}
	};

	return (
		<li className={`admin-redesign-dashboard-comment${isPending ? ' is-pending' : ''}`}>
			<img className="admin-redesign-dashboard-comment__avatar" src={comment.avatar} alt="" width="32" height="32" loading="lazy" />
			<div className="admin-redesign-dashboard-comment__main">
				<p className="admin-redesign-dashboard-comment__byline">
					{createInterpolateElement(
						sprintf(
							/* translators: 1: comment author, 2: post title. */
							__('<author>%1$s</author> on <post>%2$s</post>', 'admin-redesign-exploration'),
							comment.author,
							comment.postTitle || __('(no title)', 'admin-redesign-exploration'),
						),
						{ author: <strong />, post: <a href={comment.postUrl} /> },
					)}
					{isPending && <span className="admin-redesign-dashboard-pill">{__('Pending', 'admin-redesign-exploration')}</span>}
				</p>
				<p className="admin-redesign-dashboard-comment__excerpt">{comment.excerpt}</p>
				{canModerate && comment.canEdit && (
					<div className="admin-redesign-dashboard-comment__actions">
						{isPending ? (
							<Button size="small" variant="tertiary" isBusy={busy === 'approve'} disabled={!!busy} onClick={() => run('approve')}>
								{__('Approve', 'admin-redesign-exploration')}
							</Button>
						) : (
							<Button size="small" variant="tertiary" isBusy={busy === 'unapprove'} disabled={!!busy} onClick={() => run('unapprove')}>
								{__('Unapprove', 'admin-redesign-exploration')}
							</Button>
						)}
						<Button size="small" variant="tertiary" href={comment.editUrl}>
							{__('Edit', 'admin-redesign-exploration')}
						</Button>
						<Button size="small" variant="tertiary" isBusy={busy === 'spam'} disabled={!!busy} onClick={() => run('spam')}>
							{__('Spam', 'admin-redesign-exploration')}
						</Button>
						<Button size="small" variant="tertiary" isDestructive isBusy={busy === 'trash'} disabled={!!busy} onClick={() => run('trash')}>
							{__('Trash', 'admin-redesign-exploration')}
						</Button>
					</div>
				)}
			</div>
		</li>
	);
};

const ActivityWidget = () => {
	const activity = CONFIG.activity ?? {};
	const [comments, setComments] = useState(() => list(activity.comments));
	const [pending, setPending] = useState(activity.pending ?? 0);
	const future = list(activity.future);
	const recent = list(activity.recent);

	const onChange = (id, action) => {
		const wasPending = comments.find((comment) => comment.id === id)?.status === 'hold';

		if (action === 'approve' || action === 'unapprove') {
			setComments((current) =>
				current.map((comment) => (comment.id === id ? { ...comment, status: action === 'approve' ? 'approved' : 'hold' } : comment)),
			);
			setPending((count) => count + (action === 'approve' ? -1 : 1));
			return;
		}

		setComments((current) => current.filter((comment) => comment.id !== id));
		if (wasPending) {
			setPending((count) => count - 1);
		}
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
							<Comment key={comment.id} comment={comment} canModerate={activity.canModerate} onChange={onChange} />
						))}
					</ul>
					<p className="admin-redesign-dashboard-links">
						<a href={activity.commentsUrl}>{__('All comments', 'admin-redesign-exploration')}</a>
						{pending > 0 && (
							<a href={activity.pendingUrl}>
								{sprintf(
									/* translators: %s: number of comments. */
									_n('%s pending', '%s pending', pending, 'admin-redesign-exploration'),
									formatNumber(pending),
								)}
							</a>
						)}
					</p>
				</div>
			)}
		</div>
	);
};

export default ActivityWidget;
