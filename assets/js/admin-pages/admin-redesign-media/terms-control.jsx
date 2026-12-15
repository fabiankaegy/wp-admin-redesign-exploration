/**
 * The form control for a taxonomy registered on attachments.
 *
 * DataViews' own `array` control hands its token field the term IDs as suggestions, so typing a
 * term's name matched nothing and the only way to pick one was to open the whole list. This draws
 * what the block editor draws instead: a hierarchical taxonomy as a checkbox list, indented under
 * each parent, and a flat one as a token field that suggests and accepts names.
 *
 * The value stays the field's own (term IDs as strings, see `taxonomyField()` in fields.jsx); a
 * name typed into the token field is turned into its ID by the field's `setValue`.
 */

import { __ } from '@wordpress/i18n';
import { useEffect, useMemo, useState } from '@wordpress/element';
import { BaseControl, CheckboxControl, FormTokenField, Spinner } from '@wordpress/components';

/**
 * The field's terms, `[ { value, label, parent } ]`, from its shared request.
 *
 * @param {object} field DataViews field.
 * @returns {Array|null} Terms, or null while they load.
 */
function useTerms(field) {
	const [terms, setTerms] = useState(null);

	useEffect(() => {
		let isCurrent = true;

		field
			.getElements()
			.then((elements) => isCurrent && setTerms(elements))
			.catch(() => isCurrent && setTerms([]));

		return () => {
			isCurrent = false;
		};
	}, [field]);

	return terms;
}

/**
 * Terms in tree order, each with its depth: a parent, then its children by name.
 *
 * A term whose parent is not in the list (past the request's hundred) goes at the top level
 * rather than nowhere.
 *
 * @param {Array} terms `[ { value, label, parent } ]`.
 * @returns {Array} `[ { value, label, depth } ]`.
 */
function toTree(terms) {
	const known = new Set(terms.map((term) => term.value));
	const children = new Map();

	terms.forEach((term) => {
		const parent = term.parent && known.has(String(term.parent)) ? String(term.parent) : '0';
		children.set(parent, [...(children.get(parent) ?? []), term]);
	});

	const rows = [];
	const walk = (parent, depth) => {
		[...(children.get(parent) ?? [])]
			.sort((a, b) => a.label.localeCompare(b.label))
			.forEach((term) => {
				rows.push({ value: term.value, label: term.label, depth });
				walk(term.value, depth + 1);
			});
	};

	walk('0', 0);

	return rows;
}

/**
 * Build the control for one taxonomy.
 *
 * @param {boolean} hierarchical Whether terms have parents: checkboxes if so, tokens if not.
 * @returns {Function} The field's `Edit` component.
 */
export default function termsControl(hierarchical) {
	return function TermsControl({ data, field, onChange, hideLabelFromVision }) {
		const terms = useTerms(field);
		const value = field.getValue({ item: data });
		const tree = useMemo(() => (terms && hierarchical ? toTree(terms) : []), [terms]);

		const set = (next) => onChange(field.setValue({ item: data, value: next }));

		if (!terms) {
			return (
				<BaseControl label={field.label} hideLabelFromVision={hideLabelFromVision}>
					<Spinner />
				</BaseControl>
			);
		}

		if (!hierarchical) {
			const labelOf = (id) => terms.find((term) => term.value === id)?.label ?? id;

			return (
				<FormTokenField
					__next40pxDefaultSize
					label={hideLabelFromVision ? undefined : field.label}
					value={value.map(labelOf)}
					suggestions={terms.map((term) => term.label)}
					// Only names of terms that are there: this control assigns, it does not create.
					__experimentalValidateInput={(token) =>
						terms.some((term) => term.label.toLowerCase() === token.trim().toLowerCase())
					}
					onChange={(tokens) =>
						set(tokens.map((token) => (typeof token === 'object' ? token.value : token)))
					}
				/>
			);
		}

		return (
			<fieldset className="admin-redesign-media__terms">
				<legend
					className={
						hideLabelFromVision
							? 'screen-reader-text'
							: 'components-base-control__label admin-redesign-media__terms-label'
					}
				>
					{field.label}
				</legend>
				{tree.length === 0 ? (
					<p className="admin-redesign-media__terms-empty">
						{__('No terms yet.', 'admin-redesign-exploration')}
					</p>
				) : (
					<div className="admin-redesign-media__terms-list">
						{tree.map((term) => (
							<div
								key={term.value}
								style={{ paddingInlineStart: `calc(${term.depth} * var(--wpds-dimension-padding-xl, 24px))` }}
							>
								<CheckboxControl
									__nextHasNoMarginBottom
									label={term.label}
									checked={value.includes(term.value)}
									onChange={(isChecked) =>
										set(
											isChecked
												? [...value, term.value]
												: value.filter((id) => id !== term.value),
										)
									}
								/>
							</div>
						))}
					</div>
				)}
			</fieldset>
		);
	};
}
