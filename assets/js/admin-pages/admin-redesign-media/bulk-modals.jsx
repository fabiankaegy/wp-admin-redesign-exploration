/**
 * The modals behind the bulk "organise" actions: attach the selection to a post, and add it to
 * terms of a taxonomy registered on attachments.
 *
 * Both are one write per file through core's entity store, so the grid, the table and the details
 * panel show the result without a re-read, and a failure on one file does not undo the others.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import { Button, CheckboxControl, ComboboxControl, Flex, Spinner } from '@wordpress/components';
import { useDebounce } from '@wordpress/compose';
import { dispatch } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { useEffect, useState } from '@wordpress/element';
import { decodeEntities } from '@wordpress/html-entities';
import { addQueryArgs } from '@wordpress/url';

import { performBulk } from '../../admin-shared/confirm-modal';
import { formatNumber } from '../../admin-shared/format-number';

/**
 * Save one change to each file and report the outcome in one notice per outcome.
 *
 * @param {object}   options               Options.
 * @param {Array}    options.items         Attachments.
 * @param {Function} options.changesFor    Called with an attachment; returns the fields to write.
 * @param {Function} options.successFor    Called with the number that succeeded; returns the notice.
 * @param {Function} options.notifySuccess Success snackbar dispatcher.
 * @param {Function} options.notifyError   Error snackbar dispatcher.
 * @param {Function} [options.onRefresh]   Re-read the collection.
 * @returns {Promise<void>} Done.
 */
export async function saveEach({
	items,
	changesFor,
	successFor,
	notifySuccess,
	notifyError,
	onRefresh,
}) {
	const { succeeded, failed, firstError } = await performBulk(items, (item) =>
		dispatch(coreStore).saveEntityRecord(
			'postType',
			'attachment',
			{ id: item.id, ...changesFor(item) },
			{ throwOnError: true },
		),
	);

	if (succeeded) {
		notifySuccess(successFor(succeeded));
	}

	if (failed) {
		notifyError(
			firstError ||
				sprintf(
					/* translators: %s: number of files. */
					_n(
						'%s file could not be updated.',
						'%s files could not be updated.',
						failed,
						'admin-redesign-exploration',
					),
					formatNumber(failed),
				),
		);
	}

	// The embedded parent and the filtered lists are the server's to recompute.
	onRefresh?.();
}

/**
 * The buttons every modal here ends with.
 *
 * @param {object}   props              Component props.
 * @param {Function} props.onCancel     Close without writing.
 * @param {Function} props.onConfirm    Write.
 * @param {string}   props.confirmLabel Label of the confirming button.
 * @param {boolean}  props.isBusy       Whether the write is in flight.
 * @param {boolean}  props.isDisabled   Whether there is nothing to confirm yet.
 * @returns {object} The buttons.
 */
const ModalActions = ({ onCancel, onConfirm, confirmLabel, isBusy, isDisabled }) => (
	<Flex className="admin-redesign-screen__confirm-actions" justify="flex-end">
		<Button variant="tertiary" onClick={onCancel} disabled={isBusy}>
			{__('Cancel', 'admin-redesign-exploration')}
		</Button>
		<Button
			variant="primary"
			onClick={onConfirm}
			isBusy={isBusy}
			disabled={isBusy || isDisabled}
			accessibleWhenDisabled
		>
			{confirmLabel}
		</Button>
	</Flex>
);

/**
 * Pick a post or page and attach the selection to it.
 *
 * The search is core's own `/wp/v2/search`, so it finds whatever post types the site makes
 * searchable, and only posts the actor can see.
 *
 * @param {object} props DataViews' modal props, plus the notice dispatchers and `onRefresh`.
 * @returns {object} The modal body.
 */
export function AttachModal({
	items,
	closeModal,
	onActionPerformed,
	onRefresh,
	notifySuccess,
	notifyError,
}) {
	const [options, setOptions] = useState([]);
	const [postId, setPostId] = useState(null);
	const [isBusy, setIsBusy] = useState(false);

	const search = useDebounce((term) => {
		apiFetch({
			path: addQueryArgs('/wp/v2/search', { search: term, type: 'post', per_page: 20 }),
		})
			.then((results) =>
				setOptions(
					results.map(({ id, title }) => ({
						value: String(id),
						label:
							decodeEntities(title) || __('(no title)', 'admin-redesign-exploration'),
					})),
				),
			)
			.catch(() => setOptions([]));
	}, 250);

	// The most recent posts to start with, so the list is useful before a word is typed.
	useEffect(() => {
		search('');
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open.
	}, []);

	const onConfirm = async () => {
		setIsBusy(true);
		await saveEach({
			items,
			changesFor: () => ({ post: Number(postId) }),
			successFor: (count) =>
				sprintf(
					/* translators: %s: number of files. */
					_n('%s file attached.', '%s files attached.', count, 'admin-redesign-exploration'),
					formatNumber(count),
				),
			notifySuccess,
			notifyError,
			onRefresh,
		});
		onActionPerformed?.(items);
		closeModal?.();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			<ComboboxControl
				__next40pxDefaultSize
				__nextHasNoMarginBottom
				label={__('Post or page', 'admin-redesign-exploration')}
				help={sprintf(
					/* translators: %s: number of files. */
					_n(
						'%s file will be attached to it. A file is attached to one post at a time.',
						'%s files will be attached to it. A file is attached to one post at a time.',
						items.length,
						'admin-redesign-exploration',
					),
					formatNumber(items.length),
				)}
				options={options}
				value={postId}
				onChange={setPostId}
				onFilterValueChange={search}
			/>
			<ModalActions
				onCancel={closeModal}
				onConfirm={onConfirm}
				confirmLabel={__('Attach', 'admin-redesign-exploration')}
				isBusy={isBusy}
				isDisabled={!postId}
			/>
		</div>
	);
}

/**
 * Tick terms of one taxonomy and add the selection to them.
 *
 * Adds, never replaces: a file keeps the terms it already has. Taking a file out of a term is done
 * on the file, in the details panel, where what it is in can be seen.
 *
 * @param {object} props DataViews' modal props, plus `taxonomy`, the notice dispatchers and `onRefresh`.
 * @returns {object} The modal body.
 */
export function AddTermsModal({
	items,
	taxonomy,
	closeModal,
	onActionPerformed,
	onRefresh,
	notifySuccess,
	notifyError,
}) {
	const [terms, setTerms] = useState(null);
	const [chosen, setChosen] = useState([]);
	const [isBusy, setIsBusy] = useState(false);

	useEffect(() => {
		apiFetch({
			path: addQueryArgs(`/wp/v2/${taxonomy.restBase}`, {
				per_page: 100,
				orderby: 'name',
				_fields: 'id,name',
			}),
		})
			.then(setTerms)
			.catch(() => setTerms([]));
	}, [taxonomy.restBase]);

	const onConfirm = async () => {
		setIsBusy(true);
		await saveEach({
			items,
			changesFor: (item) => ({
				[taxonomy.restBase]: [...new Set([...(item[taxonomy.restBase] ?? []), ...chosen])],
			}),
			successFor: (count) =>
				sprintf(
					/* translators: %s: number of files. */
					_n('%s file updated.', '%s files updated.', count, 'admin-redesign-exploration'),
					formatNumber(count),
				),
			notifySuccess,
			notifyError,
			onRefresh,
		});
		onActionPerformed?.(items);
		closeModal?.();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			{terms === null && <Spinner />}
			{terms?.length === 0 && (
				<p>{__('There is nothing to add these files to yet.', 'admin-redesign-exploration')}</p>
			)}
			{!!terms?.length && (
				<fieldset className="admin-redesign-media__term-list">
					<legend>
						{sprintf(
							/* translators: 1: number of files, 2: taxonomy name, e.g. "Categories". */
							_n(
								'Add %1$s file to %2$s',
								'Add %1$s files to %2$s',
								items.length,
								'admin-redesign-exploration',
							),
							formatNumber(items.length),
							taxonomy.label,
						)}
					</legend>
					{terms.map((term) => (
						<CheckboxControl
							__nextHasNoMarginBottom
							key={term.id}
							label={decodeEntities(term.name)}
							checked={chosen.includes(term.id)}
							onChange={(isChecked) =>
								setChosen((current) =>
									isChecked
										? [...current, term.id]
										: current.filter((id) => id !== term.id),
								)
							}
						/>
					))}
				</fieldset>
			)}
			<ModalActions
				onCancel={closeModal}
				onConfirm={onConfirm}
				confirmLabel={__('Add', 'admin-redesign-exploration')}
				isBusy={isBusy}
				isDisabled={!chosen.length}
			/>
		</div>
	);
}
