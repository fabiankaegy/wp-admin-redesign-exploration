/**
 * Tools → Import — content module.
 *
 * The importers as cards, each with the one thing to do next: install it, or run it. Installing
 * and activating happen in place, through core's `/wp/v2/plugins`; running opens the importer's
 * own screen (`admin.php?import=<id>`), which the importer plugin draws.
 *
 * The list is `ImportScreen::get_app_config()`'s, which works it out the way the classic screen
 * does. What changes after the page loaded (an importer installed here) is kept as a patch per
 * importer, layered over it.
 */

import { __, sprintf } from '@wordpress/i18n';
import { createInterpolateElement, useCallback, useRef, useState } from '@wordpress/element';
import { Notice } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import { AdoptedNotices, ClassicViewLink, LegacySections, docLink, list } from '../../admin-shared/core-settings';
import useNotices from '../../admin-shared/use-notices';
import ImporterCard from './importer-card';
import '../../admin-shared/entity-screen.css';
import '../../admin-shared/settings-sections.css';
import './admin.css';

const raw = window.adminRedesignImport ?? {};

const CONFIG = {
	title: raw.title ?? '',
	description: raw.description ?? '',
	docs: raw.docs ?? '',
	classicUrl: raw.classicUrl ?? '',
	importers: list(raw.importers),
	canInstall: !!raw.canInstall,
	canActivate: !!raw.canActivate,
	mainSiteUrl: raw.mainSiteUrl ?? '',
	searchUrl: raw.searchUrl ?? '',
	invalid: raw.invalid ?? '',
	legacyElementId: raw.legacyElementId ?? '',
	hasLegacySections: !!raw.hasLegacySections,
};

const noop = () => {};

const ImportStage = () => {
	const [patches, setPatches] = useState({});
	const [busy, setBusy] = useState({});
	const running = useRef(new Set());
	const legacyFormRef = useRef(null);
	const { notifySuccess, notifyError } = useNotices();

	const items = CONFIG.importers.map((item) => (patches[item.id] ? { ...item, ...patches[item.id] } : item));

	const run = useCallback(
		async (item) => {
			if (running.current.has(item.id)) {
				return;
			}

			running.current.add(item.id);
			setBusy((current) => ({ ...current, [item.id]: 'activate' }));

			try {
				await apiFetch({ path: `/wp/v2/plugins/${item.plugin}`, method: 'POST', data: { status: 'active' } });
				// The importer registers itself when its screen loads; nothing more to do here.
				window.location.assign(item.runUrl);
			} catch (error) {
				notifyError(error?.message || __('The importer could not be activated.', 'admin-redesign-exploration'));
				running.current.delete(item.id);
				setBusy(({ [item.id]: _done, ...rest }) => rest);
			}
		},
		[notifyError],
	);

	const install = useCallback(
		async (item) => {
			if (running.current.has(item.id)) {
				return;
			}

			running.current.add(item.id);
			setBusy((current) => ({ ...current, [item.id]: 'install' }));

			try {
				const result = await apiFetch({ path: '/wp/v2/plugins', method: 'POST', data: { slug: item.slug, status: 'inactive' } });
				const next = { ...item, state: 'activate', plugin: result.plugin, detailsUrl: '' };

				setPatches((current) => ({ ...current, [item.id]: { state: next.state, plugin: next.plugin, detailsUrl: '' } }));
				notifySuccess(
					sprintf(
						/* translators: %s: importer name. */
						__('Installed the %s importer.', 'admin-redesign-exploration'),
						item.name,
					),
					CONFIG.canActivate
						? { actions: [{ label: __('Run importer', 'admin-redesign-exploration'), onClick: () => run(next) }] }
						: undefined,
				);
			} catch (error) {
				notifyError(error?.message || __('The importer could not be installed.', 'admin-redesign-exploration'));
			}

			running.current.delete(item.id);
			setBusy(({ [item.id]: _done, ...rest }) => rest);
		},
		[notifySuccess, notifyError, run],
	);

	const onAct = useCallback((item) => (item.state === 'install' ? install(item) : run(item)), [install, run]);

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Import', 'admin-redesign-exploration')}
			description={
				CONFIG.docs
					? createInterpolateElement(
							`${CONFIG.description} ${__('<a>Learn more about importing</a>.', 'admin-redesign-exploration')}`,
							{ a: docLink(CONFIG.docs) },
						)
					: CONFIG.description
			}
			actions={<ClassicViewLink url={CONFIG.classicUrl} />}
		>
			<div className="admin-redesign-import">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />

				{!!CONFIG.invalid && (
					<Notice status="error" isDismissible={false}>
						{sprintf(
							/* translators: %s: importer slug. */
							__('The %s importer is invalid or is not installed.', 'admin-redesign-exploration'),
							CONFIG.invalid,
						)}
					</Notice>
				)}

				{!!CONFIG.mainSiteUrl && (
					<Notice status="info" isDismissible={false}>
						{createInterpolateElement(
							__('Importers that aren’t installed yet are installed from <a>the main site</a>.', 'admin-redesign-exploration'),
							// eslint-disable-next-line jsx-a11y/anchor-has-content -- the interpolated text is the content.
							{ a: <a href={CONFIG.mainSiteUrl} /> },
						)}
					</Notice>
				)}

				{items.length > 0 ? (
					<ul className="admin-redesign-import__grid">
						{items.map((item) => (
							<ImporterCard
								key={item.id}
								item={item}
								busy={busy[item.id]}
								canInstall={CONFIG.canInstall}
								canActivate={CONFIG.canActivate}
								onAct={onAct}
							/>
						))}
					</ul>
				) : (
					<div className="admin-redesign-screen__no-results">
						<h2>{__('No importers are available', 'admin-redesign-exploration')}</h2>
						<p>{__('Importers are plugins. Once one is installed and active, it is listed here.', 'admin-redesign-exploration')}</p>
					</div>
				)}

				{!!CONFIG.searchUrl && (
					<p className="admin-redesign-import__more">
						{createInterpolateElement(
							__('Not listed? <a>Search the plugin directory</a> for an importer for your platform.', 'admin-redesign-exploration'),
							// eslint-disable-next-line jsx-a11y/anchor-has-content -- the interpolated text is the content.
							{ a: <a href={CONFIG.searchUrl} /> },
						)}
					</p>
				)}

				{CONFIG.hasLegacySections && (
					<LegacySections
						legacyElementId={CONFIG.legacyElementId}
						settingsErrors={[]}
						onChange={noop}
						onErrors={noop}
						formRef={legacyFormRef}
					/>
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(ImportStage);
