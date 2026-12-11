/**
 * DataViews actions for the Plugins screen.
 *
 * What `plugins.php` offers on a row: activate, deactivate, update, delete — plus one action per
 * link the plugin itself contributes through `plugin_action_links` ("Settings", "Docs"), which PHP
 * has already parsed into `{ label, url }` pairs.
 *
 * Where each write goes, and why:
 *
 * - **Activate / deactivate** go through core-data's `saveEntityRecord`, i.e. `/wp/v2/plugins`'s own
 *   `status` write. That keeps the entity store's copy of the row correct, so the status cell
 *   settles on what the server stored rather than on what we assumed.
 * - **Delete** goes through `deleteEntityRecord` — same endpoint, same store bookkeeping. Core
 *   returns a 400 for an active plugin, and that message is surfaced verbatim rather than
 *   translated into a count.
 * - **Update** goes through this plugin's own endpoint, because core's REST API has no
 *   update-to-new-version route at all. See `src/REST/PluginsController.php`.
 *
 * Every write is capability-gated twice: once here, so an actor is never offered a button that
 * would 403, and once by the endpoint, which is the check that actually matters.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, Flex, FlexItem, Spinner } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import apiFetch from '@wordpress/api-fetch';
import {
	cog as settingsIcon,
	published as activateIcon,
	trash as trashIcon,
	unseen as deactivateIcon,
	upload as updateIcon,
} from '@wordpress/icons';

import ConfirmModal, { performBulk } from '../../admin-shared/confirm-modal';
import {
	CONFIG,
	actionLinkLabels,
	actionLinksFor,
	canActivate,
	canDelete,
	canUpdate,
	updateFor,
} from './config';
import { pluginName } from './fields';
import { isThisPlugin, syncChrome } from './sync-chrome';

/**
 * Confirm-then-update, with the request's progress on screen.
 *
 * Its own component rather than a `ConfirmModal` with a different `perform`, because an update is
 * slow in a way none of the other actions are — it downloads and extracts a zip — and "the button
 * went busy" is not enough feedback for an operation that can take twenty seconds. A click with no
 * visible response is a click somebody makes twice.
 *
 * @param {object}   props                     Props supplied by DataViews, plus ours.
 * @param {Array}    props.items               Rows to act on. Always exactly one: `supportsBulk` is false.
 * @param {Function} props.closeModal          Close the modal.
 * @param {Function} [props.onActionPerformed] Tell DataViews the action finished.
 * @param {Function} props.onRefresh           Re-read the collection.
 * @param {Function} props.notifySuccess       Success snackbar dispatcher.
 * @param {Function} props.notifyError         Error snackbar dispatcher.
 * @returns {object} The modal body.
 */
function UpdateModal({
	items,
	closeModal,
	onActionPerformed,
	onRefresh,
	notifySuccess,
	notifyError,
}) {
	const [item] = items;
	const update = updateFor(item);
	const [isBusy, setIsBusy] = useState(false);

	const onConfirm = async () => {
		setIsBusy(true);

		try {
			const result = await apiFetch({
				path: CONFIG.updatePath,
				method: 'POST',
				data: { plugin: item.plugin },
			});

			notifySuccess(
				sprintf(
					/* translators: 1: plugin name, 2: the version now installed. */
					__('Updated %1$s to version %2$s.', 'admin-redesign-exploration'),
					pluginName(item),
					result?.version || update?.newVersion || '',
				),
			);
		} catch (error) {
			notifyError(error?.message ?? __('The plugin could not be updated.', 'admin-redesign-exploration'));
		}

		setIsBusy(false);
		// The row's version came from the entity store and the update map came from PHP, so both
		// are stale now. Only a re-read fixes the first; the second is corrected on next page load.
		onRefresh?.();
		onActionPerformed?.(items);
		closeModal?.();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			<p>
				{sprintf(
					/* translators: 1: plugin name, 2: the version an update would install. */
					__('Update %1$s to version %2$s?', 'admin-redesign-exploration'),
					pluginName(item),
					update?.newVersion ?? '',
				)}
			</p>
			<p>
				{__(
					'WordPress downloads and installs the new version now. An active plugin stays active.',
					'admin-redesign-exploration',
				)}
			</p>

			{isBusy && (
				<Flex justify="flex-start" gap={2} aria-live="polite">
					<FlexItem>
						<Spinner />
					</FlexItem>
					<FlexItem>{__('Updating…', 'admin-redesign-exploration')}</FlexItem>
				</Flex>
			)}

			<Flex className="admin-redesign-screen__confirm-actions" justify="flex-end">
				<FlexItem>
					<Button variant="tertiary" onClick={closeModal} disabled={isBusy}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
				<FlexItem>
					<Button variant="primary" onClick={onConfirm} isBusy={isBusy} disabled={isBusy}>
						{__('Update', 'admin-redesign-exploration')}
					</Button>
				</FlexItem>
			</Flex>
		</div>
	);
}

/**
 * Build the action list.
 *
 * The two core-data dispatchers are passed IN rather than pulled from `useDispatch` here: this is a
 * plain function called from a `useMemo`, and a hook called from inside a memo is a hook called
 * conditionally. The page owns the `useDispatch` call.
 *
 * @param {object}   props                    Builder props.
 * @param {Function} props.onRefresh          Re-read the collection after a mutation.
 * @param {Function} props.notifySuccess      Success snackbar dispatcher.
 * @param {Function} props.notifyError        Error snackbar dispatcher.
 * @param {Function} props.saveEntityRecord   Core-data's `saveEntityRecord`.
 * @param {Function} props.deleteEntityRecord Core-data's `deleteEntityRecord`.
 * @returns {Array} DataViews actions.
 */
export default function getActions({
	onRefresh,
	notifySuccess,
	notifyError,
	saveEntityRecord,
	deleteEntityRecord,
}) {
	/**
	 * Write one plugin's status through core's own endpoint.
	 *
	 * `throwOnError` because the caller counts outcomes — core-data swallows a failed save into its
	 * own error state by default, which would report a refused activation as a success.
	 *
	 * @param {object} item   Row.
	 * @param {string} status `active` or `inactive`.
	 * @returns {Promise<object>} The saved record.
	 */
	const writeStatus = (item, status) =>
		saveEntityRecord('root', 'plugin', { plugin: item.plugin, status }, { throwOnError: true });

	/**
	 * Report a bulk status write in one notice per outcome, not one per plugin, then refresh the
	 * admin chrome once for the whole batch.
	 *
	 * @param {object}   outcome           `performBulk`'s result.
	 * @param {Array}    items             The rows acted on.
	 * @param {Function} singular          Called as `(name)`; the one-item success message.
	 * @param {Function} plural            Called as `(count)`; the many-item success message.
	 * @param {Function} failure           Called as `(count)`; the failure message.
	 */
	const report = (outcome, items, singular, plural, failure) => {
		if (outcome.succeeded) {
			notifySuccess(
				outcome.succeeded === 1
					? singular(pluginName(items[0]))
					: plural(outcome.succeeded),
			);
		}

		if (outcome.failed) {
			// The server's own words when it gave any — "Plugin file does not exist" is more use
			// than "1 plugin could not be activated".
			notifyError(outcome.firstError || failure(outcome.failed));
		}

		// Deactivating this plugin removes the page itself; the classic screen is what is left. The
		// rows still carry their status from before the write, so `active` here means "turned off".
		if (
			outcome.succeeded &&
			items.some((item) => isThisPlugin(item.plugin) && item.status === 'active')
		) {
			window.location.assign(CONFIG.classicUrl);
			return;
		}

		onRefresh?.();

		if (outcome.succeeded) {
			syncChrome(notifySuccess);
		}
	};

	const actions = [
		{
			id: 'activate',
			label: __('Activate', 'admin-redesign-exploration'),
			icon: activateIcon,
			isPrimary: true,
			supportsBulk: true,
			isEligible: (item) => canActivate() && item?.status === 'inactive',
			callback: async (items) => {
				// `active`, never `network-active`: activating for the whole network is a
				// network-admin operation, and this screen is per site by design.
				const outcome = await performBulk(items, (item) => writeStatus(item, 'active'));

				report(
					outcome,
					items,
					(name) =>
						sprintf(
							/* translators: %s: plugin name. */
							__('Activated %s.', 'admin-redesign-exploration'),
							name,
						),
					(count) =>
						sprintf(
							/* translators: %d: number of plugins activated. */
							_n('Activated %d plugin.', 'Activated %d plugins.', count, 'admin-redesign-exploration'),
							count,
						),
					(count) =>
						sprintf(
							/* translators: %d: number of plugins that could not be activated. */
							_n(
								'%d plugin could not be activated.',
								'%d plugins could not be activated.',
								count,
								'admin-redesign-exploration',
							),
							count,
						),
				);
			},
		},
		{
			id: 'deactivate',
			label: __('Deactivate', 'admin-redesign-exploration'),
			icon: deactivateIcon,
			isPrimary: true,
			supportsBulk: true,
			/*
			 * `active` only. A `network-active` plugin cannot be deactivated for one site —
			 * `/wp/v2/plugins` refuses the transition — so offering it here would be an action
			 * guaranteed to 400.
			 */
			isEligible: (item) => canActivate() && item?.status === 'active',
			callback: async (items) => {
				const outcome = await performBulk(items, (item) => writeStatus(item, 'inactive'));

				report(
					outcome,
					items,
					(name) =>
						sprintf(
							/* translators: %s: plugin name. */
							__('Deactivated %s.', 'admin-redesign-exploration'),
							name,
						),
					(count) =>
						sprintf(
							/* translators: %d: number of plugins deactivated. */
							_n(
								'Deactivated %d plugin.',
								'Deactivated %d plugins.',
								count,
								'admin-redesign-exploration',
							),
							count,
						),
					(count) =>
						sprintf(
							/* translators: %d: number of plugins that could not be deactivated. */
							_n(
								'%d plugin could not be deactivated.',
								'%d plugins could not be deactivated.',
								count,
								'admin-redesign-exploration',
							),
							count,
						),
				);
			},
		},
		{
			id: 'update',
			label: __('Update', 'admin-redesign-exploration'),
			icon: updateIcon,
			isPrimary: true,
			/*
			 * One at a time in v1. A bulk update is a series of downloads and filesystem writes
			 * behind one click with no way to stop it partway, and a partial failure leaves the
			 * site in a state nobody chose.
			 */
			supportsBulk: false,
			isEligible: (item) => canUpdate() && !!updateFor(item),
			modalHeader: __('Update plugin', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<UpdateModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
				/>
			),
		},
		{
			id: 'delete',
			label: __('Delete', 'admin-redesign-exploration'),
			icon: trashIcon,
			supportsBulk: true,
			/*
			 * Inactive only, because that is what core's endpoint will do: `DELETE
			 * /wp/v2/plugins/{plugin}` returns a 400 for an active plugin. Gating here means the
			 * action is absent rather than present and certain to fail — and the 400 is still
			 * surfaced verbatim if a row's status turns out to be stale.
			 */
			isEligible: (item) => canDelete() && item?.status === 'inactive',
			modalHeader: __('Delete plugin', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<ConfirmModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
					prompt={(items) =>
						items.length === 1
							? sprintf(
									/* translators: %s: plugin name. */
									__('Delete %s?', 'admin-redesign-exploration'),
									pluginName(items[0]),
								)
							: sprintf(
									/* translators: %d: number of plugins. */
									_n(
										'Delete %d plugin?',
										'Delete %d plugins?',
										items.length,
										'admin-redesign-exploration',
									),
									items.length,
								)
					}
					note={__(
						'The files are removed from the server. This cannot be undone, and any data the plugin stored is left behind.',
						'admin-redesign-exploration',
					)}
					confirmLabel={__('Delete', 'admin-redesign-exploration')}
					perform={(item) =>
						deleteEntityRecord('root', 'plugin', item.plugin, undefined, {
							throwOnError: true,
						})
					}
					successMessage={(count, items) =>
						count === 1
							? sprintf(
									/* translators: %s: plugin name. */
									__('Deleted %s.', 'admin-redesign-exploration'),
									pluginName(items[0]),
								)
							: sprintf(
									/* translators: %d: number of plugins deleted. */
									_n(
										'Deleted %d plugin.',
										'Deleted %d plugins.',
										count,
										'admin-redesign-exploration',
									),
									count,
								)
					}
					failureMessage={(count, firstError) =>
						firstError ||
						sprintf(
							/* translators: %d: number of plugins that could not be deleted. */
							_n(
								'%d plugin could not be deleted.',
								'%d plugins could not be deleted.',
								count,
								'admin-redesign-exploration',
							),
							count,
						)
					}
				/>
			),
		},
	];

	/*
	 * One action per distinct row-link label on this install, built from the UNION of every row's
	 * links rather than from a single row: DataViews takes one action list for the whole screen and
	 * asks each action whether it is eligible for a given row, so "Settings" has to exist as an
	 * action before any particular plugin's row is considered.
	 *
	 * Keyed on the LABEL, which is the only thing the two halves share — the URL is per plugin, and
	 * a plugin's own action link has no id of any kind.
	 */
	actionLinkLabels().forEach((label) => {
		actions.push({
			id: `plugin-link-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
			label,
			icon: settingsIcon,
			supportsBulk: false,
			isEligible: (item) => actionLinksFor(item).some((link) => link.label === label),
			callback: ([item]) => {
				const link = actionLinksFor(item).find((entry) => entry.label === label);

				if (link?.url) {
					window.location.assign(link.url);
				}
			},
		});
	});

	/**
	 * The Plugins screen's DataViews actions.
	 *
	 * @param {Array}  actions Action definitions.
	 * @param {object} context `{ config }`.
	 */
	return applyFilters('adminRedesign.pluginsActions', actions, { config: CONFIG });
}
