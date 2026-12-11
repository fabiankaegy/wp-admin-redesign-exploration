/**
 * DataViews actions for the Themes screen.
 *
 * What `themes.php` offers on a card: activate, customize (or open in the Site Editor), update,
 * delete. Every one of them is a write to THIS plugin's endpoints, because `/wp/v2/themes` registers
 * readable routes only — see `src/REST/ThemesController.php`.
 *
 * Two of them are deliberately not bulk-capable, and for the same reason: switching themes is a
 * whole-site change and there is only one active theme, so "activate these three" is not a coherent
 * request; and an update is a download and a filesystem write, which is not something to put behind
 * one click for a whole selection.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, Flex, FlexItem, Spinner } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import apiFetch from '@wordpress/api-fetch';
import {
	brush as customizeIcon,
	published as activateIcon,
	trash as trashIcon,
	upload as updateIcon,
} from '@wordpress/icons';

import ConfirmModal from '../../admin-shared/confirm-modal';
import {
	CONFIG,
	canCustomize,
	canDelete,
	canSwitch,
	canUpdate,
	designUrlFor,
	itemPath,
	updateFor,
	urlsFor,
} from './config';
import { themeName } from './fields';

/**
 * Confirm-then-update, with the request's progress on screen.
 *
 * Its own component rather than a `ConfirmModal` with a different `perform`, because an update is
 * slow in a way none of the other actions are — it downloads and extracts a zip — and "the button
 * went busy" is not enough feedback for an operation that can take twenty seconds.
 *
 * @param {object}   props                     Props supplied by DataViews, plus ours.
 * @param {Array}    props.items               Rows to act on. Always exactly one.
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
				path: `${CONFIG.restBase}/update`,
				method: 'POST',
				data: { stylesheet: item.stylesheet },
			});

			notifySuccess(
				sprintf(
					/* translators: 1: theme name, 2: the version now installed. */
					__('Updated %1$s to version %2$s.', 'admin-redesign-exploration'),
					themeName(item),
					result?.version || update?.newVersion || '',
				),
			);
		} catch (error) {
			notifyError(error?.message ?? __('The theme could not be updated.', 'admin-redesign-exploration'));
		}

		setIsBusy(false);
		onRefresh?.();
		onActionPerformed?.(items);
		closeModal?.();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			<p>
				{sprintf(
					/* translators: 1: theme name, 2: the version an update would install. */
					__('Update %1$s to version %2$s?', 'admin-redesign-exploration'),
					themeName(item),
					update?.newVersion ?? '',
				)}
			</p>
			<p>
				{__(
					'WordPress downloads and installs the new version now. Any changes you made to the theme’s own files are overwritten.',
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
 * @param {object}   props               Builder props.
 * @param {Function} props.onRefresh     Re-read the collection after a mutation.
 * @param {Function} props.notifySuccess Success snackbar dispatcher.
 * @param {Function} props.notifyError   Error snackbar dispatcher.
 * @returns {Array} DataViews actions.
 */
export default function getActions({ onRefresh, notifySuccess, notifyError }) {
	const actions = [
		{
			id: 'activate',
			label: __('Activate', 'admin-redesign-exploration'),
			icon: activateIcon,
			isPrimary: true,
			// There is one active theme, so "activate these three" is not a coherent request.
			supportsBulk: false,
			/*
			 * A theme with no `customize` URL in the payload is one `is_allowed()` said no to — a
			 * multisite theme the network has not enabled for this site. PHP omits it from
			 * `themeUrls` entirely, and its absence is the signal that this actor cannot switch to
			 * it.
			 */
			isEligible: (item) =>
				canSwitch() && item?.status === 'inactive' && !!urlsFor(item).customize,
			modalHeader: __('Activate theme', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<ConfirmModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
					prompt={(items) =>
						sprintf(
							/* translators: %s: theme name. */
							__('Activate %s?', 'admin-redesign-exploration'),
							themeName(items[0]),
						)
					}
					note={__(
						'This changes how the whole site looks to visitors, immediately.',
						'admin-redesign-exploration',
					)}
					confirmLabel={__('Activate', 'admin-redesign-exploration')}
					// A theme switch is not destructive — it is reversible by switching back — so
					// the confirming button is a plain primary rather than a red one.
					isDestructive={false}
					perform={(item) =>
						apiFetch({
							path: `${CONFIG.restBase}/activate`,
							method: 'POST',
							data: { stylesheet: item.stylesheet },
						})
					}
					successMessage={(count, items) =>
						sprintf(
							/* translators: %s: theme name. */
							__('Activated %s.', 'admin-redesign-exploration'),
							themeName(items[0]),
						)
					}
					failureMessage={(count, firstError) =>
						firstError || __('The theme could not be activated.', 'admin-redesign-exploration')
					}
				/>
			),
		},
		{
			id: 'design',
			icon: customizeIcon,
			isPrimary: true,
			supportsBulk: false,
			/*
			 * One action, two destinations: the Site Editor for the active block theme, the
			 * Customizer for everything else. Not a choice — the Site Editor only ever edits the
			 * ACTIVE theme, and a classic theme has none at all, so PHP publishes whichever of the
			 * two is real for each row and this follows it.
			 *
			 * The label is a function for the same reason: "Customize" and "Open Site Editor" are
			 * different promises and offering the wrong one is worse than offering neither.
			 */
			label: (items) =>
				urlsFor(items?.[0]).siteEditor
					? __('Open Site Editor', 'admin-redesign-exploration')
					: __('Customize', 'admin-redesign-exploration'),
			isEligible: (item) => {
				const urls = urlsFor(item);

				if (urls.siteEditor) {
					return true;
				}

				return canCustomize() && !!urls.customize;
			},
			callback: ([item]) => {
				const url = designUrlFor(item);

				if (url) {
					window.location.assign(url);
				}
			},
		},
		{
			id: 'update',
			label: __('Update', 'admin-redesign-exploration'),
			icon: updateIcon,
			isPrimary: true,
			// One at a time: see the Plugins screen's update action for why.
			supportsBulk: false,
			isEligible: (item) => canUpdate() && !!updateFor(item),
			modalHeader: __('Update theme', 'admin-redesign-exploration'),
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
			 * Inactive only. The endpoint refuses the active theme AND any theme another installed
			 * theme uses as its parent, and it explains which — so gating on `status` here removes
			 * the obvious case from the menu while the parent case is still answered honestly by
			 * the server rather than guessed at in the browser.
			 */
			isEligible: (item) => canDelete() && item?.status === 'inactive',
			modalHeader: __('Delete theme', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<ConfirmModal
					{...props}
					onRefresh={onRefresh}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
					prompt={(items) =>
						items.length === 1
							? sprintf(
									/* translators: %s: theme name. */
									__('Delete %s?', 'admin-redesign-exploration'),
									themeName(items[0]),
								)
							: sprintf(
									/* translators: %d: number of themes. */
									_n(
										'Delete %d theme?',
										'Delete %d themes?',
										items.length,
										'admin-redesign-exploration',
									),
									items.length,
								)
					}
					note={__(
						'The files are removed from the server. This cannot be undone, and any customizations stored against the theme are left behind.',
						'admin-redesign-exploration',
					)}
					confirmLabel={__('Delete', 'admin-redesign-exploration')}
					perform={(item) => apiFetch({ path: itemPath(item), method: 'DELETE' })}
					successMessage={(count, items) =>
						count === 1
							? sprintf(
									/* translators: %s: theme name. */
									__('Deleted %s.', 'admin-redesign-exploration'),
									themeName(items[0]),
								)
							: sprintf(
									/* translators: %d: number of themes deleted. */
									_n(
										'Deleted %d theme.',
										'Deleted %d themes.',
										count,
										'admin-redesign-exploration',
									),
									count,
								)
					}
					failureMessage={(count, firstError) =>
						firstError ||
						sprintf(
							/* translators: %d: number of themes that could not be deleted. */
							_n(
								'%d theme could not be deleted.',
								'%d themes could not be deleted.',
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

	/**
	 * The Themes screen's DataViews actions.
	 *
	 * @param {Array}  actions Action definitions.
	 * @param {object} context `{ config }`.
	 */
	return applyFilters('adminRedesign.themesActions', actions, { config: CONFIG });
}
