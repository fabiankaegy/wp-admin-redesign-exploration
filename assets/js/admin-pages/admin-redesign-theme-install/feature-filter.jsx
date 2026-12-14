/**
 * Core's Feature Filter, as a menu beside the search field: the subject, features and layout a
 * theme says it has. What is ticked narrows whichever list or search is showing.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, CheckboxControl, Dropdown } from '@wordpress/components';
import { funnel } from '@wordpress/icons';

import { CONFIG } from './config';

/**
 * @param {object}   props          Component props.
 * @param {string[]} props.value    The features ticked.
 * @param {Function} props.onChange `( features )`.
 * @returns {object|null} The menu.
 */
const FeatureFilter = ({ value, onChange }) => {
	if (!CONFIG.features.length) {
		return null;
	}

	const toggle = (id, isOn) => onChange(isOn ? [...value, id] : value.filter((feature) => feature !== id));

	return (
		<Dropdown
			popoverProps={{ placement: 'bottom-start' }}
			renderToggle={({ isOpen, onToggle }) => (
				<Button
					__next40pxDefaultSize
					variant="tertiary"
					icon={funnel}
					isPressed={value.length > 0}
					aria-expanded={isOpen}
					onClick={onToggle}
				>
					{value.length
						? sprintf(
								/* translators: %d: number of features. */
								_n('%d feature', '%d features', value.length, 'admin-redesign-exploration'),
								value.length,
							)
						: __('Features', 'admin-redesign-exploration')}
				</Button>
			)}
			renderContent={() => (
				<div className="admin-redesign-theme-install__features">
					<div className="admin-redesign-theme-install__feature-groups">
						{CONFIG.features.map((group) => (
							<fieldset key={group.label}>
								<legend>{group.label}</legend>
								{group.features.map((feature) => (
									<CheckboxControl
										key={feature.id}
										__nextHasNoMarginBottom
										label={feature.label}
										checked={value.includes(feature.id)}
										onChange={(isOn) => toggle(feature.id, isOn)}
									/>
								))}
							</fieldset>
						))}
					</div>
					<div className="admin-redesign-theme-install__features-footer">
						<Button variant="tertiary" size="compact" disabled={!value.length} accessibleWhenDisabled onClick={() => onChange([])}>
							{__('Reset', 'admin-redesign-exploration')}
						</Button>
					</div>
				</div>
			)}
		/>
	);
};

export default FeatureFilter;
