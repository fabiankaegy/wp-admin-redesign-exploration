/**
 * Dashboard → Updates — content module.
 *
 * What can be updated, in sections. Each update button submits core's own form (see
 * `UpdatesScreen`), so the update runs on core's classic progress screen, with its maintenance
 * mode and its filesystem credentials prompt.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { RawHTML, useCallback, useEffect, useRef, useState } from '@wordpress/element';
import { Button, CheckboxControl, Notice } from '@wordpress/components';
import { Badge } from '@wordpress/ui';
import { Icon, check, plugins as pluginIcon } from '@wordpress/icons';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import { AdoptedNotices, ClassicViewLink, LegacySections, list } from '../../admin-shared/core-settings';
import SettingsSection from '../../admin-shared/settings-section';
import useNotices from '../../admin-shared/use-notices';
import './admin.css';

const CONFIG = window.adminRedesignUpdates ?? {};

/** A form that posts to one of core's update actions, with core's nonce field. */
const CoreForm = ({ action, nonce, children, className }) => (
	<form method="post" action={action} className={className}>
		<input type="hidden" name="_wpnonce" value={nonce} />
		{children}
	</form>
);

/** Move server-rendered plugin output into place. */
const Adopted = ({ elementId }) => {
	const ref = useRef(null);

	useEffect(() => {
		const element = document.getElementById(elementId);
		if (element && ref.current) {
			ref.current.appendChild(element);
			element.hidden = false;
		}
	}, [elementId]);

	return <div ref={ref} />;
};

const CoreOffer = ({ offer }) => (
	<div className="admin-redesign-updates__offer">
		{!!offer.message && <RawHTML className="admin-redesign-updates__message">{offer.message}</RawHTML>}
		<CoreForm action={offer.action} nonce={CONFIG.nonce} className="admin-redesign-updates__offer-actions">
			<input type="hidden" name="version" value={offer.version} />
			<input type="hidden" name="locale" value={offer.locale} />
			{offer.showButtons && (
				<Button variant={offer.isPrimary ? 'primary' : 'secondary'} type="submit" name="upgrade" value={offer.label}>
					{offer.label}
				</Button>
			)}
			{offer.canDismiss &&
				(offer.isDismissed ? (
					<Button variant="tertiary" type="submit" name="undismiss" value="1">
						{__('Bring back this update', 'admin-redesign-exploration')}
					</Button>
				) : (
					<Button variant="tertiary" type="submit" name="dismiss" value="1">
						{__('Hide this update', 'admin-redesign-exploration')}
					</Button>
				))}
		</CoreForm>
		{!!offer.hint && <RawHTML className="admin-redesign-updates__hint">{offer.hint}</RawHTML>}
	</div>
);

const CoreSection = ({ core }) => {
	const [showHidden, setShowHidden] = useState(false);

	const headline = {
		available: __('An updated version of WordPress is available.', 'admin-redesign-exploration'),
		development: __('You are using a development version of WordPress.', 'admin-redesign-exploration'),
		latest: __('You have the latest version of WordPress.', 'admin-redesign-exploration'),
	}[core.state];

	return (
		<SettingsSection
			id="wordpress"
			title={__('WordPress', 'admin-redesign-exploration')}
			description={sprintf(
				/* translators: %s: current WordPress version. */
				__('Current version: %s', 'admin-redesign-exploration'),
				core.version,
			)}
		>
			<div className="admin-redesign-updates__core">
				<div className="admin-redesign-updates__status">
					<Badge intent={core.state === 'available' ? 'medium' : 'stable'}>
						{core.state === 'available'
							? __('Update available', 'admin-redesign-exploration')
							: __('Up to date', 'admin-redesign-exploration')}
					</Badge>
					<p className="admin-redesign-updates__headline">{headline}</p>
				</div>

				{core.state === 'available' && (
					<Notice status="warning" isDismissible={false}>
						<RawHTML>{core.backupNotice}</RawHTML>
					</Notice>
				)}

				{list(core.updates).map((offer) => (
					<CoreOffer key={`${offer.version}-${offer.locale}`} offer={offer} />
				))}

				{core.maintenance ? (
					<p className="admin-redesign-updates__hint">
						{__('While your site is being updated, it will be in maintenance mode. As soon as your updates are complete, this mode will be deactivated.', 'admin-redesign-exploration')}
					</p>
				) : (
					!list(core.updates).length && (
						<p>
							<a href={core.aboutUrl}>
								{sprintf(
									/* translators: %s: WordPress version. */
									__('Learn more about WordPress %s.', 'admin-redesign-exploration'),
									String(core.version).split('-')[0],
								)}
							</a>
						</p>
					)
				)}

				{!!list(core.dismissed).length && (
					<div className="admin-redesign-updates__hidden">
						<Button variant="link" aria-expanded={showHidden} onClick={() => setShowHidden((value) => !value)}>
							{showHidden
								? __('Hide hidden updates', 'admin-redesign-exploration')
								: __('Show hidden updates', 'admin-redesign-exploration')}
						</Button>
						{showHidden &&
							list(core.dismissed).map((offer) => <CoreOffer key={`${offer.version}-${offer.locale}`} offer={offer} />)}
					</div>
				)}

				<div className="admin-redesign-updates__auto">
					<h3 className="admin-redesign-updates__subheading">{__('Automatic updates', 'admin-redesign-exploration')}</h3>
					{!!core.autoMessage && <RawHTML className="admin-redesign-updates__hint">{core.autoMessage}</RawHTML>}
					<p>{core.autoStatus}</p>
					{!!core.autoToggle && (
						<Button variant="secondary" href={core.autoToggle.url}>
							{core.autoToggle.label}
						</Button>
					)}
					<Adopted elementId={CONFIG.autoUpdatesElementId} />
				</div>
			</div>
		</SettingsSection>
	);
};

/**
 * Plugins or themes with updates: pick some, then update them on core's screen.
 *
 * @param {object}   props             Component props.
 * @param {string}   props.id          Section id.
 * @param {string}   props.title       Section title.
 * @param {object}   props.description Section description.
 * @param {Array}    props.items       `{ id, name, version, newVersion, icon, compat, blocked, notice, detailsUrl, autoUpdate }`.
 * @param {string}   props.action      Core's form action.
 * @param {string}   props.submitLabel Button label.
 * @param {string}   props.upToDate    What to say when there is nothing.
 * @param {string}   props.autoMessage When the next automatic update runs.
 * @param {boolean}  [props.isTheme]   Draw screenshots instead of icons.
 * @returns {object} The section.
 */
const UpdateSection = ({ id, title, description, items, action, submitLabel, upToDate, autoMessage, isTheme }) => {
	const selectable = items.filter((item) => !item.blocked);
	const [selected, setSelected] = useState(() => new Set());

	const toggle = (itemId, isChecked) =>
		setSelected((current) => {
			const next = new Set(current);
			if (isChecked) {
				next.add(itemId);
			} else {
				next.delete(itemId);
			}
			return next;
		});

	const allSelected = selectable.length > 0 && selectable.every((item) => selected.has(item.id));

	return (
		<SettingsSection
			id={id}
			title={items.length ? `${title} (${items.length})` : title}
			description={description}
		>
			{!items.length && <UpToDate>{upToDate}</UpToDate>}
			{items.length > 0 && (
				<CoreForm action={action} nonce={CONFIG.nonce} className="admin-redesign-updates__form">
					<div className="admin-redesign-updates__toolbar">
						<CheckboxControl
							label={__('Select all', 'admin-redesign-exploration')}
							checked={allSelected}
							indeterminate={!allSelected && selected.size > 0}
							disabled={!selectable.length}
							onChange={(isChecked) => setSelected(isChecked ? new Set(selectable.map((item) => item.id)) : new Set())}
						/>
						<Button variant="primary" type="submit" name="upgrade" value={submitLabel} disabled={!selected.size} accessibleWhenDisabled>
							{selected.size
								? sprintf(
										/* translators: 1: button label, e.g. "Update plugins", 2: number selected. */
										__('%1$s (%2$d)', 'admin-redesign-exploration'),
										submitLabel,
										selected.size,
									)
								: submitLabel}
						</Button>
					</div>
					<ul className="admin-redesign-updates__list">
						{items.map((item) => (
							<li key={item.id} className="admin-redesign-updates__item">
								<CheckboxControl
									aria-label={sprintf(
										/* translators: %s: plugin or theme name. */
										__('Select %s', 'admin-redesign-exploration'),
										item.name,
									)}
									checked={selected.has(item.id)}
									disabled={!!item.blocked}
									onChange={(isChecked) => toggle(item.id, isChecked)}
								/>
								{selected.has(item.id) && <input type="hidden" name="checked[]" value={item.id} />}
								{item.icon ? (
									<img className={`admin-redesign-updates__icon${isTheme ? ' is-theme' : ''}`} src={item.icon} alt="" />
								) : (
									<span className="admin-redesign-updates__icon is-placeholder" aria-hidden="true">
										{pluginIcon}
									</span>
								)}
								<div className="admin-redesign-updates__details">
									<p className="admin-redesign-updates__name">
										<strong>{item.name}</strong>
										<span className="admin-redesign-updates__versions">
											{item.version} → {item.newVersion}
										</span>
										{item.autoUpdate && <Badge intent="informational">{__('Auto-updates on', 'admin-redesign-exploration')}</Badge>}
									</p>
									{list(item.compat).map((line) => (
										<p key={line} className="admin-redesign-updates__meta">
											{line}
										</p>
									))}
									{!!item.blocked && <p className="admin-redesign-updates__blocked">{item.blocked}</p>}
									{item.autoUpdate && !!autoMessage && <p className="admin-redesign-updates__meta">{autoMessage}</p>}
									{!!item.notice && <p className="admin-redesign-updates__meta">{item.notice}</p>}
									{!!item.detailsUrl && (
										<a href={item.detailsUrl} target="_blank" rel="noreferrer">
											{sprintf(
												/* translators: %s: version number. */
												__('View version %s details', 'admin-redesign-exploration'),
												item.newVersion,
											)}
										</a>
									)}
								</div>
							</li>
						))}
					</ul>
				</CoreForm>
			)}
		</SettingsSection>
	);
};

/**
 * The body of a section with nothing to update.
 *
 * @param {object} props          Component props.
 * @param {string} props.children What to say.
 * @returns {object} The note.
 */
const UpToDate = ({ children }) => (
	<p className="admin-redesign-updates__up-to-date">
		<Icon icon={check} size={20} />
		{children}
	</p>
);

const TranslationsSection = ({ items }) => {
	const [checked, setChecked] = useState(() => new Set(items.filter((item) => item.checked).map((item) => item.id)));

	if (!items.length) {
		return CONFIG.isEnglish ? null : (
			<SettingsSection
				id="translations"
				title={__('Translations', 'admin-redesign-exploration')}
				description={__('Translations of WordPress, your plugins and your themes.', 'admin-redesign-exploration')}
			>
				<UpToDate>{__('Your translations are all up to date.', 'admin-redesign-exploration')}</UpToDate>
			</SettingsSection>
		);
	}

	return (
		<SettingsSection
			id="translations"
			title={`${__('Translations', 'admin-redesign-exploration')} (${items.length})`}
			description={__('Translation updates you leave unchecked will remain available until you select them.', 'admin-redesign-exploration')}
		>
			<CoreForm action={CONFIG.translationsAction} nonce={CONFIG.translationsNonce} className="admin-redesign-updates__form">
				<div className="admin-redesign-updates__toolbar">
					<span />
					<Button variant="primary" type="submit" name="upgrade" value={__('Update Translations', 'admin-redesign-exploration')}>
						{__('Update translations', 'admin-redesign-exploration')}
					</Button>
				</div>
				<ul className="admin-redesign-updates__list">
					{items.map((item) => (
						<li key={item.id} className="admin-redesign-updates__item">
							<input type="hidden" name="translations[]" value={item.id} />
							{checked.has(item.id) && <input type="hidden" name="checked[]" value={item.id} />}
							<CheckboxControl
								label={sprintf(
									/* translators: 1: plugin, theme or WordPress, 2: language, 3: version. */
									__('%1$s: %2$s translation for version %3$s', 'admin-redesign-exploration'),
									item.name,
									item.language,
									item.version,
								)}
								help={item.deferred ? __('This translation update will remain available until you select it.', 'admin-redesign-exploration') : undefined}
								checked={checked.has(item.id)}
								onChange={(isChecked) =>
									setChecked((current) => {
										const next = new Set(current);
										if (isChecked) {
											next.add(item.id);
										} else {
											next.delete(item.id);
										}
										return next;
									})
								}
							/>
						</li>
					))}
				</ul>
			</CoreForm>
		</SettingsSection>
	);
};

const UpdatesStage = () => {
	const { notifySuccess } = useNotices();
	const formRef = useRef(null);
	const noop = useCallback(() => {}, []);

	const announced = useRef(false);
	useEffect(() => {
		if (announced.current || !CONFIG.message) {
			return;
		}
		announced.current = true;
		notifySuccess(CONFIG.message.text);
	}, [notifySuccess]);

	const pluginCount = list(CONFIG.plugins).length;
	const themeCount = list(CONFIG.themes).length;

	return (
		<AdminPageLayout
			title={CONFIG.title || __('WordPress Updates', 'admin-redesign-exploration')}
			subtitle={CONFIG.lastChecked}
			description={__('Updates may take several minutes to complete. If there is no feedback after 5 minutes, or if there are errors please refer to the Help section above.', 'admin-redesign-exploration')}
			actions={
				<>
					<ClassicViewLink url={CONFIG.classicUrl} />
					<Button variant="secondary" href={CONFIG.checkUrl}>
						{__('Check again', 'admin-redesign-exploration')}
					</Button>
				</>
			}
		>
			<div className="admin-redesign-core-settings admin-redesign-updates">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />
				<div className="admin-redesign-settings-sections">
					{!!CONFIG.core && <CoreSection core={CONFIG.core} />}
					{Array.isArray(CONFIG.plugins) && (
						<UpdateSection
							id="plugins"
							title={__('Plugins', 'admin-redesign-exploration')}
							description={pluginCount ? sprintf(
								/* translators: %d: number of plugins. */
								_n('%d plugin has a new version available.', '%d plugins have new versions available.', pluginCount, 'admin-redesign-exploration'),
								pluginCount,
							) : __('New versions of your installed plugins.', 'admin-redesign-exploration')}
							items={CONFIG.plugins}
							action={CONFIG.pluginsAction}
							submitLabel={__('Update plugins', 'admin-redesign-exploration')}
							upToDate={__('Your plugins are all up to date.', 'admin-redesign-exploration')}
							autoMessage={CONFIG.pluginAutoMessage}
						/>
					)}
					{Array.isArray(CONFIG.themes) && (
						<UpdateSection
							id="themes"
							title={__('Themes', 'admin-redesign-exploration')}
							description={themeCount ? sprintf(
								/* translators: %d: number of themes. */
								_n('%d theme has a new version available. Any changes made to its files will be lost.', '%d themes have new versions available. Any changes made to their files will be lost.', themeCount, 'admin-redesign-exploration'),
								themeCount,
							) : __('New versions of your installed themes.', 'admin-redesign-exploration')}
							items={CONFIG.themes}
							action={CONFIG.themesAction}
							submitLabel={__('Update themes', 'admin-redesign-exploration')}
							upToDate={__('Your themes are all up to date.', 'admin-redesign-exploration')}
							autoMessage={CONFIG.themeAutoMessage}
							isTheme
						/>
					)}
					{Array.isArray(CONFIG.translations) && <TranslationsSection items={CONFIG.translations} />}
				</div>
				<LegacySections legacyElementId={CONFIG.legacyElementId} settingsErrors={[]} onChange={noop} onErrors={noop} formRef={formRef} />
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(UpdatesStage);
