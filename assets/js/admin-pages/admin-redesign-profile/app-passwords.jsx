/**
 * Application passwords, over core's REST routes (`/wp/v2/users/{id}/application-passwords`):
 * the ones that exist, adding one (its password is shown once), and revoking.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useState } from '@wordpress/element';
import { Button, Notice, TextControl } from '@wordpress/components';
import { dateI18n, getSettings } from '@wordpress/date';
import apiFetch from '@wordpress/api-fetch';

import SettingsSection from '../../admin-shared/settings-section';

const formatDate = (value) => (value ? dateI18n(getSettings().formats.date, value) : '—');

/**
 * The section.
 *
 * @param {object}   props               Props.
 * @param {string}   props.path          REST collection path.
 * @param {boolean}  props.isProfile     Whether it is the person's own account.
 * @param {Function} props.notifySuccess Snackbar.
 * @param {Function} props.notifyError   Snackbar.
 * @returns {object} The section.
 */
export default function AppPasswords({ path, isProfile, notifySuccess, notifyError }) {
	const [items, setItems] = useState(null);
	const [name, setName] = useState('');
	const [created, setCreated] = useState(null);
	const [isBusy, setIsBusy] = useState(false);

	const load = useCallback(() => {
		apiFetch({ path })
			.then(setItems)
			.catch((error) => {
				setItems([]);
				notifyError(error?.message || __('Application passwords could not be loaded.', 'admin-redesign-exploration'));
			});
	}, [path, notifyError]);

	useEffect(load, [load]);

	const onCreate = async () => {
		setIsBusy(true);

		try {
			const result = await apiFetch({ path, method: 'POST', data: { name: name.trim() } });
			setCreated(result);
			setName('');
			load();
		} catch (error) {
			notifyError(error?.message || __('The application password could not be added.', 'admin-redesign-exploration'));
		}

		setIsBusy(false);
	};

	const onRevoke = async (item) => {
		try {
			await apiFetch({ path: `${path}/${item.uuid}`, method: 'DELETE' });
			notifySuccess(__('Application password revoked.', 'admin-redesign-exploration'));
			load();
		} catch (error) {
			notifyError(error?.message || __('The application password could not be revoked.', 'admin-redesign-exploration'));
		}
	};

	const onRevokeAll = async () => {
		// eslint-disable-next-line no-alert -- the same confirmation core's screen asks.
		if (!window.confirm(__('Are you sure you want to revoke all passwords? This action cannot be undone.', 'admin-redesign-exploration'))) {
			return;
		}

		try {
			await apiFetch({ path, method: 'DELETE' });
			notifySuccess(__('All application passwords revoked.', 'admin-redesign-exploration'));
			load();
		} catch (error) {
			notifyError(error?.message || __('The application passwords could not be revoked.', 'admin-redesign-exploration'));
		}
	};

	return (
		<SettingsSection
			id="application-passwords"
			title={__('Application passwords', 'admin-redesign-exploration')}
			description={
				isProfile
					? __('Let an app or a service work with this site as you, without your password. Revoke one to cut it off.', 'admin-redesign-exploration')
					: __('Let an app or a service work with this site as this person, without their password. Revoke one to cut it off.', 'admin-redesign-exploration')
			}
		>
			<div className="admin-redesign-profile__app-passwords">
				{created?.password && (
					<Notice status="success" onRemove={() => setCreated(null)}>
						<p>
							{sprintf(
								/* translators: %s: application password name. */
								__('Your new password for %s is:', 'admin-redesign-exploration'),
								created.name,
							)}
						</p>
						<p>
							<input
								className="admin-redesign-profile__new-password"
								type="text"
								readOnly
								value={created.password}
								onFocus={(event) => event.target.select()}
							/>
						</p>
						<p>{__('Be sure to save it somewhere safe. You will not be able to see it again.', 'admin-redesign-exploration')}</p>
					</Notice>
				)}

				<div className="admin-redesign-profile__app-passwords-add">
					<TextControl
						__next40pxDefaultSize
						label={__('New application password name', 'admin-redesign-exploration')}
						help={__('Required to create an application password, but not to update the user.', 'admin-redesign-exploration')}
						value={name}
						onChange={setName}
					/>
					<Button variant="secondary" onClick={onCreate} isBusy={isBusy} disabled={!name.trim() || isBusy} accessibleWhenDisabled>
						{__('Add application password', 'admin-redesign-exploration')}
					</Button>
				</div>

				{!!items?.length && (
					<>
						<table className="admin-redesign-profile__app-passwords-list">
							<thead>
								<tr>
									<th>{__('Name', 'admin-redesign-exploration')}</th>
									<th>{__('Created', 'admin-redesign-exploration')}</th>
									<th>{__('Last used', 'admin-redesign-exploration')}</th>
									<th>
										<span className="screen-reader-text">{__('Revoke', 'admin-redesign-exploration')}</span>
									</th>
								</tr>
							</thead>
							<tbody>
								{items.map((item) => (
									<tr key={item.uuid}>
										<td>{item.name}</td>
										<td>{formatDate(item.created)}</td>
										<td>{formatDate(item.last_used)}</td>
										<td>
											<Button variant="tertiary" isDestructive onClick={() => onRevoke(item)}>
												{__('Revoke', 'admin-redesign-exploration')}
											</Button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						{items.length > 1 && (
							<Button variant="tertiary" isDestructive onClick={onRevokeAll}>
								{__('Revoke all application passwords', 'admin-redesign-exploration')}
							</Button>
						)}
					</>
				)}
			</div>
		</SettingsSection>
	);
}
