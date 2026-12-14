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

import { createInterpolateElement, useState, useCallback, useMemo, useRef } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { Spinner } from '@wordpress/components';
import { dateI18n } from '@wordpress/date';
import { __, sprintf } from '@wordpress/i18n';
import { DataForm } from '@wordpress/dataviews';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import SettingsSection from '../../admin-shared/settings-section';
import {
	AdoptedNotices,
	ClassicViewLink,
	ErrorSummary,
	LegacySections,
	SaveBar,
	docLink,
	list,
	row,
} from '../../admin-shared/core-settings';
import useNotices from '../../admin-shared/use-notices';
import buildSiteIconControl from './site-icon-control';
import '@wordpress/dataviews/build-style/style.css';

const CONFIG = window.adminRedesignGeneralSettings ?? {};

const CUSTOM = 'custom';
// One empty object for "no edits", so the selector below returns the same value until one is made.
const NO_EDITS = {};

/** `/wp/v2/settings` reports English as `en_US`, but `sanitize_option( 'WPLANG' )` only keeps `''`. */
const ENGLISH = 'en_US';

const SiteIconControl = buildSiteIconControl(CONFIG.siteIcon);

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
		fields: ['title', 'description', 'site_icon'],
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
			id: 'site_icon',
			label: __('Site Icon', 'admin-redesign-exploration'),
			type: 'integer',
			Edit: SiteIconControl,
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

const GeneralSettingsStage = () => {
	const { record, edits, hasResolved, isRestDirty } = useSelect((select) => {
		const core = select('core');

		return {
			record: core.getEditedEntityRecord('root', 'site'),
			edits: core.getEntityRecordEdits('root', 'site') ?? NO_EDITS,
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
			site_icon: record.site_icon ?? 0,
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
			actions={<ClassicViewLink url={CONFIG.classicUrl} />}
			footer={<SaveBar isDirty={isDirty} isSaving={isSaving} onSave={onSave} />}
		>
			<div className="admin-redesign-core-settings">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />
				<ErrorSummary invalid={invalidControls} />
				{hasResolved && record ? (
					<div className="admin-redesign-settings-sections">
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
						legacyElementId={CONFIG.legacyElementId}
						settingsErrors={CONFIG.settingsErrors}
						onChange={onLegacyChange}
						onErrors={setInvalidControls}
						formRef={legacyFormRef}
					/>
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(GeneralSettingsStage);
