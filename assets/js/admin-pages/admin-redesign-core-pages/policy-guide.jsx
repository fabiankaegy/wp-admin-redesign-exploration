/**
 * Settings → Privacy → Policy Guide: core's template with its notes, then one section per
 * policy text (WordPress's own and every plugin's, from `wp_add_privacy_policy_content()`), each
 * with a button that copies its text, notes left out, as core's button does.
 */

import { __, sprintf } from '@wordpress/i18n';
import { RawHTML, useLayoutEffect, useRef, useState } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { speak } from '@wordpress/a11y';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import SettingsSection from '../../admin-shared/settings-section';
import { AdoptedNotices, ClassicViewLink, list } from '../../admin-shared/core-settings';

/**
 * Copy a policy's text, as rich text where the browser allows, without the notes
 * (`.privacy-policy-tutorial`) that say what a part should contain.
 *
 * @param {Element} element The rendered text.
 * @returns {Promise<void>} Resolves once copied.
 */
const copyPolicy = async (element) => {
	const clone = element.cloneNode(true);
	clone.querySelectorAll('.privacy-policy-tutorial').forEach((node) => node.remove());

	const html = clone.innerHTML;
	// `innerText` needs layout; the clone has none, so read the text from block elements.
	const plain = Array.from(clone.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li'), (node) => node.textContent.trim())
		.filter(Boolean)
		.join('\n\n');

	if (window.ClipboardItem && navigator.clipboard?.write) {
		await navigator.clipboard.write([
			new window.ClipboardItem({
				'text/html': new Blob([html], { type: 'text/html' }),
				'text/plain': new Blob([plain], { type: 'text/plain' }),
			}),
		]);
		return;
	}

	await navigator.clipboard.writeText(plain);
};

/**
 * A policy's text in a panel, shortened until it is opened, with its copy button.
 *
 * @param {object}  props          Props.
 * @param {string}  props.id       Id for the panel.
 * @param {string}  props.html     The text, as HTML.
 * @param {string}  [props.name]   Whose text it is, for the copy button's label.
 * @param {boolean} [props.canCopy] Whether the text can be copied (not a removed plugin's).
 * @returns {object} The panel.
 */
const PolicyText = ({ id, html, name, canCopy = true }) => {
	const [isOpen, setIsOpen] = useState(false);
	const [isCopied, setIsCopied] = useState(false);
	const textRef = useRef(null);
	const timer = useRef(null);
	// A short text shows whole: no fade, nothing to open.
	const [fits, setFits] = useState(false);

	useLayoutEffect(() => {
		const element = textRef.current;

		if (element) {
			setFits(element.scrollHeight <= element.clientHeight + 1);
		}
	}, [html]);

	const onCopy = async () => {
		try {
			await copyPolicy(textRef.current);
			setIsCopied(true);
			speak(__('The suggested policy text has been copied to your clipboard.', 'admin-redesign-exploration'));
			window.clearTimeout(timer.current);
			timer.current = window.setTimeout(() => setIsCopied(false), 3000);
		} catch {
			speak(__('The text could not be copied.', 'admin-redesign-exploration'), 'assertive');
		}
	};

	return (
		<div className="admin-redesign-policy">
			<div id={id} ref={textRef} className="admin-redesign-policy__text" data-open={isOpen || undefined} data-fits={fits || undefined}>
				<RawHTML>{html}</RawHTML>
			</div>
			{(!fits || canCopy) && (
				<div className="admin-redesign-policy__actions">
					{fits ? (
						<span />
					) : (
						<Button variant="tertiary" size="compact" aria-expanded={isOpen} aria-controls={id} onClick={() => setIsOpen(!isOpen)}>
							{isOpen ? __('Show less', 'admin-redesign-exploration') : __('Show all', 'admin-redesign-exploration')}
						</Button>
					)}
					{canCopy && (
						<Button
							variant="secondary"
							size="compact"
							onClick={onCopy}
							label={
								name
									? sprintf(
											/* translators: %s: Plugin name. */
											__('Copy suggested policy text from %s.', 'admin-redesign-exploration'),
											name,
										)
									: undefined
							}
							showTooltip={false}
						>
							{isCopied
								? __('Copied!', 'admin-redesign-exploration')
								: __('Copy suggested policy text to clipboard', 'admin-redesign-exploration')}
						</Button>
					)}
				</div>
			)}
		</div>
	);
};

/**
 * Updated or Removed, as core's badge says it.
 *
 * @param {object} props        Props.
 * @param {object} props.policy The policy.
 * @returns {object|null} The badge.
 */
const PolicyBadge = ({ policy }) => {
	if (policy.removed) {
		return (
			<span className="admin-redesign-policy__badge is-removed">
				{sprintf(
					/* translators: %s: Date of plugin deactivation. */
					__('Removed %s.', 'admin-redesign-exploration'),
					policy.removed,
				)}
			</span>
		);
	}

	if (policy.updated) {
		return (
			<span className="admin-redesign-policy__badge is-updated">
				{sprintf(
					/* translators: %s: Date of privacy policy text update. */
					__('Updated %s.', 'admin-redesign-exploration'),
					policy.updated,
				)}
			</span>
		);
	}

	return null;
};

/**
 * @param {object} props        Props.
 * @param {object} props.config The screen's config.
 * @returns {object} The screen.
 */
export default function PolicyGuide({ config }) {
	const [lead, ...introduction] = list(config.introduction);
	const policies = list(config.policies);

	return (
		<AdminPageLayout
			title={config.title}
			description={lead}
			actions={
				<>
					<ClassicViewLink url={config.classicUrl} />
					{config.policyPage?.editUrl && (
						<Button variant="secondary" href={config.policyPage.editUrl}>
							{__('Edit your policy page', 'admin-redesign-exploration')}
						</Button>
					)}
					<Button variant="secondary" href={config.settingsUrl}>
						{__('Privacy settings', 'admin-redesign-exploration')}
					</Button>
				</>
			}
		>
			<div className="admin-redesign-core-page admin-redesign-policy-guide">
				<AdoptedNotices />
				<div className="admin-redesign-settings-sections">
					<SettingsSection
						id="policy-guide-introduction"
						title={__('Introduction', 'admin-redesign-exploration')}
						description={introduction[0]}
					>
						<div className="admin-redesign-policy-guide__intro">
							{introduction.slice(1).map((paragraph) => (
								<p key={paragraph}>{paragraph}</p>
							))}
						</div>
					</SettingsSection>
					<SettingsSection
						id="policy-guide-template"
						title={__('Privacy Policy Guide', 'admin-redesign-exploration')}
						description={__(
							'The sections a policy usually has, with a note under each heading on what it should say.',
							'admin-redesign-exploration',
						)}
					>
						<PolicyText id="admin-redesign-policy-guide" html={config.guide ?? ''} canCopy={false} />
					</SettingsSection>
				</div>
				<h2 className="admin-redesign-policy-guide__heading">{__('Policies', 'admin-redesign-exploration')}</h2>
				<div className="admin-redesign-settings-sections">
					{policies.map((policy) => (
						<SettingsSection
							key={policy.id}
							id={policy.id}
							title={
								<>
									{policy.name} <PolicyBadge policy={policy} />
								</>
							}
							description={
								policy.removed
									? sprintf(
											/* translators: %s: Date of plugin deactivation. */
											__('You deactivated this plugin on %s and may no longer need this policy.', 'admin-redesign-exploration'),
											policy.removed,
										)
									: sprintf(
											/* translators: %s: Plugin name. */
											__(
												'Suggested text from %s. Copy it into your policy page and edit it to fit your site.',
												'admin-redesign-exploration',
											),
											policy.name,
										)
							}
						>
							<PolicyText id={`admin-redesign-${policy.id}`} html={policy.text} name={policy.name} canCopy={!policy.removed} />
						</SettingsSection>
					))}
				</div>
			</div>
		</AdminPageLayout>
	);
}
