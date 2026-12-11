/**
 * Settings → General — content module.
 *
 * Core's own fields are a DataForm over the `root/site` entity (`/wp/v2/settings`), in cards
 * grouped by what someone comes here to do. What other plugins added through the Settings API
 * is classic markup PHP printed into the document, one card per section; this module moves that
 * form into the page and leaves it alone, so the scripts that bound to it keep working.
 *
 * One Save button runs both save paths in order: the REST write for core fields, then, when
 * the classic form changed, a native submit of that form to `options.php`. That request
 * redirects back here, and whatever `add_settings_error()` reported arrives as an ordinary
 * admin notice, which `AdoptedNotices` moves into the page. Core's "Settings saved." becomes
 * a snackbar, the same confirmation a REST-only save gets.
 */

import { createInterpolateElement, useState, useCallback, useEffect, useMemo, useRef } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { Button, Spinner } from '@wordpress/components';
import { dateI18n } from '@wordpress/date';
import { __, _n, sprintf } from '@wordpress/i18n';
import { DataForm } from '@wordpress/dataviews';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import useNotices from '../../admin-shared/use-notices';
import '@wordpress/dataviews/build-style/style.css';
import './admin.css';

const CONFIG = window.adminRedesignGeneralSettings ?? {};

const CUSTOM = 'custom';

/** `/wp/v2/settings` reports English as `en_US`, but `sanitize_option( 'WPLANG' )` only keeps `''`. */
const ENGLISH = 'en_US';

const list = (value) => (Array.isArray(value) ? value : []);

const DATE_FORMATS = list(CONFIG.dateFormats);
const TIME_FORMATS = list(CONFIG.timeFormats);

const isPreset = (formats, value) => formats.some((format) => format.value === value);

/**
 * The classic select's value for a site on a fixed UTC offset: `UTC+5.5`, `UTC-6`, `UTC+0`.
 *
 * @param {number|string} offset Stored `gmt_offset`.
 * @returns {string} Select value.
 */
const offsetToValue = (offset) => {
	const number = Number(offset) || 0;

	return `UTC${number >= 0 ? '+' : ''}${number}`;
};

/**
 * A PHP date format rendered for now, or '' when it can't be.
 *
 * @param {string}        format   PHP date format.
 * @param {string|number} timezone Named zone, or a UTC offset in hours.
 * @returns {string} The formatted date.
 */
const preview = (format, timezone) => {
	if (!format) {
		return '';
	}

	try {
		return dateI18n(format, new Date(), timezone);
	} catch {
		return '';
	}
};

/**
 * Short fields that belong together, side by side and top-aligned so a description under one
 * doesn't push the other off its baseline.
 *
 * @param {string}   id       Row id.
 * @param {string[]} children Field ids.
 * @returns {object} DataForm combined field.
 */
const row = (id, children) => ({
	id,
	layout: { type: 'row', alignment: 'start' },
	children,
});

/**
 * Link to a WordPress documentation article, for a section description.
 *
 * @param {string} href Article URL.
 * @returns {object} The link element, for `createInterpolateElement`.
 */
const docLink = (href) => (
	// The interpolated text is the link's content.
	// eslint-disable-next-line jsx-a11y/anchor-has-content
	<a href={href} target="_blank" rel="noreferrer" />
);

/**
 * The page's sections, in the admin-redesign settings pattern (Gutenberg #63624): a title and
 * a sentence on what the section is for on the left, its fields on the right. Each section is
 * its own DataForm over the same record.
 */
const SECTIONS = [
	{
		id: 'site',
		title: __('Site', 'admin-redesign-exploration'),
		description: __(
			'How your site introduces itself, in browser tabs, search results and wherever your theme shows its name.',
			'admin-redesign-exploration',
		),
		fields: ['title', 'description'],
	},
	{
		id: 'addresses',
		title: __('Addresses', 'admin-redesign-exploration'),
		description: createInterpolateElement(
			__(
				'Where WordPress and your site live, and where site notices go. The two addresses only differ when you <a>give WordPress its own directory</a>.',
				'admin-redesign-exploration',
			),
			{ a: docLink('https://developer.wordpress.org/advanced-administration/server/wordpress-in-directory/') },
		),
		fields: ['url', 'home', 'adminEmail'],
	},
	!CONFIG.isMultisite && {
		id: 'membership',
		title: __('Membership', 'admin-redesign-exploration'),
		description: __(
			'Whether visitors can create their own accounts, and the role every new account starts with.',
			'admin-redesign-exploration',
		),
		fields: ['users_can_register', 'default_role'],
	},
	{
		id: 'region',
		title: __('Language and region', 'admin-redesign-exploration'),
		description: __(
			'The language of your site and its admin, and the timezone posts are scheduled in.',
			'admin-redesign-exploration',
		),
		fields: [row('language-row', ['language', 'start_of_week']), 'timezone'],
	},
	{
		id: 'formats',
		title: __('Date and time', 'admin-redesign-exploration'),
		description: createInterpolateElement(
			__(
				'How dates and times are written across your site. Read about <a>date and time formatting</a>.',
				'admin-redesign-exploration',
			),
			{ a: docLink('https://wordpress.org/documentation/article/customize-date-and-time-format/') },
		),
		fields: [
			row('format-row', ['dateFormat', 'timeFormat']),
			row('custom-format-row', ['dateFormatCustom', 'timeFormatCustom']),
		],
	},
].filter(Boolean);

/**
 * One section of the pattern: intro column, fields column.
 *
 * @param {object} props             Component props.
 * @param {string} props.id          Section id, for the heading's id.
 * @param {string} props.title       Section title.
 * @param {object} props.description Section description.
 * @param {object} props.children    The fields.
 * @returns {object} The section.
 */
const SettingsSection = ({ id, title, description, children }) => (
	<section className="admin-redesign-settings-section" aria-labelledby={`section-${id}`}>
		<div className="admin-redesign-settings-section__intro">
			<h2 id={`section-${id}`} className="admin-redesign-settings-section__title">
				{title}
			</h2>
			{description && <p className="admin-redesign-settings-section__description">{description}</p>}
		</div>
		<div className="admin-redesign-settings-section__fields">{children}</div>
	</section>
);

/**
 * The fields. Built per render because a few descriptions show live values: the local time
 * for the chosen timezone, and the preview of a custom format.
 *
 * @param {object} data Form data.
 * @returns {Array} DataForm fields.
 */
const buildFields = (data) => {
	const zone = data.timezone?.startsWith('UTC') ? Number(data.timezone.slice(3)) || 0 : data.timezone;
	const localTime = preview(data.timeFormatCustom || 'g:i a', zone);

	return [
		{
			id: 'title',
			label: __('Site title', 'admin-redesign-exploration'),
			type: 'text',
		},
		{
			id: 'description',
			label: __('Tagline', 'admin-redesign-exploration'),
			description: __('In a few words, explain what this site is about.', 'admin-redesign-exploration'),
			type: 'text',
		},
		{
			id: 'url',
			label: __('WordPress address', 'admin-redesign-exploration'),
			type: 'url',
			readOnly: !!CONFIG.locks?.url,
			description: CONFIG.locks?.url
				? __('Set by WP_SITEURL in wp-config.php.', 'admin-redesign-exploration')
				: __('Where the WordPress files live.', 'admin-redesign-exploration'),
		},
		{
			id: 'home',
			label: __('Site address', 'admin-redesign-exploration'),
			type: 'url',
			readOnly: !!CONFIG.locks?.home,
			description: CONFIG.locks?.home
				? __('Set by WP_HOME in wp-config.php.', 'admin-redesign-exploration')
				: __(
						'Where visitors reach your site. Usually the same as the WordPress address.',
						'admin-redesign-exploration',
					),
		},
		{
			id: 'adminEmail',
			label: __('Administration email', 'admin-redesign-exploration'),
			type: 'email',
			description: CONFIG.pendingAdminEmail
				? sprintf(
						/* translators: %s: email address waiting for confirmation. */
						__('Waiting for %s to confirm the change.', 'admin-redesign-exploration'),
						CONFIG.pendingAdminEmail,
					)
				: __(
						'For site notifications. A new address only takes over once it is confirmed from its inbox.',
						'admin-redesign-exploration',
					),
		},
		{
			id: 'users_can_register',
			label: __('Anyone can register', 'admin-redesign-exploration'),
			description: __('Adds a registration link to the login screen.', 'admin-redesign-exploration'),
			type: 'boolean',
			Edit: 'toggle',
		},
		{
			id: 'default_role',
			label: __('Default role for new users', 'admin-redesign-exploration'),
			type: 'text',
			Edit: 'select',
			elements: list(CONFIG.roles),
		},
		{
			id: 'language',
			label: __('Site language', 'admin-redesign-exploration'),
			type: 'text',
			Edit: 'select',
			elements: list(CONFIG.languages),
		},
		{
			id: 'timezone',
			label: __('Timezone', 'admin-redesign-exploration'),
			description: localTime
				? sprintf(
						/* translators: %s: the current time in the chosen timezone. */
						__('It is %s there now. Pick a city in your timezone, or a UTC offset.', 'admin-redesign-exploration'),
						localTime,
					)
				: __('Pick a city in your timezone, or a UTC offset.', 'admin-redesign-exploration'),
			type: 'text',
			Edit: 'combobox',
			elements: list(CONFIG.timezones),
		},
		{
			id: 'start_of_week',
			label: __('Week starts on', 'admin-redesign-exploration'),
			type: 'integer',
			Edit: 'select',
			elements: list(CONFIG.weekdays),
		},
		{
			id: 'dateFormat',
			label: __('Date format', 'admin-redesign-exploration'),
			type: 'text',
			Edit: 'select',
			elements: [...DATE_FORMATS, { value: CUSTOM, label: __('Custom…', 'admin-redesign-exploration') }],
		},
		{
			id: 'dateFormatCustom',
			label: __('Custom date format', 'admin-redesign-exploration'),
			type: 'text',
			description: sprintf(
				/* translators: %s: the custom date format applied to today. */
				__('Shows as: %s', 'admin-redesign-exploration'),
				preview(data.dateFormatCustom, zone) || '—',
			),
			isVisible: (item) => item.dateFormat === CUSTOM,
		},
		{
			id: 'timeFormat',
			label: __('Time format', 'admin-redesign-exploration'),
			type: 'text',
			Edit: 'select',
			elements: [...TIME_FORMATS, { value: CUSTOM, label: __('Custom…', 'admin-redesign-exploration') }],
		},
		{
			id: 'timeFormatCustom',
			label: __('Custom time format', 'admin-redesign-exploration'),
			type: 'text',
			description: sprintf(
				/* translators: %s: the custom time format applied to now. */
				__('Shows as: %s', 'admin-redesign-exploration'),
				preview(data.timeFormatCustom, zone) || '—',
			),
			isVisible: (item) => item.timeFormat === CUSTOM,
		},
	];
};

/**
 * Admin notices printed by PHP (plugin notices, `settings_errors()` after a save), moved into
 * the page. The boot page's critical CSS hides everything else in `#wpbody-content`.
 *
 * Core's own "Settings saved." is turned into a snackbar instead, so a save confirms itself the
 * same way whichever path it took. `inline` keeps common.js from moving the rest again.
 *
 * @returns {object} The notices region.
 */
const AdoptedNotices = () => {
	const ref = useRef(null);
	const { notifySuccess } = useNotices();

	useEffect(() => {
		const region = ref.current;
		const mount = region?.closest('.boot-layout-container');

		if (!region) {
			return;
		}

		document
			.querySelectorAll('#wpbody-content div.notice, #wpbody-content div.error, #wpbody-content div.updated')
			.forEach((notice) => {
				// `.hide-if-js` is the page's own no-JavaScript fallback.
				if (
					mount?.contains(notice) ||
					notice.closest(`#${CONFIG.legacyElementId}`) ||
					notice.closest('.hide-if-js')
				) {
					return;
				}

				if (notice.id === 'setting-error-settings_updated' && notice.classList.contains('notice-success')) {
					notifySuccess(notice.textContent.replace(/Dismiss this notice\.?/, '').trim());
					notice.remove();
					return;
				}

				notice.classList.add('inline');
				region.appendChild(notice);
			});
	}, [notifySuccess]);

	return <div ref={ref} className="admin-redesign-general-settings__notices" />;
};

/**
 * Put each settings error from the last classic save under the field it is about.
 *
 * `add_settings_error()` names a setting, which is normally the option, which is normally the
 * field's `name`. When that field is in the plugin form, the message goes under its control,
 * before the help text (Gutenberg #63624: errors come first for screen reader users), the
 * control is marked invalid, and core's copy of the message is removed from the notices.
 * Errors that match no field stay as notices.
 *
 * @param {HTMLFormElement} form The plugin form.
 * @returns {HTMLElement[]} The controls now marked invalid, in page order.
 */
const placeInlineErrors = (form) => {
	const invalid = [];

	list(CONFIG.settingsErrors).forEach((error) => {
		if (error.type !== 'error' || !error.setting) {
			return;
		}

		const name = CSS.escape(error.setting);
		const control = form.querySelector(`[name="${name}"], [name^="${name}["]`);
		const cell = control?.closest('td');

		if (!control || !cell) {
			return;
		}

		const message = document.createElement('p');
		message.className = 'admin-redesign-field-error';
		message.id = `admin-redesign-error-${error.setting}`;
		message.textContent = error.message;

		const help = cell.querySelector(':scope > .description:not(span)');
		cell.insertBefore(message, help ?? null);

		control.setAttribute('aria-invalid', 'true');
		control.setAttribute(
			'aria-describedby',
			[message.id, control.getAttribute('aria-describedby')].filter(Boolean).join(' '),
		);

		document.getElementById(`setting-error-${error.code}`)?.remove();
		invalid.push(control);
	});

	return invalid;
};

/**
 * The classic sections, adopted: the server-rendered form is MOVED here, not copied, so
 * plugin event handlers bound to it survive. PHP already printed it in the page's section
 * layout. Reports the first edit so the Save button knows the form needs submitting, and the
 * fields that came back with an error.
 *
 * @param {object}   props          Component props.
 * @param {Function} props.onChange Called once the classic form is edited.
 * @param {Function} props.onErrors Called with the controls marked invalid.
 * @param {object}   props.formRef  Receives the classic `<form>`.
 * @returns {object} The host element.
 */
const LegacySections = ({ onChange, onErrors, formRef }) => {
	const ref = useRef(null);

	useEffect(() => {
		const element = document.getElementById(CONFIG.legacyElementId);
		const host = ref.current;

		if (!element || !host) {
			return undefined;
		}

		host.appendChild(element);
		element.hidden = false;

		const form = element.querySelector('form');
		formRef.current = form;

		if (form) {
			onErrors(placeInlineErrors(form));
		}

		form?.addEventListener('input', onChange);
		form?.addEventListener('change', onChange);

		return () => {
			form?.removeEventListener('input', onChange);
			form?.removeEventListener('change', onChange);
		};
	}, [onChange, onErrors, formRef]);

	return <div ref={ref} className="admin-redesign-general-settings__legacy" />;
};

/**
 * The summary at the top of the page when settings further down came back with an error.
 *
 * @param {object}        props         Component props.
 * @param {HTMLElement[]} props.invalid Controls marked invalid.
 * @returns {object|null} The summary.
 */
const ErrorSummary = ({ invalid }) => {
	if (invalid.length === 0) {
		return null;
	}

	return (
		<div className="admin-redesign-general-settings__summary notice notice-error inline" role="alert">
			<p>
				{sprintf(
					/* translators: %d: number of settings that were not saved. */
					_n(
						'%d setting wasn’t saved. The reason is shown under it.',
						'%d settings weren’t saved. The reasons are shown under them.',
						invalid.length,
						'admin-redesign-exploration',
					),
					invalid.length,
				)}{' '}
				<Button
					variant="link"
					onClick={() => {
						invalid[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
						invalid[0].focus({ preventScroll: true });
					}}
				>
					{_n('Go to it', 'Go to the first one', invalid.length, 'admin-redesign-exploration')}
				</Button>
			</p>
		</div>
	);
};

const GeneralSettingsStage = () => {
	const { record, edits, hasResolved, isRestDirty } = useSelect((select) => {
		const core = select('core');

		return {
			record: core.getEditedEntityRecord('root', 'site'),
			edits: core.getEntityRecordEdits('root', 'site') ?? {},
			hasResolved: core.hasFinishedResolution('getEntityRecord', ['root', 'site']),
			isRestDirty: core.hasEditsForEntityRecord('root', 'site'),
		};
	}, []);

	const { editEntityRecord, saveEditedEntityRecord } = useDispatch('core');
	const { notifySuccess, notifyError } = useNotices();

	const [isLegacyDirty, setIsLegacyDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [customFormats, setCustomFormats] = useState({ date: false, time: false });
	const legacyFormRef = useRef(null);

	const [invalidControls, setInvalidControls] = useState([]);

	const onLegacyChange = useCallback(() => setIsLegacyDirty(true), []);

	const formData = useMemo(() => {
		if (!record) {
			return {};
		}

		const dateFormat = record.date_format ?? '';
		const timeFormat = record.time_format ?? '';

		return {
			title: record.title ?? '',
			description: record.description ?? '',
			url: record.url ?? '',
			home: record.home ?? '',
			adminEmail: 'new_admin_email' in edits ? record.new_admin_email : record.email,
			users_can_register: !!record.users_can_register,
			default_role: record.default_role ?? '',
			language: record.language || ENGLISH,
			timezone: record.timezone || offsetToValue(record.gmt_offset),
			dateFormat: customFormats.date || !isPreset(DATE_FORMATS, dateFormat) ? CUSTOM : dateFormat,
			dateFormatCustom: dateFormat,
			timeFormat: customFormats.time || !isPreset(TIME_FORMATS, timeFormat) ? CUSTOM : timeFormat,
			timeFormatCustom: timeFormat,
			start_of_week: record.start_of_week,
		};
	}, [record, edits, customFormats]);

	const fields = useMemo(() => buildFields(formData), [formData]);

	/*
	 * Form ids to `/wp/v2/settings` keys. Most are the same; the rest are the conversions
	 * `options.php` does for the classic screen.
	 */
	const onChange = useCallback(
		(changes) => {
			const next = {};

			Object.entries(changes).forEach(([id, value]) => {
				switch (id) {
					case 'adminEmail':
						next.new_admin_email = value;
						break;
					case 'language':
						next.language = value === ENGLISH ? '' : value;
						break;
					case 'timezone':
						if (!value) {
							break;
						}
						if (String(value).startsWith('UTC')) {
							next.timezone = '';
							next.gmt_offset = Number(String(value).slice(3)) || 0;
						} else {
							next.timezone = value;
						}
						break;
					case 'dateFormat':
					case 'timeFormat': {
						const key = id === 'dateFormat' ? 'date' : 'time';
						setCustomFormats((current) => ({ ...current, [key]: value === CUSTOM }));
						if (value !== CUSTOM) {
							next[`${key}_format`] = value;
						}
						break;
					}
					case 'dateFormatCustom':
						next.date_format = value;
						break;
					case 'timeFormatCustom':
						next.time_format = value;
						break;
					default:
						next[id] = value;
				}
			});

			if (Object.keys(next).length > 0) {
				editEntityRecord('root', 'site', undefined, next);
			}
		},
		[editEntityRecord],
	);

	const onSave = useCallback(async () => {
		setIsSaving(true);

		if (isRestDirty) {
			try {
				await saveEditedEntityRecord('root', 'site', undefined, { throwOnError: true });
			} catch (error) {
				setIsSaving(false);
				notifyError(error?.message || __('The settings could not be saved.', 'admin-redesign-exploration'));
				return;
			}
		}

		// options.php saves, then redirects back here with its notices.
		if (isLegacyDirty && legacyFormRef.current) {
			legacyFormRef.current.submit();
			return;
		}

		setIsSaving(false);
		notifySuccess(__('Settings saved.', 'admin-redesign-exploration'));
	}, [isRestDirty, isLegacyDirty, saveEditedEntityRecord, notifySuccess, notifyError]);

	const isDirty = isRestDirty || isLegacyDirty;

	const footer = (
		<>
			<span className="admin-redesign-general-settings__status" aria-live="polite">
				{isDirty ? __('You have unsaved changes.', 'admin-redesign-exploration') : ''}
			</span>
			<Button
				variant="primary"
				onClick={onSave}
				isBusy={isSaving}
				disabled={!isDirty || isSaving}
				accessibleWhenDisabled
			>
				{__('Save', 'admin-redesign-exploration')}
			</Button>
		</>
	);

	const actions = CONFIG.classicUrl ? (
		<Button variant="tertiary" href={CONFIG.classicUrl}>
			{__('Classic view', 'admin-redesign-exploration')}
		</Button>
	) : null;

	return (
		<AdminPageLayout
			title={__('General Settings', 'admin-redesign-exploration')}
			description={createInterpolateElement(
				__(
					'Your site’s name and addresses, who can sign up, and how dates and times are shown. <a>Learn more about General Settings</a>.',
					'admin-redesign-exploration',
				),
				{ a: docLink('https://wordpress.org/documentation/article/settings-general-screen/') },
			)}
			actions={actions}
			footer={footer}
		>
			<div className="admin-redesign-general-settings">
				<AdoptedNotices />
				<ErrorSummary invalid={invalidControls} />
				{hasResolved && record ? (
					<div className="admin-redesign-general-settings__sections">
						{SECTIONS.map((section) => (
						<SettingsSection
							key={section.id}
							id={section.id}
							title={section.title}
							description={section.description}
						>
							<DataForm
								data={formData}
								fields={fields}
								form={{ layout: { type: 'regular', labelPosition: 'top' }, fields: section.fields }}
								onChange={onChange}
							/>
						</SettingsSection>
						))}
					</div>
				) : (
					<Spinner />
				)}
				{CONFIG.hasLegacySections && (
					<LegacySections
						onChange={onLegacyChange}
						onErrors={setInvalidControls}
						formRef={legacyFormRef}
					/>
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = GeneralSettingsStage;
