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
import { __, sprintf } from '@wordpress/i18n';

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
	SchemaSections,
	fromStored,
	toDataFormField,
	toSections,
	toStored,
	writeClassicFields,
} from '../../admin-shared/schema-form';
import useNotices from '../../admin-shared/use-notices';
import '@wordpress/dataviews/build-style/style.css';

const CONFIG = window.adminRedesignCoreSettings ?? {};
const IS_CLASSIC = CONFIG.saveMode === 'classic';
const FIELDS = list(CONFIG.fields);

const DATAFORM_FIELDS = FIELDS.map(toDataFormField);
const SECTIONS = toSections(CONFIG.sections);

const CoreSettingsStage = () => {
	const { record, hasResolved, isRestDirty } = useSelect((select) => {
		if (IS_CLASSIC) {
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
	const [isClassicDirty, setIsClassicDirty] = useState(false);
	const [isLegacyDirty, setIsLegacyDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [invalidControls, setInvalidControls] = useState([]);
	const legacyFormRef = useRef(null);

	const onLegacyChange = useCallback(() => setIsLegacyDirty(true), []);

	const formData = useMemo(() => {
		if (IS_CLASSIC) {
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

	const isDirty = isRestDirty || isLegacyDirty || isClassicDirty;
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
			footer={<SaveBar isDirty={isDirty} isSaving={isSaving} onSave={onSave} />}
		>
			<div className="admin-redesign-core-settings">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />
				<ErrorSummary invalid={invalidControls} />
				{hasResolved && (IS_CLASSIC || record) ? (
					<SchemaSections sections={SECTIONS} fields={DATAFORM_FIELDS} data={formData} onChange={onChange} />
				) : (
					<Spinner />
				)}
				{hasForm && (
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

export const stage = withColorScheme(CoreSettingsStage);
