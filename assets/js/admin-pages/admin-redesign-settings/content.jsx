/**
 * Admin DataViews settings — content module.
 *
 * One toggle per registered screen: "Use DataViews for Posts", "…for Pages", one for every post
 * type a plugin registered through the action hook, one per taxonomy that has a term screen, and
 * one each for the Plugins and Themes screens.
 *
 * Reads and writes go through the core entity store (`root`/`site`), so the screen inherits
 * the Site Editor's save flow: edits are staged in the store, the footer button counts them,
 * and `EntitiesSavedStates` performs the actual `/wp/v2/settings` write.
 *
 * The whole record is ONE object-typed option, so every field id here is a key inside that
 * object. Post types key on their own slug; taxonomies key on `taxonomy_{slug}`, because a
 * `topic` post type and a `topic` taxonomy is an ordinary thing to have and the record has to be
 * able to tell them apart (see `Settings::taxonomy_key()`). Stored values are the strings `'1'` and `'0'` — WordPress
 * stores PHP `false` as `''`, which the settings endpoint's strict boolean validation rejects
 * — so `formData` converts them to booleans for the toggles and `onChange` converts back.
 */

import { useState, useCallback, useMemo } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { Button, Modal, Spinner } from '@wordpress/components';
import { EntitiesSavedStates } from '@wordpress/editor';
import { __, sprintf } from '@wordpress/i18n';
import { DataForm } from '@wordpress/dataviews';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
// DataViews is bundled from node_modules (it is not a WP classic global), so its
// stylesheet travels with it.
import '@wordpress/dataviews/build-style/style.css';
import './admin.css';

const CONFIG = window.adminRedesignSettings ?? {};

/**
 * The option key the whole record lives under, i.e. the property name inside the
 * `/wp/v2/settings` response.
 */
const OPTION = CONFIG.optionKey ?? 'admin_redesign_settings';

/** Stored representation of "on". */
const ON = CONFIG.on ?? '1';

/** Stored representation of "off". */
const OFF = CONFIG.off ?? '0';

/**
 * The registered lists, published by PHP.
 *
 * @type {Array<{postType: string, label: string, classicUrl: string}>}
 */
const POST_TYPES = Array.isArray(CONFIG.postTypes) ? CONFIG.postTypes : [];

/**
 * The screens that are not a post type's list — Plugins and Themes — published by PHP.
 *
 * They live in the same option as the lists, so they are the same kind of row with the same
 * stored `'1'`/`'0'` values; only the label wording differs. Read from the payload rather
 * than hardcoded, so a build of the plugin that ships one and not the other renders one row.
 *
 * @type {Array<{key: string, label: string, classicUrl: string}>}
 */
const SCREENS = Array.isArray(CONFIG.screens) ? CONFIG.screens : [];

/**
 * The registered term screens, published by PHP.
 *
 * `key` is already `taxonomy_{slug}` — the settings-record key — so nothing here derives it.
 *
 * @type {Array<{key: string, taxonomy: string, label: string, classicUrl: string}>}
 */
const TAXONOMIES = Array.isArray(CONFIG.taxonomies) ? CONFIG.taxonomies : [];

/**
 * Every settings key this form owns, in the order the cards render them.
 *
 * @type {string[]}
 */
const ALL_KEYS = [
	...POST_TYPES.map((entry) => entry.postType),
	...TAXONOMIES.map((entry) => entry.key),
	...SCREENS.map((entry) => entry.key),
];

/**
 * Footer save button: counts the entity records the store considers dirty and hands the
 * actual save to `EntitiesSavedStates`, exactly as the Site Editor does.
 *
 * @returns {object} The save control.
 */
const SaveButton = () => {
	const [isSaveOpen, setIsSaveOpen] = useState(false);

	const dirtyEntityRecords = useSelect(
		(select) => select('core').__experimentalGetDirtyEntityRecords(),
		[],
	);

	const isDirty = dirtyEntityRecords.length > 0;

	return (
		<>
			<Button
				variant="primary"
				disabled={!isDirty}
				aria-disabled={!isDirty}
				onClick={() => setIsSaveOpen(true)}
			>
				{/*
				 * No count: it counted dirty entity records, which is always one for this single
				 * option however many toggles moved — "Review 1 changes…" was wrong twice over.
				 */}
				{isDirty
					? __('Review changes…', 'admin-redesign-exploration')
					: __('Saved', 'admin-redesign-exploration')}
			</Button>
			{isSaveOpen && (
				<Modal
					className="edit-site-save-panel__modal"
					onRequestClose={() => setIsSaveOpen(false)}
					title={__('Review changes', 'admin-redesign-exploration')}
					size="small"
				>
					<EntitiesSavedStates close={() => setIsSaveOpen(false)} />
				</Modal>
			)}
		</>
	);
};

/**
 * Inline note.
 *
 * @param {object} props          Component props.
 * @param {string} [props.tone]   `info` or `warning`.
 * @param {object} props.children Note text.
 * @returns {object} The note element.
 */
const Note = ({ tone = 'info', children }) => (
	<div className={`admin-redesign-boot-note is-${tone}`}>
		<p>{children}</p>
	</div>
);

/**
 * One boolean toggle per registered list.
 *
 * `type: 'boolean'` with `Edit: 'toggle'` — the stored `'1'`/`'0'` strings are converted at
 * the `formData`/`onChange` boundary rather than handed to the control, because a toggle
 * bound to the string `'0'` reads as on.
 */
const FIELDS = [
	...POST_TYPES.map((entry) => ({
		id: entry.postType,
		label: sprintf(
			/* translators: %s: post type label, e.g. "Posts". */
			__('Use DataViews for %s', 'admin-redesign-exploration'),
			entry.label,
		),
		description: sprintf(
			/* translators: %s: post type label, e.g. "Posts". */
			__(
				'When off, %s keeps the classic list table. The DataViews screen is still reachable at its own URL, and the classic table is always reachable with ?classic=1.',
				'admin-redesign-exploration',
			),
			entry.label,
		),
		type: 'boolean',
		Edit: 'toggle',
	})),
	...TAXONOMIES.map((entry) => ({
		id: entry.key,
		label: sprintf(
			/* translators: %s: taxonomy label, e.g. "Categories". */
			__('Use DataViews for %s', 'admin-redesign-exploration'),
			entry.label,
		),
		description: sprintf(
			/* translators: %s: taxonomy label, e.g. "Categories". */
			__(
				'When off, %s keeps the classic term table and its add-term form. The DataViews screen is still reachable at its own URL, and the classic table is always reachable with ?classic=1.',
				'admin-redesign-exploration',
			),
			entry.label,
		),
		type: 'boolean',
		Edit: 'toggle',
	})),
	...SCREENS.map((entry) => ({
		id: entry.key,
		label: sprintf(
			/* translators: %s: admin screen label, e.g. "Plugins". */
			__('Use DataViews for %s', 'admin-redesign-exploration'),
			entry.label,
		),
		description: sprintf(
			/* translators: %s: admin screen label, e.g. "Plugins". */
			__(
				'When off, %s keeps the classic screen and nothing is redirected. The classic screen is always reachable with ?classic=1.',
				'admin-redesign-exploration',
			),
			entry.label,
		),
		type: 'boolean',
		Edit: 'toggle',
	})),
];

/**
 * Two titled cards: the post-type lists, then the screens that are not a post type's list.
 *
 * DataForm's own `card` layout, not a hand-built Card wearing its classnames: dataviews 14
 * rebuilt the card layout on `@wordpress/ui` and renamed its internal parts, so mimicking the
 * chrome from outside is a per-release maintenance debt. Letting DataForm draw the card means
 * the surface cannot drift from the version we ship.
 *
 * A card with no children is omitted rather than rendered empty — DataForm would draw a titled
 * card with nothing in it, which reads as a loading failure.
 */
const FORM = {
	fields: [
		POST_TYPES.length > 0 && {
			id: 'post-types',
			label: __('Post types', 'admin-redesign-exploration'),
			// Short cards: hiding either behind a chevron costs more than it saves.
			layout: { type: 'card', isCollapsible: false },
			children: POST_TYPES.map((entry) => entry.postType),
		},
		TAXONOMIES.length > 0 && {
			id: 'taxonomies',
			label: __('Taxonomies', 'admin-redesign-exploration'),
			layout: { type: 'card', isCollapsible: false },
			children: TAXONOMIES.map((entry) => entry.key),
		},
		SCREENS.length > 0 && {
			id: 'screens',
			label: __('Admin screens', 'admin-redesign-exploration'),
			layout: { type: 'card', isCollapsible: false },
			children: SCREENS.map((entry) => entry.key),
		},
	].filter(Boolean),
};

const SettingsStage = () => {
	const siteSettings = useSelect(
		(select) => select('core').getEditedEntityRecord('root', 'site'),
		[],
	);

	const hasResolved = useSelect(
		(select) => select('core').hasFinishedResolution('getEntityRecord', ['root', 'site']),
		[],
	);

	const { editEntityRecord } = useDispatch('core');

	const record = useMemo(
		() => ({
			...CONFIG.defaults,
			...siteSettings?.[OPTION],
		}),
		[siteSettings],
	);

	// The stored strings, as booleans the toggles can bind to. A key with no stored value is
	// ON: an unconfigured site gets the DataViews screen, which is what the plugin is for.
	const formData = useMemo(() => {
		const data = {};

		ALL_KEYS.forEach((key) => {
			data[key] = record[key] !== OFF;
		});

		return data;
	}, [record]);

	/*
	 * The option is a single object, so an edit to one toggle has to be merged onto the whole
	 * record before it goes to the store — otherwise the write would replace the object with a
	 * one-key version of itself.
	 */
	const onChange = useCallback(
		(edits) => {
			const next = {};

			ALL_KEYS.forEach((key) => {
				const value = Object.prototype.hasOwnProperty.call(edits, key)
					? edits[key]
					: formData[key];

				next[key] = value ? ON : OFF;
			});

			editEntityRecord('root', 'site', undefined, { [OPTION]: next });
		},
		[editEntityRecord, formData],
	);

	const canSave = CONFIG.capabilities?.manageSettings !== false;

	if (!hasResolved) {
		return (
			<AdminPageLayout title={__('Admin DataViews', 'admin-redesign-exploration')} footer={<SaveButton />}>
				<Spinner />
			</AdminPageLayout>
		);
	}

	return (
		<AdminPageLayout title={__('Admin DataViews', 'admin-redesign-exploration')} footer={<SaveButton />}>
			<section>
				<h2 className="admin-redesign-boot-section-title">
					{__('DataViews screens', 'admin-redesign-exploration')}
				</h2>
				<p className="admin-redesign-boot-section-description">
					{__(
						'Which wp-admin screens are replaced by their DataViews equivalent. Switching one off restores the classic screen everywhere, including its menu item and the redirect.',
						'admin-redesign-exploration',
					)}
				</p>

				{!canSave && (
					<Note tone="warning">
						{__(
							'Your account can open this screen but cannot save site options, so changes will be rejected. Ask an administrator to make these changes.',
							'admin-redesign-exploration',
						)}
					</Note>
				)}

				{FIELDS.length === 0 ? (
					<Note>
						{__(
							'No DataViews screens are registered. Posts, pages, categories, tags, plugins and themes are all registered by default, so this usually means another plugin removed them.',
							'admin-redesign-exploration',
						)}
					</Note>
				) : (
					<div className="admin-redesign-settings__cards">
						<DataForm data={formData} fields={FIELDS} form={FORM} onChange={onChange} />
					</div>
				)}
			</section>
		</AdminPageLayout>
	);
};

export const stage = SettingsStage;
