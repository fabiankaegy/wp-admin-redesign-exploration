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
import { Button, Spinner } from '@wordpress/components';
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
import '@wordpress/dataviews/build-style/style.css';

const CONFIG = window.adminRedesignCoreSettings ?? {};
const IS_CLASSIC = CONFIG.saveMode === 'classic';
const FIELDS = list(CONFIG.fields);

/**
 * A stored value as the form shows it.
 *
 * @param {object} field Schema field.
 * @param {*}      value Stored value.
 * @returns {*} Form value.
 */
const fromStored = (field, value) => {
	if (field.type === 'boolean') {
		if (field.map) {
			return String(value) === String(field.map.on);
		}

		return value === true || value === '1' || value === 1;
	}

	if (field.type === 'integer' || field.valueType === 'integer') {
		return value === '' || value === null || value === undefined ? value : Number(value);
	}

	return value ?? '';
};

/**
 * A form value as it is stored.
 *
 * @param {object} field Schema field.
 * @param {*}      value Form value.
 * @returns {*} Stored value.
 */
const toStored = (field, value) => {
	if (field.type === 'boolean' && field.map) {
		return value ? field.map.on : field.map.off;
	}

	if (field.valueType === 'integer') {
		return Number(value) || 0;
	}

	return value;
};

/** DataForm field definitions from the schema. */
const DATAFORM_FIELDS = FIELDS.map((field) => {
	const definition = {
		id: field.id,
		label: field.label,
		description: field.description,
		placeholder: field.placeholder,
		type: field.valueType === 'integer' ? 'integer' : 'text',
	};

	switch (field.type) {
		case 'integer':
			definition.type = 'integer';
			break;
		case 'email':
		case 'url':
			definition.type = field.type;
			break;
		case 'textarea':
			definition.Edit = 'textarea';
			break;
		case 'password':
			definition.Edit = 'password';
			break;
		case 'boolean':
			definition.type = 'boolean';
			definition.Edit = 'toggle';
			break;
		case 'select':
		case 'radio':
			definition.Edit = field.type;
			definition.elements = list(field.elements);
			break;
	}

	if (field.visibleWhen) {
		const { field: other, equals } = field.visibleWhen;
		definition.isVisible = (item) => item[other] === equals;
	}

	return definition;
});

/** Section field lists: an array entry is a row of short fields. */
const SECTIONS = list(CONFIG.sections).map((section) => ({
	...section,
	fields: list(section.fields).map((entry, index) =>
		Array.isArray(entry) ? row(`${section.id}-row-${index}`, entry) : entry,
	),
}));

/**
 * A section's description, with its "Learn about …" link after it.
 *
 * @param {object} section Schema section.
 * @returns {*} Description.
 */
const describe = (section) => {
	if (!section.link) {
		return section.description;
	}

	return createInterpolateElement(`${section.description ?? ''} <a>${section.link.text}</a>.`, {
		a: docLink(section.link.url),
	});
};

/**
 * Write the classic screen's field values into its form, under core's names.
 *
 * @param {HTMLFormElement} form   The form core's handler reads.
 * @param {object}          values Form values.
 */
const writeClassicFields = (form, values) => {
	form.querySelectorAll('[data-admin-redesign-core-field]').forEach((input) => input.remove());

	FIELDS.forEach((field) => {
		let value = values[field.id];

		if (field.type === 'boolean') {
			if (!field.map && !value) {
				return;
			}
			value = field.map ? toStored(field, value) : '1';
		}

		const input = document.createElement('input');
		input.type = 'hidden';
		input.name = field.id;
		input.value = value ?? '';
		input.dataset.adminRedesignCoreField = '';
		form.appendChild(input);
	});
};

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
			writeClassicFields(form, classicValues);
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
					<div className="admin-redesign-settings-sections">
						{SECTIONS.map((section) => (
							<SettingsSection
								key={section.id}
								id={section.id}
								title={section.title}
								description={describe(section)}
							>
								<DataForm
									data={formData}
									fields={DATAFORM_FIELDS}
									form={{ layout: { type: 'regular', labelPosition: 'top' }, fields: section.fields }}
									onChange={onChange}
								/>
								{list(section.actions).map((action) => (
									<div key={action.form} className="admin-redesign-core-settings__action">
										<Button
											variant="secondary"
											onClick={() => document.getElementById(action.form)?.submit()}
										>
											{action.label}
										</Button>
									</div>
								))}
							</SettingsSection>
						))}
					</div>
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
