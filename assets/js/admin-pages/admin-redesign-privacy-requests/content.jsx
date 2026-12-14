/**
 * Tools → Export Personal Data and Erase Personal Data — content module.
 *
 * DataViews over the plugin's `privacy-requests` route (see `AbstractPrivacyRequestsScreen`),
 * with the classic screen's views, search and sorting. Adding, resending, completing and
 * deleting go through that route. Exporting and erasing run core's own admin-ajax actions, one
 * exporter or eraser page at a time, as core's `privacy-tools.js` runs them.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import { Button, CheckboxControl, Flex, FlexItem, Modal, Notice, TextControl } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';
import { check, download, plus, trash, envelope } from '@wordpress/icons';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import ConfirmModal, { performBulk } from '../../admin-shared/confirm-modal';
import ViewsNav from '../../admin-shared/views-nav';
import useNotices from '../../admin-shared/use-notices';
import '@wordpress/dataviews/build-style/style.css';
import '../../admin-shared/entity-screen.css';
import './admin.css';

const CONFIG = window.adminRedesignPrivacyRequests ?? {};
const IS_ERASE = CONFIG.type === 'erase';
const STATUSES = Array.isArray(CONFIG.statuses) ? CONFIG.statuses : [];

const DEFAULT_VIEW = {
	type: 'table',
	page: 1,
	perPage: 20,
	search: '',
	filters: [],
	sort: { field: 'requested', direction: 'desc' },
	titleField: 'email',
	fields: ['status', 'requested', 'next_steps'],
	layout: { density: 'balanced', styles: { email: { minWidth: '240px' } } },
};

const DEFAULT_LAYOUTS = { table: { titleField: 'email' } };

/** POST to admin-ajax and read core's JSON envelope. */
const ajax = async (data) => {
	const response = await fetch(CONFIG.ajaxUrl, {
		method: 'POST',
		credentials: 'same-origin',
		body: new URLSearchParams(data),
	});

	if (!response.ok) {
		throw new Error(response.statusText || String(response.status));
	}

	return response.json();
};

/**
 * Export someone's data: every exporter, every page, then a file to download or an email.
 *
 * @param {object}   request     Row.
 * @param {boolean}  sendAsEmail Email the link instead of downloading.
 * @param {Function} onProgress  Called with 0–1.
 * @returns {Promise<string|undefined>} The file's URL, when downloading.
 */
const runExport = async (request, sendAsEmail, onProgress) => {
	const count = CONFIG.handlersCount;

	for (let exporter = 1; exporter <= count; exporter++) {
		for (let page = 1; ; page++) {
			const response = await ajax({
				action: 'wp-privacy-export-personal-data',
				exporter,
				id: request.id,
				page,
				security: request.nonce,
				sendAsEmail: sendAsEmail ? 'true' : 'false',
			});

			if (!response.success) {
				throw new Error(typeof response.data === 'string' ? response.data : '');
			}

			if (response.data.done) {
				onProgress(exporter / count);
				if (exporter === count) {
					return response.data.url;
				}
				break;
			}
		}
	}

	return undefined;
};

/**
 * Erase someone's data: every eraser, every page.
 *
 * @param {object}   request    Row.
 * @param {Function} onProgress Called with 0–1.
 * @returns {Promise<{removed: boolean, retained: boolean, messages: string[]}>} What happened.
 */
const runErase = async (request, onProgress) => {
	const count = CONFIG.handlersCount;
	const outcome = { removed: false, retained: false, messages: [] };

	for (let eraser = 1; eraser <= count; eraser++) {
		for (let page = 1; ; page++) {
			const response = await ajax({
				action: 'wp-privacy-erase-personal-data',
				eraser,
				id: request.id,
				page,
				security: request.nonce,
			});

			if (!response.success) {
				throw new Error(typeof response.data === 'string' ? response.data : '');
			}

			const data = response.data;
			outcome.removed = outcome.removed || !!data.items_removed;
			outcome.retained = outcome.retained || !!data.items_retained;
			outcome.messages = outcome.messages.concat(data.messages ?? []);

			if (data.done) {
				onProgress(eraser / count);
				break;
			}
		}
	}

	return outcome;
};

/** Core's summary of an erasure. */
const erasureSummary = ({ removed, retained }) => {
	if (!removed) {
		return retained
			? { status: 'warning', message: __('Personal data was found for this user but was not erased.', 'admin-redesign-exploration') }
			: { status: 'success', message: __('No personal data was found for this user.', 'admin-redesign-exploration') };
	}

	return retained
		? { status: 'warning', message: __('Personal data was found for this user but some of the personal data found was not erased.', 'admin-redesign-exploration') }
		: { status: 'success', message: __('All of the personal data found for this user was erased.', 'admin-redesign-exploration') };
};

/** The route's query for a view. */
const queryFromView = (view) => {
	const status = (view.filters ?? []).find((filter) => filter.field === 'status' && filter.value?.length);

	return {
		type: CONFIG.type,
		page: view.page,
		per_page: view.perPage,
		search: view.search || undefined,
		status: status ? status.value[0] : undefined,
		orderby: view.sort?.field === 'email' ? 'requester' : 'requested',
		order: view.sort?.direction ?? 'desc',
	};
};

const AddRequestModal = ({ onClose, onAdded }) => {
	const { notifySuccess } = useNotices();
	const [user, setUser] = useState('');
	const [sendConfirmation, setSendConfirmation] = useState(true);
	const [error, setError] = useState('');
	const [isBusy, setIsBusy] = useState(false);

	const onSubmit = async (event) => {
		event.preventDefault();
		setIsBusy(true);
		setError('');

		try {
			const result = await apiFetch({
				path: CONFIG.path,
				method: 'POST',
				data: { type: CONFIG.type, user, send_confirmation: sendConfirmation },
			});
			notifySuccess(result.message);
			onAdded();
			onClose();
		} catch (failure) {
			setError(failure?.message || __('Unable to add this request.', 'admin-redesign-exploration'));
			setIsBusy(false);
		}
	};

	return (
		<Modal
			title={IS_ERASE ? __('Add data erasure request', 'admin-redesign-exploration') : __('Add data export request', 'admin-redesign-exploration')}
			onRequestClose={onClose}
			size="medium"
		>
			<form className="admin-redesign-screen__confirm admin-redesign-privacy__add" onSubmit={onSubmit}>
				{!!error && (
					<Notice status="error" isDismissible={false}>
						{error}
					</Notice>
				)}
				<TextControl
					__next40pxDefaultSize
					label={__('Username or email address', 'admin-redesign-exploration')}
					value={user}
					onChange={setUser}
					required
					autoFocus
				/>
				<CheckboxControl
					label={
						IS_ERASE
							? __('Send personal data erasure confirmation email.', 'admin-redesign-exploration')
							: __('Send personal data export confirmation email.', 'admin-redesign-exploration')
					}
					help={__('The request stays pending until the person confirms it from that email. Without one, it is confirmed at once.', 'admin-redesign-exploration')}
					checked={sendConfirmation}
					onChange={setSendConfirmation}
				/>
				<Flex className="admin-redesign-screen__confirm-actions" justify="flex-end">
					<FlexItem>
						<Button variant="tertiary" onClick={onClose} disabled={isBusy}>
							{__('Cancel', 'admin-redesign-exploration')}
						</Button>
					</FlexItem>
					<FlexItem>
						<Button variant="primary" type="submit" isBusy={isBusy} disabled={isBusy || !user.trim()} accessibleWhenDisabled>
							{__('Send request', 'admin-redesign-exploration')}
						</Button>
					</FlexItem>
				</Flex>
			</form>
		</Modal>
	);
};

const PrivacyRequestsStage = () => {
	const { notifySuccess, notifyError } = useNotices();
	const [view, setView] = useState(DEFAULT_VIEW);
	const [selection, setSelection] = useState([]);
	const [reload, setReload] = useState(0);
	const [data, setData] = useState({ items: [], total: 0, counts: CONFIG.counts ?? {} });
	const [isLoading, setIsLoading] = useState(true);
	const [running, setRunning] = useState({});
	const [result, setResult] = useState(null);
	const [isAdding, setIsAdding] = useState(false);

	const refresh = useCallback(() => setReload((value) => value + 1), []);

	useEffect(() => {
		let isCurrent = true;
		setIsLoading(true);

		apiFetch({ path: addQueryArgs(CONFIG.path, queryFromView(view)) })
			.then((response) => {
				if (isCurrent) {
					setData(response);
				}
			})
			.catch((error) => notifyError(error?.message || __('The requests could not be loaded.', 'admin-redesign-exploration')))
			.finally(() => isCurrent && setIsLoading(false));

		return () => {
			isCurrent = false;
		};
	}, [view, reload, notifyError]);

	const setRow = (id, state) => setRunning((current) => ({ ...current, [id]: state }));

	/**
	 * Export (download or email) or erase one request, showing progress in its row.
	 *
	 * @param {object}  request Row.
	 * @param {string}  kind    `download`, `email` or `erase`.
	 */
	const run = useCallback(
		async (request, kind) => {
			setResult(null);
			setRow(request.id, { kind, progress: 0 });
			const onProgress = (progress) => setRow(request.id, { kind, progress });

			try {
				if (kind === 'erase') {
					const outcome = await runErase(request, onProgress);
					setResult({ email: request.email, ...erasureSummary(outcome), list: outcome.messages });
				} else {
					const url = await runExport(request, kind === 'email', onProgress);

					if (kind === 'email') {
						setResult({ email: request.email, status: 'success', message: __('This user’s personal data export link was sent.', 'admin-redesign-exploration') });
					} else if (url) {
						setResult({ email: request.email, status: 'success', message: __('This user’s personal data export file was downloaded.', 'admin-redesign-exploration') });
						window.location = url;
					} else {
						throw new Error(__('No personal data export file was generated.', 'admin-redesign-exploration'));
					}
				}
			} catch (error) {
				setResult({
					email: request.email,
					status: 'error',
					message:
						kind === 'erase'
							? __('An error occurred while attempting to find and erase personal data.', 'admin-redesign-exploration')
							: __('An error occurred while attempting to export personal data.', 'admin-redesign-exploration'),
					list: error?.message ? [error.message] : [],
				});
			}

			setRow(request.id, null);
			refresh();
		},
		[refresh],
	);

	const operate = useCallback(
		async (items, operation) => {
			setResult(null);
			const { succeeded, failed, firstError } = await performBulk(items, (item) =>
				apiFetch({ path: `${CONFIG.path}/${item.id}/${operation}`, method: 'POST' }),
			);

			if (succeeded) {
				notifySuccess(
					operation === 'resend'
						? sprintf(
								/* translators: %d: number of requests. */
								_n('%d confirmation request re-sent successfully.', '%d confirmation requests re-sent successfully.', succeeded, 'admin-redesign-exploration'),
								succeeded,
							)
						: sprintf(
								/* translators: %d: number of requests. */
								_n('%d request marked as complete.', '%d requests marked as complete.', succeeded, 'admin-redesign-exploration'),
								succeeded,
							),
				);
			}

			if (failed) {
				notifyError(
					firstError ||
						sprintf(
							/* translators: %d: number of requests. */
							_n('%d request failed.', '%d requests failed.', failed, 'admin-redesign-exploration'),
							failed,
						),
				);
			}

			setSelection([]);
			refresh();
		},
		[notifySuccess, notifyError, refresh],
	);

	const remove = useCallback((item) => {
		setResult(null);
		return apiFetch({ path: `${CONFIG.path}/${item.id}`, method: 'DELETE' });
	}, []);

	const fields = useMemo(
		() => [
			{
				id: 'email',
				label: __('Requester', 'admin-redesign-exploration'),
				enableHiding: false,
				enableSorting: true,
				getValue: ({ item }) => item.email,
				render: ({ item }) => <a href={`mailto:${item.email}`}>{item.email}</a>,
			},
			{
				id: 'status',
				label: __('Status', 'admin-redesign-exploration'),
				enableSorting: false,
				elements: STATUSES.map((status) => ({ value: status.id, label: status.label })),
				filterBy: { operators: ['isAny'] },
				getValue: ({ item }) => item.status,
				render: ({ item }) => (
					<span className={`admin-redesign-privacy__status is-${item.status}`}>
						{item.statusLabel}
						{!!item.statusTime && <span className="admin-redesign-privacy__time">{item.statusTime}</span>}
					</span>
				),
			},
			{
				id: 'requested',
				label: __('Requested', 'admin-redesign-exploration'),
				enableSorting: true,
				getValue: ({ item }) => item.requested,
			},
			{
				id: 'next_steps',
				label: __('Next steps', 'admin-redesign-exploration'),
				enableSorting: false,
				render: ({ item }) => {
					const state = running[item.id];

					if (state) {
						const label = {
							download: __('Downloading data…', 'admin-redesign-exploration'),
							email: __('Sending email…', 'admin-redesign-exploration'),
							erase: __('Erasing data…', 'admin-redesign-exploration'),
						}[state.kind];

						return (
							<span className="admin-redesign-privacy__progress" aria-live="polite">
								{label} {Math.round(state.progress * 100)}%
							</span>
						);
					}

					switch (item.status) {
						case 'request-pending':
							return <span className="admin-redesign-privacy__waiting">{__('Waiting for confirmation', 'admin-redesign-exploration')}</span>;
						case 'request-confirmed':
							return IS_ERASE ? (
								<Button variant="secondary" size="compact" onClick={() => run(item, 'erase')}>
									{__('Erase personal data', 'admin-redesign-exploration')}
								</Button>
							) : (
								<Button variant="secondary" size="compact" onClick={() => run(item, 'email')}>
									{__('Send export link', 'admin-redesign-exploration')}
								</Button>
							);
						case 'request-failed':
							return (
								<Button variant="secondary" size="compact" onClick={() => operate([item], 'resend')}>
									{__('Retry', 'admin-redesign-exploration')}
								</Button>
							);
						case 'request-completed':
							return (
								<Button
									variant="tertiary"
									size="compact"
									onClick={() =>
										remove(item)
											.then(() => {
												notifySuccess(__('Request removed.', 'admin-redesign-exploration'));
												refresh();
											})
											.catch((error) => notifyError(error?.message || __('The request could not be removed.', 'admin-redesign-exploration')))
									}
								>
									{__('Remove request', 'admin-redesign-exploration')}
								</Button>
							);
						default:
							return null;
					}
				},
			},
		],
		[running, run, operate, remove, notifySuccess, notifyError, refresh],
	);

	const actions = useMemo(
		() => [
			IS_ERASE
				? {
						id: 'force-erase',
						label: __('Force erase personal data', 'admin-redesign-exploration'),
						icon: trash,
						isEligible: (item) => item.status !== 'request-confirmed' && !running[item.id],
						callback: ([item]) => run(item, 'erase'),
					}
				: {
						id: 'download',
						label: __('Download personal data', 'admin-redesign-exploration'),
						icon: download,
						isPrimary: true,
						isEligible: (item) => !running[item.id],
						callback: ([item]) => run(item, 'download'),
					},
			{
				id: 'complete',
				label: __('Mark as completed', 'admin-redesign-exploration'),
				icon: check,
				supportsBulk: true,
				isEligible: (item) => item.status !== 'request-completed',
				callback: (items) => operate(items, 'complete'),
			},
			{
				id: 'resend',
				label: __('Resend confirmation', 'admin-redesign-exploration'),
				icon: envelope,
				supportsBulk: true,
				isEligible: (item) => item.status !== 'request-completed',
				callback: (items) => operate(items, 'resend'),
			},
			{
				id: 'delete',
				label: __('Delete', 'admin-redesign-exploration'),
				icon: trash,
				isDestructive: true,
				supportsBulk: true,
				modalHeader: __('Delete requests', 'admin-redesign-exploration'),
				RenderModal: (props) => (
					<ConfirmModal
						{...props}
						onRefresh={() => {
							setSelection([]);
							refresh();
						}}
						notifySuccess={notifySuccess}
						notifyError={notifyError}
						prompt={(items) =>
							items.length === 1
								? sprintf(
										/* translators: %s: email address. */
										__('Delete the request from %s? This cannot be undone.', 'admin-redesign-exploration'),
										items[0].email,
									)
								: sprintf(
										/* translators: %d: number of requests. */
										_n('Delete %d request? This cannot be undone.', 'Delete %d requests? This cannot be undone.', items.length, 'admin-redesign-exploration'),
										items.length,
									)
						}
						confirmLabel={__('Delete', 'admin-redesign-exploration')}
						perform={remove}
						successMessage={(count) =>
							sprintf(
								/* translators: %d: number of requests. */
								_n('%d request deleted successfully.', '%d requests deleted successfully.', count, 'admin-redesign-exploration'),
								count,
							)
						}
						failureMessage={(count, firstError) =>
							firstError ||
							sprintf(
								/* translators: %d: number of requests. */
								_n('%d request failed to delete.', '%d requests failed to delete.', count, 'admin-redesign-exploration'),
								count,
							)
						}
					/>
				),
			},
		],
		[running, run, operate, remove, notifySuccess, notifyError, refresh],
	);

	const counts = data.counts ?? {};
	const total = Object.values(counts).reduce((sum, count) => sum + Number(count), 0);
	const views = [
		{ id: 'all', label: __('All', 'admin-redesign-exploration'), count: total, filters: [] },
		...STATUSES.filter((status) => Number(counts[status.id]) > 0).map((status) => ({
			id: status.id,
			label: status.label,
			count: Number(counts[status.id]),
			filters: [{ field: 'status', operator: 'isAny', value: [status.id] }],
		})),
	];

	const perPage = view.perPage ?? 20;

	return (
		<AdminPageLayout
			title={CONFIG.title}
			description={CONFIG.description}
			navigation={<ViewsNav views={views} ownFields={['status']} view={view} onChangeView={setView} />}
			actions={
				<>
					<Button variant="tertiary" href={CONFIG.classicUrl}>
						{__('Classic view', 'admin-redesign-exploration')}
					</Button>
					<Button variant="primary" icon={plus} onClick={() => setIsAdding(true)}>
						{__('Add request', 'admin-redesign-exploration')}
					</Button>
				</>
			}
			contentClassName="admin-redesign-boot-content--flush"
		>
			<div className="admin-redesign-screen">
				{!!result && (
					<Notice
						status={result.status}
						className="admin-redesign-privacy__result"
						onRemove={() => setResult(null)}
					>
						<p>
							<strong>{result.email}</strong> — {result.message}
						</p>
						{!!result.list?.length && (
							<ul>
								{result.list.map((message, index) => (
									<li key={index}>{message}</li>
								))}
							</ul>
						)}
					</Notice>
				)}
				<div className="admin-redesign-screen__records">
					<DataViews
						data={data.items ?? []}
						fields={fields}
						view={view}
						onChangeView={setView}
						actions={actions}
						defaultLayouts={DEFAULT_LAYOUTS}
						paginationInfo={{ totalItems: data.total ?? 0, totalPages: Math.ceil((data.total ?? 0) / perPage) }}
						isLoading={isLoading && !data.items?.length}
						getItemId={(item) => String(item.id)}
						selection={selection}
						onChangeSelection={setSelection}
						searchLabel={__('Search requests', 'admin-redesign-exploration')}
						empty={
							<div className="admin-redesign-screen__no-results">
								<h2>{__('No requests here', 'admin-redesign-exploration')}</h2>
								<p>
									{IS_ERASE
										? __('When someone asks you to erase their personal data, add their request and it will show up here.', 'admin-redesign-exploration')
										: __('When someone asks for a copy of their personal data, add their request and it will show up here.', 'admin-redesign-exploration')}
								</p>
							</div>
						}
					/>
				</div>
			</div>
			{isAdding && <AddRequestModal onClose={() => setIsAdding(false)} onAdded={refresh} />}
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(PrivacyRequestsStage);
