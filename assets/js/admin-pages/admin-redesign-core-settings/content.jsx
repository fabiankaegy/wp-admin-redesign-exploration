/**
 * The core Settings screens other than General (Writing, Reading, Discussion, Media,
 * Permalinks, Privacy), drawn from the schema their PHP screen prints.
 *
 * A screen is sections and fields, nothing more. Most save over REST through the `root/site`
 * entity, the same way General does. Permalinks saves the classic way: its values go into
 * core's own field names on the form that also holds the plugin sections, and that form is
 * submitted to `options-permalink.php`. Either way plugin sections stay what PHP printed.
 */

import { createInterpolateElement, useState, useCallback, useMemo, useRef } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { Spinner } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import {
	AdoptedNotices,
	ClassicViewLink,
	ErrorSummary,
	LegacySections,
	SaveBar,
	docLink,
	list,
} from '../../admin-shared/core-settings';
import {
	ErrorList,
	SchemaSections,
	fromStored,
	toDataFormField,
	toSections,
	toStored,
	toValidity,
	useRevealValidity,
	writeClassicFields,
} from '../../admin-shared/schema-form';
import useNotices from '../../admin-shared/use-notices';
import '@wordpress/dataviews/build-style/style.css';

const CONFIG = window.adminRedesignCoreSettings ?? {};
const IS_CLASSIC = CONFIG.saveMode === 'classic';
// A screen with nothing to save (Available Tools): no REST record, no save bar.
const IS_STATIC = CONFIG.saveMode === 'none';
const IS_LOCAL = IS_CLASSIC || IS_STATIC;
const FIELDS = list(CONFIG.fields);

const DATAFORM_FIELDS = FIELDS.map(toDataFormField);
const SECTIONS = toSections(CONFIG.sections);

/*
 * Errors a classic save came back with (Add User): the page's own fields show theirs inline,
 * and the rest go under the plugin field they name.
 */
const FIELD_IDS = new Set(FIELDS.map((field) => field.id));
const ERRORS = list(CONFIG.errors);
const VALIDITY = toValidity(ERRORS.filter((error) => FIELD_IDS.has(error.field)), SECTIONS);
const SETTINGS_ERRORS = [
	...list(CONFIG.settingsErrors),
	...ERRORS.filter((error) => !FIELD_IDS.has(error.field)).map((error) => ({
		setting: error.field,
		code: error.field,
		message: error.message,
		type: 'error',
	})),
];

const CoreSettingsStage = () => {
	const { record, hasResolved, isRestDirty } = useSelect((select) => {
		if (IS_LOCAL) {
			return { record: null, hasResolved: true, isRestDirty: false };
		}

		const core = select('core');

		return {
			record: core.getEditedEntityRecord('root', 'site'),
			hasResolved: core.hasFinishedResolution('getEntityRecord', ['root', 'site']),
			isRestDirty: core.hasEditsForEntityRecord('root', 'site'),
		};
	}, []);

	const { editEntityRecord, saveEditedEntityRecord } = useDispatch('core');
	const { notifySuccess, notifyError } = useNotices();

	const [classicValues, setClassicValues] = useState(() => CONFIG.values ?? {});
	const [isClassicDirty, setIsClassicDirty] = useState(ERRORS.length > 0);
	const stageRef = useRef(null);

	useRevealValidity(stageRef, VALIDITY);
	const [isLegacyDirty, setIsLegacyDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [invalidControls, setInvalidControls] = useState([]);
	const legacyFormRef = useRef(null);

	const onLegacyChange = useCallback(() => setIsLegacyDirty(true), []);

	const formData = useMemo(() => {
		if (IS_LOCAL) {
			return classicValues;
		}

		if (!record) {
			return {};
		}

		return Object.fromEntries(FIELDS.map((field) => [field.id, fromStored(field, record[field.id])]));
	}, [record, classicValues]);

	const onChange = useCallback(
		(changes) => {
			if (IS_CLASSIC) {
				setClassicValues((current) => ({ ...current, ...changes }));
				setIsClassicDirty(true);
				return;
			}

			const next = {};

			Object.entries(changes).forEach(([id, value]) => {
				const field = FIELDS.find((candidate) => candidate.id === id);

				if (field) {
					next[id] = toStored(field, value);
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

		if (IS_CLASSIC) {
			const form = legacyFormRef.current;

			if (!form) {
				setIsSaving(false);
				notifyError(__('The settings could not be saved.', 'admin-redesign-exploration'));
				return;
			}

			// Core's handler saves, then redirects back here with its notice.
			writeClassicFields(form, FIELDS, classicValues);
			form.submit();

			// A GET form that answers with a download (Export) leaves this page where it is.
			if (form.method === 'get') {
				window.setTimeout(() => setIsSaving(false), 1500);
			}

			return;
		}

		if (isRestDirty) {
			try {
				await saveEditedEntityRecord('root', 'site', undefined, { throwOnError: true });
			} catch (error) {
				setIsSaving(false);
				notifyError(error?.message || __('The settings could not be saved.', 'admin-redesign-exploration'));
				return;
			}
		}

		if (isLegacyDirty && legacyFormRef.current) {
			legacyFormRef.current.submit();
			return;
		}

		setIsSaving(false);
		notifySuccess(__('Settings saved.', 'admin-redesign-exploration'));
	}, [classicValues, isRestDirty, isLegacyDirty, saveEditedEntityRecord, notifySuccess, notifyError]);

	// A screen whose button does something every time (Export) is never "clean".
	const isDirty = !!CONFIG.saveAlways || isRestDirty || isLegacyDirty || isClassicDirty;
	const hasForm = IS_CLASSIC || CONFIG.hasLegacySections;

	return (
		<AdminPageLayout
			title={CONFIG.title}
			description={
				CONFIG.docs
					? createInterpolateElement(
							`${CONFIG.description ?? ''} ${sprintf(
								/* translators: %s: screen title, e.g. "Reading Settings". */
								__('<a>Learn more about %s</a>.', 'admin-redesign-exploration'),
								CONFIG.title,
							)}`,
							{ a: docLink(CONFIG.docs) },
						)
					: CONFIG.description
			}
			actions={<ClassicViewLink url={CONFIG.classicUrl} />}
			footer={
				IS_STATIC ? null : (
					<SaveBar isDirty={isDirty} isSaving={isSaving} onSave={onSave} label={CONFIG.saveLabel} hint={CONFIG.saveHint} />
				)
			}
		>
			<div ref={stageRef} className="admin-redesign-core-settings">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />
				<ErrorList
					errors={ERRORS}
					heading={sprintf(
						/* translators: %d: number of problems. */
						_n(
							'Nothing was saved. %d thing needs fixing:',
							'Nothing was saved. %d things need fixing:',
							ERRORS.length,
							'admin-redesign-exploration',
						),
						ERRORS.length,
					)}
				/>
				<ErrorSummary invalid={invalidControls} />
				{hasResolved && (IS_LOCAL || record) ? (
					<SchemaSections
						sections={SECTIONS}
						fields={DATAFORM_FIELDS}
						data={formData}
						onChange={onChange}
						validity={VALIDITY}
					/>
				) : (
					<Spinner />
				)}
				{hasForm && (
					<LegacySections
						legacyElementId={CONFIG.legacyElementId}
						settingsErrors={SETTINGS_ERRORS}
						onChange={onLegacyChange}
						onErrors={setInvalidControls}
						formRef={legacyFormRef}
					/>
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(CoreSettingsStage);
