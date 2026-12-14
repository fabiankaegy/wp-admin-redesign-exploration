/**
 * Users → All Users: what can be done to a person.
 *
 * Edit, change role, send a password reset, delete, and every link a plugin adds to a row on
 * the classic list ("Switch to", say), which go where the plugin pointed them.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useMemo, useState } from '@wordpress/element';
import { Button, Flex, FlexItem, RadioControl, SelectControl } from '@wordpress/components';
import { useEntityRecords } from '@wordpress/core-data';
import apiFetch from '@wordpress/api-fetch';
import { pencil, trash } from '@wordpress/icons';

import { performBulk } from '../../admin-shared/confirm-modal';
import { CONFIG, editUrl } from './fields';

const ROLES = Array.isArray(CONFIG.roles) ? CONFIG.roles : [];
const EDITABLE = ROLES.filter((role) => (CONFIG.editableRoles ?? []).includes(role.value));

const nameOf = (user) => user.name || user.username;

const isSelf = (user) => user.id === CONFIG.currentUserId;

/**
 * Buttons under a modal.
 *
 * @param {object}   props           Props.
 * @param {Function} props.onCancel  Close.
 * @param {Function} props.onConfirm Confirm.
 * @param {string}   props.label     Confirm label.
 * @param {boolean}  props.isBusy    Running.
 * @param {boolean}  props.disabled  Confirm unavailable.
 * @param {boolean}  props.destructive Red confirm.
 * @returns {object} Footer.
 */
const ModalFooter = ({ onCancel, onConfirm, label, isBusy, disabled, destructive = false }) => (
	<Flex className="admin-redesign-screen__confirm-actions" justify="flex-end">
		<FlexItem>
			<Button variant="tertiary" onClick={onCancel} disabled={isBusy}>
				{__('Cancel', 'admin-redesign-exploration')}
			</Button>
		</FlexItem>
		<FlexItem>
			<Button
				variant="primary"
				isDestructive={destructive}
				onClick={onConfirm}
				isBusy={isBusy}
				disabled={isBusy || disabled}
				accessibleWhenDisabled
			>
				{label}
			</Button>
		</FlexItem>
	</Flex>
);

/**
 * Change role, for one person or several.
 *
 * @param {object} props Modal props, plus the screen's dispatchers.
 * @returns {object} Modal content.
 */
const ChangeRoleModal = ({ items, closeModal, onActionPerformed, saveEntityRecord, notifySuccess, notifyError }) => {
	const [role, setRole] = useState(items.length === 1 ? (items[0].roles?.[0] ?? '') : '');
	const [isBusy, setIsBusy] = useState(false);

	const onConfirm = async () => {
		setIsBusy(true);
		const { succeeded, failed, firstError } = await performBulk(items, (user) =>
			saveEntityRecord('root', 'user', { id: user.id, roles: [role] }, { throwOnError: true }),
		);
		setIsBusy(false);

		if (succeeded) {
			notifySuccess(__('Changed roles.', 'admin-redesign-exploration'));
		}

		if (failed) {
			notifyError(firstError || __('The role could not be changed.', 'admin-redesign-exploration'));
		}

		onActionPerformed?.(items);
		closeModal();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			<SelectControl
				__next40pxDefaultSize
				label={
					items.length === 1
						? sprintf(
								/* translators: %s: a person's name. */
								__('New role for %s', 'admin-redesign-exploration'),
								nameOf(items[0]),
							)
						: sprintf(
								/* translators: %d: number of people. */
								_n('New role for %d person', 'New role for %d people', items.length, 'admin-redesign-exploration'),
								items.length,
							)
				}
				value={role}
				options={[
					{ value: '', label: __('Choose a role', 'admin-redesign-exploration'), disabled: true },
					...EDITABLE,
				]}
				onChange={setRole}
			/>
			<ModalFooter
				onCancel={closeModal}
				onConfirm={onConfirm}
				label={__('Change role', 'admin-redesign-exploration')}
				isBusy={isBusy}
				disabled={!role}
			/>
		</div>
	);
};

/**
 * Delete, asking what happens to the content of anyone who has some, as the classic screen does.
 *
 * @param {object} props Modal props, plus the screen's dispatchers.
 * @returns {object} Modal content.
 */
const DeleteModal = ({ items, closeModal, onActionPerformed, deleteEntityRecord, notifySuccess, notifyError, onDeleted }) => {
	const hasContent = items.some((user) => (user[CONFIG.postCountField] ?? 0) > 0);
	const ids = items.map((user) => user.id);
	const [choice, setChoice] = useState('delete');
	const [reassign, setReassign] = useState('');
	const [isBusy, setIsBusy] = useState(false);

	const { records: people = [] } = useEntityRecords('root', 'user', {
		per_page: 100,
		context: 'view',
		_fields: 'id,name',
	});

	const options = useMemo(
		() => (people ?? []).filter((person) => !ids.includes(person.id)).map((person) => ({ value: String(person.id), label: person.name })),
		[people, ids],
	);

	const onConfirm = async () => {
		setIsBusy(true);
		const target = hasContent && choice === 'reassign' ? Number(reassign) : false;
		const { succeeded, failed, firstError } = await performBulk(items, (user) =>
			deleteEntityRecord('root', 'user', user.id, { force: true, reassign: target }, { throwOnError: true }),
		);
		setIsBusy(false);

		if (succeeded) {
			notifySuccess(
				succeeded === 1
					? __('User deleted.', 'admin-redesign-exploration')
					: sprintf(
							/* translators: %d: number of people. */
							_n('%d user deleted.', '%d users deleted.', succeeded, 'admin-redesign-exploration'),
							succeeded,
						),
			);
			onDeleted?.();
		}

		if (failed) {
			notifyError(firstError || __('The user could not be deleted.', 'admin-redesign-exploration'));
		}

		onActionPerformed?.(items);
		closeModal();
	};

	return (
		<div className="admin-redesign-screen__confirm">
			<p>
				{items.length === 1
					? sprintf(
							/* translators: %s: a person's name. */
							__('Delete %s? They will no longer be able to log in.', 'admin-redesign-exploration'),
							nameOf(items[0]),
						)
					: sprintf(
							/* translators: %d: number of people. */
							_n(
								'Delete %d person? They will no longer be able to log in.',
								'Delete %d people? They will no longer be able to log in.',
								items.length,
								'admin-redesign-exploration',
							),
							items.length,
						)}
			</p>
			{hasContent && (
				<>
					<RadioControl
						label={__('What should be done with their content?', 'admin-redesign-exploration')}
						selected={choice}
						options={[
							{ value: 'delete', label: __('Delete all content', 'admin-redesign-exploration') },
							{ value: 'reassign', label: __('Attribute all content to someone else', 'admin-redesign-exploration') },
						]}
						onChange={setChoice}
					/>
					{choice === 'reassign' && (
						<SelectControl
							__next40pxDefaultSize
							label={__('Attribute to', 'admin-redesign-exploration')}
							value={reassign}
							options={[{ value: '', label: __('Choose a person', 'admin-redesign-exploration'), disabled: true }, ...options]}
							onChange={setReassign}
						/>
					)}
				</>
			)}
			<ModalFooter
				onCancel={closeModal}
				onConfirm={onConfirm}
				label={__('Delete', 'admin-redesign-exploration')}
				isBusy={isBusy}
				disabled={hasContent && choice === 'reassign' && !reassign}
				destructive
			/>
		</div>
	);
};

/**
 * The actions.
 *
 * @param {object}   deps                    Screen dependencies.
 * @param {object}   deps.extras             Plugin cells and row links, by user id.
 * @param {Function} deps.saveEntityRecord   core-data dispatcher.
 * @param {Function} deps.deleteEntityRecord core-data dispatcher.
 * @param {Function} deps.notifySuccess      Snackbar.
 * @param {Function} deps.notifyError        Snackbar.
 * @param {Function} deps.onDeleted          Called after people are deleted.
 * @returns {Array} DataViews actions.
 */
export default function getActions({ extras, saveEntityRecord, deleteEntityRecord, notifySuccess, notifyError, onDeleted }) {
	const actions = [
		{
			id: 'edit',
			label: __('Edit', 'admin-redesign-exploration'),
			icon: pencil,
			isPrimary: true,
			callback: ([user]) => {
				window.location.href = editUrl(user);
			},
		},
	];

	if (CONFIG.capabilities?.promote && EDITABLE.length) {
		actions.push({
			id: 'change-role',
			label: __('Change role', 'admin-redesign-exploration'),
			supportsBulk: true,
			isEligible: (user) => !isSelf(user),
			modalHeader: __('Change role', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<ChangeRoleModal
					{...props}
					saveEntityRecord={saveEntityRecord}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
				/>
			),
		});
	}

	actions.push({
		id: 'password-reset',
		label: __('Send password reset', 'admin-redesign-exploration'),
		supportsBulk: true,
		isEligible: (user) => !isSelf(user),
		callback: async (users) => {
			const { succeeded, failed, firstError } = await performBulk(users, (user) =>
				apiFetch({ path: CONFIG.resetPath.replace('%d', user.id), method: 'POST' }),
			);

			if (succeeded) {
				notifySuccess(
					sprintf(
						/* translators: %d: number of people. */
						_n('Password reset link sent.', 'Password reset links sent to %d people.', succeeded, 'admin-redesign-exploration'),
						succeeded,
					),
				);
			}

			if (failed) {
				notifyError(firstError || __('The password reset link could not be sent.', 'admin-redesign-exploration'));
			}
		},
	});

	// One action per link plugins add to rows, offered on the rows that have it.
	const links = new Map();
	Object.values(extras).forEach((extra) =>
		(extra.actions ?? []).forEach((link) => {
			if (!links.has(link.id)) {
				links.set(link.id, link.label);
			}
		}),
	);

	links.forEach((label, id) => {
		actions.push({
			id: `plugin-${id}`,
			label,
			isEligible: (user) => (extras[user.id]?.actions ?? []).some((link) => link.id === id),
			callback: ([user]) => {
				const link = extras[user.id]?.actions?.find((entry) => entry.id === id);

				if (link) {
					window.location.href = link.url;
				}
			},
		});
	});

	if (CONFIG.capabilities?.delete) {
		actions.push({
			id: 'delete',
			label: __('Delete', 'admin-redesign-exploration'),
			icon: trash,
			isDestructive: true,
			supportsBulk: true,
			isEligible: (user) => !isSelf(user),
			modalHeader: __('Delete users', 'admin-redesign-exploration'),
			RenderModal: (props) => (
				<DeleteModal
					{...props}
					deleteEntityRecord={deleteEntityRecord}
					notifySuccess={notifySuccess}
					notifyError={notifyError}
					onDeleted={onDeleted}
				/>
			),
		});
	}

	return actions;
}
