/**
 * Settings → General — content module.
 *
 * Core's own fields are a DataForm over the `root/site` entity (`/wp/v2/settings`). What other
 * plugins added through the Settings API is classic markup PHP printed into the document; this
 * module moves that element into the "More settings" card and leaves it alone, so the scripts
 * that bound to it keep working.
 *
 * One Save button runs both save paths in order: the REST write for core fields, then, when
 * the classic form changed, a native submit of that form to `options.php`. That request
 * redirects back here with `settings-updated=true`, and whatever `add_settings_error()`
 * reported arrives as an ordinary admin notice, which `AdoptedNotices` moves into the page.
 */

import { useState, useCallback, useEffect, useMemo, useRef } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { Button, Notice, Spinner } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { DataForm } from '@wordpress/dataviews';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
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
 * Radio elements for a format: the presets, then "Custom" with its own preview.
 *
 * @param {Array}  formats Preset elements from PHP.
 * @returns {Array} DataForm elements.
 */
const formatElements = (formats) => [
	...formats,
	{ value: CUSTOM, label: __('Custom', 'admin-redesign-exploration') },
];

const FIELDS = [
	{
		id: 'title',
		label: __('Site Title', 'admin-redesign-exploration'),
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
		label: __('WordPress Address (URL)', 'admin-redesign-exploration'),
		type: 'url',
		readOnly: !!CONFIG.locks?.url,
		description: CONFIG.locks?.url
			? __('Set by the WP_SITEURL constant in wp-config.php.', 'admin-redesign-exploration')
			: undefined,
	},
	{
		id: 'home',
		label: __('Site Address (URL)', 'admin-redesign-exploration'),
		type: 'url',
		readOnly: !!CONFIG.locks?.home,
		description: CONFIG.locks?.home
			? __('Set by the WP_HOME constant in wp-config.php.', 'admin-redesign-exploration')
			: __(
					'Enter the same address here unless you want your site home page to be different from your WordPress installation directory.',
					'admin-redesign-exploration',
				),
	},
	{
		id: 'adminEmail',
		label: __('Administration Email Address', 'admin-redesign-exploration'),
		type: 'email',
		description: CONFIG.pendingAdminEmail
			? `${__('A change is waiting for confirmation at', 'admin-redesign-exploration')} ${CONFIG.pendingAdminEmail}.`
			: __(
					'This address is used for admin purposes. If you change this, an email will be sent to your new address to confirm it. The new address will not become active until confirmed.',
					'admin-redesign-exploration',
				),
	},
	{
		id: 'users_can_register',
		label: __('Anyone can register', 'admin-redesign-exploration'),
		type: 'boolean',
		Edit: 'checkbox',
	},
	{
		id: 'default_role',
		label: __('New User Default Role', 'admin-redesign-exploration'),
		type: 'text',
		Edit: 'select',
		elements: list(CONFIG.roles),
	},
	{
		id: 'language',
		label: __('Site Language', 'admin-redesign-exploration'),
		type: 'text',
		Edit: 'select',
		elements: list(CONFIG.languages),
	},
	{
		id: 'timezone',
		label: __('Timezone', 'admin-redesign-exploration'),
		description: __(
			'Choose either a city in the same timezone as you or a UTC (Coordinated Universal Time) time offset.',
			'admin-redesign-exploration',
		),
		type: 'text',
		Edit: 'select',
		elements: list(CONFIG.timezones),
	},
	{
		id: 'dateFormat',
		label: __('Date Format', 'admin-redesign-exploration'),
		type: 'text',
		Edit: 'radio',
		elements: formatElements(DATE_FORMATS),
	},
	{
		id: 'dateFormatCustom',
		label: __('Custom date format', 'admin-redesign-exploration'),
		type: 'text',
		isVisible: (item) => item.dateFormat === CUSTOM,
	},
	{
		id: 'timeFormat',
		label: __('Time Format', 'admin-redesign-exploration'),
		type: 'text',
		Edit: 'radio',
		elements: formatElements(TIME_FORMATS),
	},
	{
		id: 'timeFormatCustom',
		label: __('Custom time format', 'admin-redesign-exploration'),
		type: 'text',
		isVisible: (item) => item.timeFormat === CUSTOM,
	},
	{
		id: 'start_of_week',
		label: __('Week Starts On', 'admin-redesign-exploration'),
		type: 'integer',
		Edit: 'select',
		elements: list(CONFIG.weekdays),
	},
];

const card = (id, label, children) => ({
	id,
	label,
	layout: { type: 'card', isCollapsible: false },
	children,
});

const FORM = {
	fields: [
		card('site', __('Site', 'admin-redesign-exploration'), [
			'title',
			'description',
			'url',
			'home',
			'adminEmail',
		]),
		!CONFIG.isMultisite &&
			card('membership', __('Membership', 'admin-redesign-exploration'), [
				'users_can_register',
				'default_role',
			]),
		card('locale', __('Language and time', 'admin-redesign-exploration'), [
			'language',
			'timezone',
			'dateFormat',
			'dateFormatCustom',
			'timeFormat',
			'timeFormatCustom',
			'start_of_week',
		]),
	].filter(Boolean),
};

/**
 * Admin notices printed by PHP (plugin notices, `settings_errors()` after a save), moved into
 * the page. The boot page's critical CSS hides everything else in `#wpbody-content`.
 *
 * `inline` keeps common.js from moving them again under the hidden no-JS heading.
 *
 * @returns {object} The notices region.
 */
const AdoptedNotices = () => {
	const ref = useRef(null);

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

				notice.classList.add('inline');
				region.appendChild(notice);
			});
	}, []);

	return <div ref={ref} className="admin-redesign-general-settings__notices" />;
};

/**
 * The classic sections, adopted: the server-rendered element is MOVED here, not copied, so
 * plugin event handlers bound to it survive. Reports the first edit so the Save button knows
 * the classic form needs submitting.
 *
 * @param {object}   props          Component props.
 * @param {Function} props.onChange Called once the classic form is edited.
 * @param {object}   props.formRef  Receives the classic `<form>`.
 * @returns {object} The card.
 */
const LegacySections = ({ onChange, formRef }) => {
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

		form?.addEventListener('input', onChange);
		form?.addEventListener('change', onChange);

		return () => {
			form?.removeEventListener('input', onChange);
			form?.removeEventListener('change', onChange);
		};
	}, [onChange, formRef]);

	return (
		<section className="admin-redesign-general-settings__legacy">
			<h2 className="admin-redesign-general-settings__legacy-title">
				{__('More settings', 'admin-redesign-exploration')}
			</h2>
			<p className="admin-redesign-general-settings__legacy-description">
				{__('Added by plugins. These save the classic way, with the rest of this page.', 'admin-redesign-exploration')}
			</p>
			<div ref={ref} />
		</section>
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

	const [isLegacyDirty, setIsLegacyDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [notice, setNotice] = useState(null);
	const [customFormats, setCustomFormats] = useState({ date: false, time: false });
	const legacyFormRef = useRef(null);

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
		setNotice(null);

		if (isRestDirty) {
			try {
				await saveEditedEntityRecord('root', 'site', undefined, { throwOnError: true });
			} catch (error) {
				setIsSaving(false);
				setNotice({
					status: 'error',
					message: error?.message || __('The settings could not be saved.', 'admin-redesign-exploration'),
				});
				return;
			}
		}

		// options.php saves, then redirects back here with its notices.
		if (isLegacyDirty && legacyFormRef.current) {
			legacyFormRef.current.submit();
			return;
		}

		setIsSaving(false);
		setNotice({ status: 'success', message: __('Settings saved.', 'admin-redesign-exploration') });
	}, [isRestDirty, isLegacyDirty, saveEditedEntityRecord]);

	const isDirty = isRestDirty || isLegacyDirty;

	const footer = (
		<Button
			variant="primary"
			onClick={onSave}
			isBusy={isSaving}
			disabled={!isDirty || isSaving}
			accessibleWhenDisabled
		>
			{isDirty ? __('Save Changes', 'admin-redesign-exploration') : __('Saved', 'admin-redesign-exploration')}
		</Button>
	);

	const actions = CONFIG.classicUrl ? (
		<Button variant="tertiary" href={CONFIG.classicUrl}>
			{__('Classic view', 'admin-redesign-exploration')}
		</Button>
	) : null;

	return (
		<AdminPageLayout
			title={__('General Settings', 'admin-redesign-exploration')}
			actions={actions}
			footer={footer}
		>
			<div className="admin-redesign-general-settings">
				<AdoptedNotices />
				{notice && (
					<Notice status={notice.status} onRemove={() => setNotice(null)}>
						{notice.message}
					</Notice>
				)}
				{hasResolved && record ? (
					<DataForm data={formData} fields={FIELDS} form={FORM} onChange={onChange} />
				) : (
					<Spinner />
				)}
				{CONFIG.hasLegacySections && (
					<LegacySections onChange={onLegacyChange} formRef={legacyFormRef} />
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = GeneralSettingsStage;
