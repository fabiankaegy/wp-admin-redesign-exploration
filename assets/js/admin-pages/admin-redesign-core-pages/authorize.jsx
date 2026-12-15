/**
 * Authorize Application: an app asks for an application password.
 *
 * Core's file has already validated the request, or ended in `wp_die()`, by the time this
 * draws. Approving and rejecting do exactly what core's `auth-app.js` does: the same REST
 * route, through `wp.apiRequest` when core loaded it, and the same `wp.hooks` filter and
 * actions, so a plugin that listens to them sees no difference. With a success URL the password
 * goes to the app in the redirect; without one it is shown here, once.
 */

import { __, sprintf } from '@wordpress/i18n';
import { createInterpolateElement, useState } from '@wordpress/element';
import { Button, Notice, TextControl } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import SettingsSection from '../../admin-shared/settings-section';
import { AdoptedNotices, ClassicViewLink } from '../../admin-shared/core-settings';
import { useAdopt, useCoreMarkup } from './adopt';

const hooks = () => window.wp?.hooks;

/**
 * POST the new password, as `auth-app.js` does: `wp.apiRequest` (whose jqXHR the hooks pass on)
 * when it is there, apiFetch otherwise.
 *
 * @param {object} data Request body.
 * @returns {Promise<{response: object, textStatus: string, jqXHR: object|null}>} The result.
 */
const createPassword = (data) => {
	const path = '/wp/v2/users/me/application-passwords?_locale=user';

	if (window.wp?.apiRequest) {
		return new Promise((resolve, reject) => {
			window.wp
				.apiRequest({ path, method: 'POST', data })
				.done((response, textStatus, jqXHR) => resolve({ response, textStatus, jqXHR }))
				.fail((jqXHR, textStatus, errorThrown) => reject({ jqXHR, textStatus, errorThrown }));
		});
	}

	return apiFetch({ path, method: 'POST', data }).then(
		(response) => ({ response, textStatus: 'success', jqXHR: null }),
		(error) =>
			Promise.reject({
				jqXHR: { responseJSON: error },
				textStatus: 'error',
				errorThrown: error?.message,
			}),
	);
};

/**
 * Where a button sends you, as core's screen says it.
 *
 * @param {object} props      Props.
 * @param {string} props.url  The URL, or empty.
 * @param {string} props.none What happens without one.
 * @returns {object} The sentence.
 */
const Destination = ({ url, none }) =>
	url
		? createInterpolateElement(
				sprintf(
					/* translators: %s: The URL the user is being redirected to. */
					__('You will be sent to %s', 'admin-redesign-exploration'),
					'<code />',
				),
				{ code: <code className="admin-redesign-authorize__url">{url}</code> },
			)
		: none;

/**
 * @param {object} props        Props.
 * @param {object} props.config The screen's config.
 * @returns {object} The screen.
 */
export default function Authorize({ config }) {
	const [name, setName] = useState(config.appName ?? '');
	const [status, setStatus] = useState('idle');
	const [error, setError] = useState('');
	const [created, setCreated] = useState(null);

	// What plugins printed on `wp_authorize_application_password_form`, between core's name field
	// and its buttons, moved into the page.
	const form = useCoreMarkup('form:has(> input[name="action"][value="authorize_application_password"])');
	const [extras] = useState(() => {
		if (!form) {
			return null;
		}

		const wrapper = document.createElement('div');
		let after = false;

		Array.from(form.children).forEach((node) => {
			if (node.matches('.form-field')) {
				after = true;
			} else if (node.matches('#approve, #reject, #description-approve, #description-reject, input[type="hidden"]')) {
				after = false;
			} else if (after) {
				wrapper.appendChild(node);
			}
		});

		return wrapper.childElementCount > 0 ? wrapper : null;
	});
	const extrasRef = useAdopt(extras);

	const context = {
		userLogin: config.userLogin,
		successUrl: config.successUrl,
		rejectUrl: config.rejectUrl ?? config.dashboardUrl,
	};

	const onApprove = async () => {
		if (!name.trim()) {
			document.getElementById('admin-redesign-authorize-name')?.focus();
			return;
		}

		setStatus('busy');
		setError('');

		let request = { name: name.trim() };

		if (config.appId) {
			request.app_id = config.appId;
		}

		request = hooks()?.applyFilters('wp_application_passwords_approve_app_request', request, context) ?? request;

		try {
			const { response, textStatus, jqXHR } = await createPassword(request);

			hooks()?.doAction('wp_application_passwords_approve_app_request_success', response, textStatus, jqXHR);

			if (config.successUrl) {
				// Built as `auth-app.js` builds it, so the app gets the same URL either way.
				const raw = config.successUrl;
				setStatus('redirecting');
				window.location =
					raw +
					(raw.indexOf('?') === -1 ? '?' : '&') +
					'site_url=' +
					encodeURIComponent(config.siteUrl) +
					'&user_login=' +
					encodeURIComponent(config.userLogin) +
					'&password=' +
					encodeURIComponent(response.password);
				return;
			}

			setCreated(response);
			setStatus('done');
		} catch (failure) {
			const { jqXHR, textStatus, errorThrown } = failure ?? {};
			const body = jqXHR?.responseJSON ?? null;

			setError(body?.message || errorThrown || __('The application password could not be created.', 'admin-redesign-exploration'));
			setStatus('idle');
			hooks()?.doAction('wp_application_passwords_approve_app_request_error', body, textStatus, errorThrown, jqXHR);
		}
	};

	const onReject = () => {
		hooks()?.doAction('wp_application_passwords_reject_app', context);
		setStatus('redirecting');
		window.location = config.rejectUrl || config.dashboardUrl;
	};

	const isBusy = status === 'busy' || status === 'redirecting';

	return (
		<AdminPageLayout
			title={config.title}
			description={__('An application would like to connect to your account.', 'admin-redesign-exploration')}
			actions={<ClassicViewLink url={config.classicUrl} />}
			footer={
				created ? null : (
					<>
						<span className="admin-redesign-core-settings__status" aria-live="polite">
							{status === 'redirecting' ? __('Redirecting…', 'admin-redesign-exploration') : ''}
						</span>
						<Button variant="tertiary" onClick={onReject} disabled={isBusy} accessibleWhenDisabled>
							{__('No, I do not approve of this connection', 'admin-redesign-exploration')}
						</Button>
						<Button variant="primary" onClick={onApprove} isBusy={status === 'busy'} disabled={isBusy} accessibleWhenDisabled>
							{__('Yes, I approve of this connection', 'admin-redesign-exploration')}
						</Button>
					</>
				)
			}
		>
			<div className="admin-redesign-core-page admin-redesign-authorize">
				<AdoptedNotices />
				{error && (
					<Notice status="error" isDismissible={false}>
						{error}
					</Notice>
				)}
				<div className="admin-redesign-settings-sections">
					<SettingsSection
						id="authorize-request"
						title={config.appName || __('An application', 'admin-redesign-exploration')}
						description={
							created
								? __(
										'You approved this connection. Enter the password into the application now; it is shown only once.',
										'admin-redesign-exploration',
									)
								: config.appName
									? createInterpolateElement(
											sprintf(
												/* translators: %s: Application name. */
												__(
													'Would you like to give the application identifying itself as %s access to your account? You should only do this if you trust the application in question.',
													'admin-redesign-exploration',
												),
												'<strong />',
											),
											{ strong: <strong>{config.appName}</strong> },
										)
									: __(
											'Would you like to give this application access to your account? You should only do this if you trust the application in question.',
											'admin-redesign-exploration',
										)
						}
					>
						{created ? (
							<Notice status="success" isDismissible={false} className="admin-redesign-authorize__password">
								<p>
									<label htmlFor="new-application-password-value">
										{createInterpolateElement(
											sprintf(
												/* translators: %s: Application name. */
												__('Your new password for %s is:', 'admin-redesign-exploration'),
												'<strong />',
											),
											{ strong: <strong>{created.name}</strong> },
										)}
									</label>
								</p>
								<p>
									<input
										id="new-application-password-value"
										className="admin-redesign-profile__new-password"
										type="text"
										readOnly
										value={created.password}
										// eslint-disable-next-line jsx-a11y/no-autofocus -- the one thing on the page now, and shown once.
										autoFocus
										onFocus={(event) => event.target.select()}
									/>
								</p>
								<p>{__('Be sure to save this in a safe location. You will not be able to retrieve it.', 'admin-redesign-exploration')}</p>
								<div className="admin-redesign-authorize__done">
									<Button variant="secondary" href={config.profileUrl}>
										{__('Manage application passwords', 'admin-redesign-exploration')}
									</Button>
									<Button variant="tertiary" href={config.dashboardUrl}>
										{__('Go to Dashboard', 'admin-redesign-exploration')}
									</Button>
								</div>
							</Notice>
						) : (
							<div className="admin-redesign-authorize__fields">
								<TextControl
									__next40pxDefaultSize
									id="admin-redesign-authorize-name"
									label={__('New Application Password Name', 'admin-redesign-exploration')}
									value={name}
									onChange={setName}
									required
								/>
								<div ref={extrasRef} className="admin-redesign-authorize__extras" hidden={!extras} />
							</div>
						)}
					</SettingsSection>
					{!created && (
						<SettingsSection
							id="authorize-destination"
							title={__('What happens next', 'admin-redesign-exploration')}
							description={__(
								'The application gets a password only if you approve. You can revoke it from your profile at any time.',
								'admin-redesign-exploration',
							)}
						>
							<dl className="admin-redesign-authorize__outcomes">
								<dt>{__('If you approve', 'admin-redesign-exploration')}</dt>
								<dd>
									<Destination
										url={config.approveShown}
										none={__(
											'You will be given a password to manually enter into the application in question.',
											'admin-redesign-exploration',
										)}
									/>
								</dd>
								<dt>{__('If you do not approve', 'admin-redesign-exploration')}</dt>
								<dd>
									<Destination
										url={config.rejectUrl}
										none={__('You will be returned to the WordPress Dashboard, and no changes will be made.', 'admin-redesign-exploration')}
									/>
								</dd>
							</dl>
						</SettingsSection>
					)}
				</div>
			</div>
		</AdminPageLayout>
	);
}
