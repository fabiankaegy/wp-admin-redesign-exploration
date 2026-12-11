/**
 * One section of the admin redesign's settings pattern (Gutenberg #63624): a title and a
 * sentence on what the section is for, beside its fields. Wrap consecutive sections in
 * `.admin-redesign-settings-sections` so the first one drops its top rule.
 */

import './settings-sections.css';

/**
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

export default SettingsSection;
