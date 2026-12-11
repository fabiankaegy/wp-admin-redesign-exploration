/**
 * A screen drawn from a schema its PHP class prints: sections of fields, in the settings
 * pattern (Gutenberg #63624). Shared by the core Settings screens and Profile.
 *
 * Field schema: `id` (also the POST name), `label`, `description`, `placeholder`, `readOnly`,
 * `type` (text, integer, email, url, textarea, password, boolean, select, radio, swatches),
 * `elements` (for `swatches`, each with the `swatches` colours it is drawn with),
 * `valueType: 'integer'`, `visibleWhen: { field, equals }`, and for a REST-saved boolean stored
 * as strings, `map: { on, off }`.
 *
 * For a screen that saves through core's own form (`classic`), two more:
 * - `post: { on, off }` on a boolean says what the form sends for each state; `null` sends
 *   nothing, which is how core reads most of its checkboxes.
 * - `postAs: [ … ]` sends the value under several names (a password and its confirmation).
 */

import { createInterpolateElement, useEffect, useId } from '@wordpress/element';
import { DataForm } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';

import SettingsSection from './settings-section';
import { docLink, list, row } from './core-settings';

/**
 * A stored value as the form shows it.
 *
 * @param {object} field Schema field.
 * @param {*}      value Stored value.
 * @returns {*} Form value.
 */
export const fromStored = (field, value) => {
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
export const toStored = (field, value) => {
	if (field.type === 'boolean' && field.map) {
		return value ? field.map.on : field.map.off;
	}

	if (field.valueType === 'integer') {
		return Number(value) || 0;
	}

	return value;
};

/**
 * A choice drawn as cards with the colours it stands for: an admin colour scheme, say. A radio
 * group underneath, so it reads and moves like one.
 *
 * @param {object}   props          DataForm Edit props.
 * @param {object}   props.data     Form data.
 * @param {object}   props.field    Normalised field.
 * @param {Function} props.onChange Change handler.
 * @returns {object} The control.
 */
const SwatchRadio = ({ data, field, onChange }) => {
	const name = useId();
	const value = field.getValue({ item: data });

	return (
		<fieldset className="admin-redesign-swatches">
			<legend className="admin-redesign-swatches__legend">{field.label}</legend>
			<div className="admin-redesign-swatches__options">
				{list(field.elements).map((element) => (
					<label key={element.value} className="admin-redesign-swatches__option">
						<input
							type="radio"
							name={name}
							value={element.value}
							checked={value === element.value}
							onChange={() => onChange({ [field.id]: element.value })}
						/>
						<span className="admin-redesign-swatches__strip" aria-hidden="true">
							{list(element.swatches).map((color, index) => (
								// eslint-disable-next-line react/no-array-index-key -- a scheme may repeat a colour.
								<span key={index} style={{ backgroundColor: color }} />
							))}
						</span>
						<span className="admin-redesign-swatches__label">{element.label}</span>
					</label>
				))}
			</div>
		</fieldset>
	);
};

/**
 * A DataForm field definition from a schema field.
 *
 * @param {object} field Schema field.
 * @returns {object} DataForm field.
 */
export const toDataFormField = (field) => {
	const definition = {
		id: field.id,
		label: field.label,
		description: field.description,
		placeholder: field.placeholder,
		readOnly: !!field.readOnly,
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
		case 'swatches':
			definition.Edit = SwatchRadio;
			definition.elements = list(field.elements);
			break;
	}

	if (field.visibleWhen) {
		const { field: other, equals } = field.visibleWhen;
		definition.isVisible = (item) => item[other] === equals;
	}

	return definition;
};

/**
 * Sections with their field lists ready for DataForm: an array entry is a row of short fields.
 *
 * @param {Array} sections Schema sections.
 * @returns {Array} Sections.
 */
export const toSections = (sections) =>
	list(sections).map((section) => ({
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
export const describe = (section) => {
	if (!section.link) {
		return section.description;
	}

	return createInterpolateElement(`${section.description ?? ''} <a>${section.link.text}</a>.`, {
		a: docLink(section.link.url),
	});
};

/**
 * Write the field values into core's form, under core's names, for a classic save.
 *
 * @param {HTMLFormElement} form   The form core's handler reads.
 * @param {Array}           fields Schema fields.
 * @param {object}          values Form values.
 */
export const writeClassicFields = (form, fields, values) => {
	form.querySelectorAll('[data-admin-redesign-core-field]').forEach((input) => input.remove());

	fields.forEach((field) => {
		if (field.readOnly) {
			return;
		}

		let value = values[field.id];

		if (field.type === 'boolean') {
			if (field.post) {
				value = value ? field.post.on : field.post.off;
			} else if (field.map) {
				value = toStored(field, value);
			} else {
				value = value ? '1' : null;
			}

			if (value === null || value === undefined) {
				return;
			}
		}

		(field.postAs ?? [field.id]).forEach((name) => {
			const input = document.createElement('input');
			input.type = 'hidden';
			input.name = name;
			input.value = value ?? '';
			input.dataset.adminRedesignCoreField = '';
			form.appendChild(input);
		});
	});
};

/**
 * Server errors by field, as DataForm's `validity`. A field in a row is looked up under the
 * row (`validity[rowId].children[fieldId]`), so those are nested.
 *
 * @param {Array} errors   `{ field, message }` pairs.
 * @param {Array} sections Sections from `toSections()`.
 * @returns {object|undefined} Validity.
 */
export const toValidity = (errors, sections = []) => {
	const entries = list(errors).filter((error) => error.field);

	if (!entries.length) {
		return undefined;
	}

	const byField = Object.fromEntries(
		entries.map((error) => [error.field, { custom: { type: 'invalid', message: error.message } }]),
	);
	const validity = { ...byField };

	sections.forEach((section) =>
		section.fields.forEach((entry) => {
			if (typeof entry !== 'object' || !Array.isArray(entry.children)) {
				return;
			}

			const children = Object.fromEntries(
				entry.children.filter((id) => byField[id]).map((id) => [id, byField[id]]),
			);

			if (Object.keys(children).length) {
				validity[entry.id] = { children };
			}
		}),
	);

	return validity;
};

/**
 * The errors a save came back with, listed at the top of the page.
 *
 * @param {object} props         Props.
 * @param {Array}  props.errors  `{ field, message }` pairs.
 * @param {string} props.heading What happened, in a sentence.
 * @returns {object|null} The summary.
 */
export const ErrorList = ({ errors, heading }) =>
	errors.length ? (
		<Notice status="error" isDismissible={false} className="admin-redesign-schema-errors">
			<p>{heading}</p>
			<ul>
				{errors.map((error) => (
					<li key={`${error.field}-${error.message}`}>{error.message}</li>
				))}
			</ul>
		</Notice>
	) : null;

/**
 * Show server errors under their fields as soon as the page renders. DataForm shows a field's
 * error once it is touched or reports itself invalid, so every field is asked to report.
 *
 * @param {object} ref      Ref to an element around the sections.
 * @param {object} validity DataForm validity.
 */
export const useRevealValidity = (ref, validity) => {
	useEffect(() => {
		if (!validity) {
			return undefined;
		}

		const timer = window.setTimeout(() => {
			ref.current
				?.querySelectorAll('.admin-redesign-settings-sections :is(input, textarea, select)')
				.forEach((control) => control.checkValidity());
		});

		return () => window.clearTimeout(timer);
	}, [ref, validity]);
};

/**
 * The sections, each a DataForm over the same data.
 *
 * @param {object}   props            Props.
 * @param {Array}    props.sections   Sections from `toSections()`.
 * @param {Array}    props.fields     DataForm fields.
 * @param {object}   props.data       Form data.
 * @param {Function} props.onChange   DataForm change handler.
 * @param {object}   props.validity   DataForm validity.
 * @param {Function} props.renderExtra Extra content for a section, by section.
 * @returns {object} The sections.
 */
export const SchemaSections = ({ sections, fields, data, onChange, validity, renderExtra }) => (
	<div className="admin-redesign-settings-sections">
		{sections.map((section) => (
			<SettingsSection key={section.id} id={section.id} title={section.title} description={describe(section)}>
				{section.fields.length > 0 && (
					<DataForm
						data={data}
						fields={fields}
						form={{ layout: { type: 'regular', labelPosition: 'top' }, fields: section.fields }}
						onChange={onChange}
						validity={validity}
					/>
				)}
				{list(section.actions).map((action) => (
					<div key={action.form ?? action.href ?? action.label} className="admin-redesign-core-settings__action">
						{action.href ? (
							<Button variant="secondary" href={action.href}>
								{action.label}
							</Button>
						) : (
							<Button variant="secondary" onClick={() => document.getElementById(action.form)?.submit()}>
								{action.label}
							</Button>
						)}
					</div>
				))}
				{renderExtra?.(section)}
			</SettingsSection>
		))}
	</div>
);
