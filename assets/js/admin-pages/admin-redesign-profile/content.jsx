/**
 * Profile and Edit User — content module.
 *
 * Core's profile form, in sections. The values go back through core's own form and handler
 * (see `ProfileScreen`): on Save they are written into that form under core's names, next to
 * every plugin's fields, and the form is submitted. A save with errors comes back here with the
 * errors under their fields and the submitted values in place.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { Button, Notice } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';
import { arrowLeft } from '@wordpress/icons';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { applyColorScheme, withColorScheme } from '../../admin-shared/color-scheme';
import { AdoptedNotices, ClassicViewLink, LegacySections, SaveBar, list } from '../../admin-shared/core-settings';
import { SchemaSections, toDataFormField, toSections, toValidity, writeClassicFields } from '../../admin-shared/schema-form';
import useNotices from '../../admin-shared/use-notices';
import AppPasswords from './app-passwords';
import '@wordpress/dataviews/build-style/style.css';
import './admin.css';

const CONFIG = window.adminRedesignProfile ?? {};
const FIELDS = list(CONFIG.fields);
const FIELD_IDS = new Set(FIELDS.map((field) => field.id));
const SECTIONS = toSections(CONFIG.sections).filter((section) => section.fields.length || section.id === 'account');
const ERRORS = list(CONFIG.errors);

/**
 * The names a person can be shown as, from what they have filled in, as core offers them.
 *
 * @param {object} values Form values.
 * @returns {Array} Select elements.
 */
const displayNameElements = (values) => {
	const first = (values.first_name ?? '').trim();
	const last = (values.last_name ?? '').trim();
	const names = [values.nickname, CONFIG.userLogin];

	if (first) {
		names.push(first);
	}

	if (last) {
		names.push(last);
	}

	if (first && last) {
		names.push(`${first} ${last}`, `${last} ${first}`);
	}

	if (CONFIG.values?.display_name && !names.includes(CONFIG.values.display_name)) {
		names.unshift(CONFIG.values.display_name);
	}

	return [...new Set(names.map((name) => (name ?? '').trim()).filter(Boolean))].map((name) => ({ value: name, label: name }));
};

/**
 * Log out other sessions, through core's own AJAX action.
 *
 * @param {object}   props               Props.
 * @param {Function} props.notifySuccess Snackbar.
 * @param {Function} props.notifyError   Snackbar.
 * @returns {object|null} The control.
 */
const Sessions = ({ notifySuccess, notifyError }) => {
	const [count, setCount] = useState(CONFIG.sessions?.count ?? 0);
	const [isBusy, setIsBusy] = useState(false);
	const others = CONFIG.isProfile ? count - 1 : count;

	if (others < 1) {
		return (
			<p className="admin-redesign-profile__hint">
				{CONFIG.isProfile
					? __('You are only logged in at this location.', 'admin-redesign-exploration')
					: __('This person is not logged in anywhere.', 'admin-redesign-exploration')}
			</p>
		);
	}

	const onClick = async () => {
		setIsBusy(true);
		const body = new FormData();
		body.append('action', 'destroy-sessions');
		body.append('nonce', CONFIG.sessions.nonce);
		body.append('user_id', CONFIG.userId);

		try {
			const response = await window.fetch(CONFIG.sessions.ajax, { method: 'POST', body, credentials: 'same-origin' });
			const result = await response.json();

			if (result?.success) {
				setCount(CONFIG.isProfile ? 1 : 0);
				notifySuccess(result.data?.message || __('Sessions destroyed.', 'admin-redesign-exploration'));
			} else {
				notifyError(result?.data?.message || __('The sessions could not be ended.', 'admin-redesign-exploration'));
			}
		} catch {
			notifyError(__('The sessions could not be ended.', 'admin-redesign-exploration'));
		}

		setIsBusy(false);
	};

	return (
		<div className="admin-redesign-profile__row">
			<Button variant="secondary" onClick={onClick} isBusy={isBusy} disabled={isBusy} accessibleWhenDisabled>
				{CONFIG.isProfile
					? __('Log out everywhere else', 'admin-redesign-exploration')
					: __('Log out everywhere', 'admin-redesign-exploration')}
			</Button>
			<p className="admin-redesign-profile__hint">
				{CONFIG.isProfile
					? sprintf(
							/* translators: %d: number of other sessions. */
							_n(
								'You are also logged in at %d other place, a phone or another computer, say.',
								'You are also logged in at %d other places, a phone or another computer, say.',
								others,
								'admin-redesign-exploration',
							),
							others,
						)
					: sprintf(
							/* translators: %d: number of sessions. */
							_n('Logged in at %d place.', 'Logged in at %d places.', others, 'admin-redesign-exploration'),
							others,
						)}
			</p>
		</div>
	);
};

/**
 * Send a password reset link (Edit User only).
 *
 * @param {object}   props               Props.
 * @param {Function} props.notifySuccess Snackbar.
 * @param {Function} props.notifyError   Snackbar.
 * @returns {object|null} The control.
 */
const PasswordReset = ({ notifySuccess, notifyError }) => {
	const [isBusy, setIsBusy] = useState(false);

	if (!CONFIG.passwordReset) {
		return null;
	}

	const onClick = async () => {
		setIsBusy(true);

		try {
			await apiFetch({ path: CONFIG.passwordReset, method: 'POST' });
			notifySuccess(__('Password reset link sent.', 'admin-redesign-exploration'));
		} catch (error) {
			notifyError(error?.message || __('The password reset link could not be sent.', 'admin-redesign-exploration'));
		}

		setIsBusy(false);
	};

	return (
		<div className="admin-redesign-profile__row">
			<Button variant="secondary" onClick={onClick} isBusy={isBusy} disabled={isBusy} accessibleWhenDisabled>
				{__('Send reset link', 'admin-redesign-exploration')}
			</Button>
			<p className="admin-redesign-profile__hint">
				{sprintf(
					/* translators: %s: a person's username. */
					__('Send %s a link to reset their password. This will not change their password, nor will it force a change.', 'admin-redesign-exploration'),
					CONFIG.userLogin,
				)}
			</p>
		</div>
	);
};

const ProfileStage = () => {
	const { notifySuccess, notifyError } = useNotices();
	const [values, setValues] = useState(() => CONFIG.values ?? {});
	const [isDirty, setIsDirty] = useState(ERRORS.length > 0);
	const [isSaving, setIsSaving] = useState(false);
	const formRef = useRef(null);

	const onLegacyChange = useCallback(() => setIsDirty(true), []);
	const noop = useCallback(() => {}, []);

	// The result of the save this page came back from.
	const announced = useRef(false);
	useEffect(() => {
		if (announced.current || !CONFIG.message) {
			return;
		}

		announced.current = true;
		(CONFIG.message.type === 'error' ? notifyError : notifySuccess)(CONFIG.message.text);
	}, [notifySuccess, notifyError]);

	const fields = useMemo(
		() =>
			FIELDS.map((field) =>
				field.id === 'display_name'
					? { ...toDataFormField(field), Edit: 'select', elements: displayNameElements(values) }
					: toDataFormField(field),
			),
		[values],
	);

	const validity = useMemo(() => toValidity(ERRORS.filter((error) => FIELD_IDS.has(error.field)), SECTIONS), []);

	/*
	 * DataForm shows a field's error once the field is touched or reports itself invalid. These
	 * come from the server, so ask every field to report, which puts each message under its own.
	 */
	const stageRef = useRef(null);
	useEffect(() => {
		if (!validity) {
			return undefined;
		}

		const timer = window.setTimeout(() => {
			stageRef.current
				?.querySelectorAll('.admin-redesign-settings-sections :is(input, textarea, select)')
				.forEach((control) => control.checkValidity());
		});

		return () => window.clearTimeout(timer);
	}, [validity]);

	// Errors about a plugin's fields go under those fields, as on the Settings screens.
	const pluginErrors = useMemo(
		() =>
			ERRORS.filter((error) => !FIELD_IDS.has(error.field)).map((error) => ({
				setting: error.field,
				code: error.field,
				message: error.message,
				type: 'error',
			})),
		[],
	);

	const onChange = useCallback(
		(changes) => {
			setValues((current) => ({ ...current, ...changes }));

			/*
			 * Your own colour scheme applies as you pick it, and is saved right away, as the
			 * classic picker does: it is a preference to look at, not a field to submit.
			 */
			if ('admin_color' in changes && CONFIG.colorScheme) {
				applyColorScheme({ scheme: changes.admin_color, ...CONFIG.colorScheme })
					.then(() => notifySuccess(__('Color scheme saved.', 'admin-redesign-exploration')))
					.catch((error) => notifyError(error.message));

				if (Object.keys(changes).length === 1) {
					return;
				}
			}

			setIsDirty(true);
		},
		[notifySuccess, notifyError],
	);

	const onSave = useCallback(() => {
		const form = formRef.current;

		if (!form) {
			notifyError(__('The profile could not be saved.', 'admin-redesign-exploration'));
			return;
		}

		setIsSaving(true);
		writeClassicFields(form, FIELDS, values);
		form.submit();
	}, [values, notifyError]);

	const renderExtra = (section) => {
		if (section.id === 'contact' && CONFIG.pendingEmail) {
			return (
				<Notice status="info" isDismissible={false} className="admin-redesign-profile__notice">
					{sprintf(
						/* translators: %s: new email address. */
						__('There is a pending change of your email to %s.', 'admin-redesign-exploration'),
						CONFIG.pendingEmail.email,
					)}{' '}
					<a href={CONFIG.pendingEmail.cancelUrl}>{__('Cancel request', 'admin-redesign-exploration')}</a>
				</Notice>
			);
		}

		if (section.id === 'account') {
			return (
				<div className="admin-redesign-profile__account">
					<PasswordReset notifySuccess={notifySuccess} notifyError={notifyError} />
					<Sessions notifySuccess={notifySuccess} notifyError={notifyError} />
				</div>
			);
		}

		return null;
	};

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Profile', 'admin-redesign-exploration')}
			actions={
				<>
					{!!CONFIG.backUrl && (
						<Button variant="tertiary" icon={arrowLeft} href={CONFIG.backUrl}>
							{__('All users', 'admin-redesign-exploration')}
						</Button>
					)}
					<ClassicViewLink url={CONFIG.classicUrl} />
				</>
			}
			footer={<SaveBar isDirty={isDirty} isSaving={isSaving} onSave={onSave} />}
		>
			<div ref={stageRef} className="admin-redesign-core-settings admin-redesign-profile">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />

				<div className="admin-redesign-profile__identity">
					{!!CONFIG.avatar && <img className="admin-redesign-profile__avatar" src={CONFIG.avatar} alt="" />}
					<div>
						<p className="admin-redesign-profile__name">{CONFIG.displayName}</p>
						<p className="admin-redesign-profile__login">{CONFIG.userLogin}</p>
					</div>
				</div>

				{ERRORS.length > 0 && (
					<Notice status="error" isDismissible={false} className="admin-redesign-profile__notice">
						<p>
							{sprintf(
								/* translators: %d: number of problems. */
								_n(
									'The profile wasn’t saved. %d thing needs fixing:',
									'The profile wasn’t saved. %d things need fixing:',
									ERRORS.length,
									'admin-redesign-exploration',
								),
								ERRORS.length,
							)}
						</p>
						<ul>
							{ERRORS.map((error) => (
								<li key={`${error.field}-${error.message}`}>{error.message}</li>
							))}
						</ul>
					</Notice>
				)}

				<SchemaSections
					sections={SECTIONS}
					fields={fields}
					data={values}
					onChange={onChange}
					validity={validity}
					renderExtra={renderExtra}
				/>

				{!!CONFIG.appPasswords && (
					<div className="admin-redesign-settings-sections">
						<AppPasswords
							path={CONFIG.appPasswords}
							isProfile={CONFIG.isProfile}
							notifySuccess={notifySuccess}
							notifyError={notifyError}
						/>
					</div>
				)}

				<LegacySections
					legacyElementId={CONFIG.legacyElementId}
					settingsErrors={pluginErrors}
					onChange={onLegacyChange}
					onErrors={noop}
					formRef={formRef}
				/>
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(ProfileStage);
