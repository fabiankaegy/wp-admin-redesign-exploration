/**
 * The upload status button: how many files are on their way, and a list of them on request.
 *
 * The grid already shows a tile per upload, but only on the first page and only while it is in
 * view. This is the part that is always on screen. It opens by itself when a file fails, because a
 * failure nobody was shown is a file somebody believes they uploaded.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, Dropdown, Spinner } from '@wordpress/components';
import { useEffect, useRef, useState } from '@wordpress/element';
import { Icon, caution, check, closeSmall, rotateRight as retryIcon } from '@wordpress/icons';

import { formatNumber } from '../../admin-shared/format-number';

/**
 * @param {object}   props           Component props.
 * @param {Array}    props.uploads   The uploads.
 * @param {Function} props.onDismiss Called with an upload's id to drop it from the list, which
 * cancels it if it is still uploading.
 * @param {Function} props.onRetry   Called with a failed upload's id to send it again.
 * @returns {object|null} The button, or nothing when there is nothing to report.
 */
export default function UploadStatus({ uploads, onDismiss, onRetry }) {
	const [isOpen, setIsOpen] = useState(false);
	const failed = uploads.filter((upload) => upload.status === 'error');
	const active = uploads.filter((upload) => upload.status === 'uploading');

	// Open on a NEW failure only, so closing the list while one is showing stays closed.
	const seenFailures = useRef(0);
	useEffect(() => {
		if (failed.length > seenFailures.current) {
			setIsOpen(true);
		}
		seenFailures.current = failed.length;
	}, [failed.length]);

	// With nothing left to report the button goes away; the next upload starts with its list
	// closed rather than inheriting "open" from the last one.
	const isIdle = !active.length && !failed.length;
	useEffect(() => {
		if (isIdle) {
			setIsOpen(false);
		}
	}, [isIdle]);

	if (isIdle) {
		return null;
	}

	const label = active.length
		? sprintf(
				/* translators: %s: number of files. */
				_n('Uploading %s file…', 'Uploading %s files…', active.length, 'admin-redesign-exploration'),
				formatNumber(active.length),
			)
		: sprintf(
				/* translators: %s: number of files. */
				_n('%s upload failed', '%s uploads failed', failed.length, 'admin-redesign-exploration'),
				formatNumber(failed.length),
			);

	return (
		<Dropdown
			open={isOpen}
			onToggle={setIsOpen}
			popoverProps={{ placement: 'bottom-end' }}
			renderToggle={({ onToggle }) => (
				<Button
					className="admin-redesign-media__upload-toggle"
					variant="tertiary"
					onClick={onToggle}
					aria-expanded={isOpen}
				>
					{active.length ? <Spinner /> : <Icon icon={caution} />}
					<span aria-live="polite">{label}</span>
				</Button>
			)}
			renderContent={() => (
				<ul className="admin-redesign-media__upload-list">
					{uploads.map((upload) => (
						<li key={upload.id} data-status={upload.status}>
							{upload.status === 'uploading' && <Spinner />}
							{upload.status === 'done' && <Icon icon={check} />}
							{upload.status === 'error' && <Icon icon={caution} />}
							<span className="admin-redesign-media__upload-list-name">
								<span dir="auto">{upload.name}</span>
								{upload.status === 'error' && <small>{upload.error}</small>}
							</span>
							{upload.status === 'error' && (
								<Button
									size="small"
									icon={retryIcon}
									label={__('Try again', 'admin-redesign-exploration')}
									onClick={() => onRetry(upload.id)}
								/>
							)}
							{upload.status !== 'done' && (
								<Button
									size="small"
									icon={closeSmall}
									label={
										upload.status === 'uploading'
											? __('Cancel upload', 'admin-redesign-exploration')
											: __('Dismiss', 'admin-redesign-exploration')
									}
									onClick={() => onDismiss(upload.id)}
								/>
							)}
						</li>
					))}
				</ul>
			)}
		/>
	);
}
