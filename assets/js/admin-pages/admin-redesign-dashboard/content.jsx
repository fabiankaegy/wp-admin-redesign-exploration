/**
 * Dashboard — content module.
 *
 * The widgets are core's meta boxes, laid out in the columns the user arranged them in on the
 * classic screen (see `DashboardScreen`). Core's own widgets are drawn here; every other one is
 * in compatibility mode, its classic markup moved into a card. Collapsing a card and choosing
 * what shows write the same user settings the classic screen's Screen Options do.
 */

import { useCallback, useState } from '@wordpress/element';
import { DropdownMenu, MenuGroup, MenuItem } from '@wordpress/components';
import { check, cog } from '@wordpress/icons';
import { __ } from '@wordpress/i18n';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import { AdoptedNotices, ClassicViewLink } from '../../admin-shared/core-settings';
import { CONFIG, WidgetCard, list, postAjax, savePostboxes } from './shared';
import ActivityWidget from './widgets/activity';
import EventsNewsWidget from './widgets/events-news';
import GlanceWidget from './widgets/glance';
import LegacyWidget, { announceResize } from './widgets/legacy';
import QuickDraftWidget from './widgets/quick-draft';
import SiteHealthWidget from './widgets/site-health';
import WelcomePanel from './widgets/welcome';
import './admin.css';

/** The rewritten core widgets, by box id. */
const CORE = {
	dashboard_site_health: SiteHealthWidget,
	dashboard_right_now: GlanceWidget,
	dashboard_activity: ActivityWidget,
	dashboard_quick_press: QuickDraftWidget,
	dashboard_primary: EventsNewsWidget,
};

const WIDGETS = CONFIG.widgets ?? {};
const COLUMNS = list(CONFIG.columns);

/**
 * Which boxes are collapsed and hidden, saved through core's own action on every change.
 *
 * @returns {object} State and togglers.
 */
const usePostboxState = () => {
	const ids = Object.keys(WIDGETS);
	const [closed, setClosed] = useState(() => ids.filter((id) => WIDGETS[id].closed));
	const [hidden, setHidden] = useState(() => ids.filter((id) => WIDGETS[id].hidden));

	const toggleIn = (current, id) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);

	const toggleClosed = useCallback(
		(id) => {
			const next = toggleIn(closed, id);
			setClosed(next);
			savePostboxes(next, hidden);
			if (!next.includes(id)) {
				announceResize();
			}
		},
		[closed, hidden],
	);

	const toggleHidden = useCallback(
		(id) => {
			const next = toggleIn(hidden, id);
			setHidden(next);
			savePostboxes(closed, next);
			if (!next.includes(id)) {
				announceResize();
			}
		},
		[closed, hidden],
	);

	return { closed, hidden, toggleClosed, toggleHidden };
};

/**
 * The welcome panel's visibility, saved through core's own action.
 *
 * @returns {[boolean, Function]} Visible, and a setter that saves.
 */
const useWelcome = () => {
	const [visible, setVisible] = useState(!!CONFIG.welcome?.visible);

	const save = useCallback((next) => {
		setVisible(next);
		postAjax({ action: 'update-welcome-panel', visible: next ? '1' : '0', welcomepanelnonce: CONFIG.nonces?.welcome ?? '' });
	}, []);

	return [visible, save];
};

/**
 * "Show on dashboard": every widget, and the welcome panel, as a checkbox.
 *
 * @param {object}   props                 Props.
 * @param {string[]} props.hidden          Hidden box ids.
 * @param {Function} props.onToggle        Toggle a box.
 * @param {boolean}  props.welcomeVisible  Whether the welcome panel shows.
 * @param {Function} props.onToggleWelcome Toggle the welcome panel.
 * @returns {object} The menu.
 */
const ShowMenu = ({ hidden, onToggle, welcomeVisible, onToggleWelcome }) => (
	<DropdownMenu
		icon={cog}
		label={__('Show on dashboard', 'admin-redesign-exploration')}
		toggleProps={{ size: 'compact' }}
		popoverProps={{ placement: 'bottom-end' }}
	>
		{() => (
			<MenuGroup label={__('Show on dashboard', 'admin-redesign-exploration')}>
				{CONFIG.welcome && (
					<MenuItem
						role="menuitemcheckbox"
						isSelected={welcomeVisible}
						icon={welcomeVisible ? check : null}
						onClick={() => onToggleWelcome(!welcomeVisible)}
					>
						{__('Welcome', 'admin-redesign-exploration')}
					</MenuItem>
				)}
				{COLUMNS.flatMap((column) => column.widgets).map((id) => {
					const isShown = !hidden.includes(id);

					return (
						<MenuItem
							key={id}
							role="menuitemcheckbox"
							isSelected={isShown}
							icon={isShown ? check : null}
							onClick={() => onToggle(id)}
						>
							{WIDGETS[id]?.title || id}
						</MenuItem>
					);
				})}
			</MenuGroup>
		)}
	</DropdownMenu>
);

const DashboardStage = () => {
	const { closed, hidden, toggleClosed, toggleHidden } = usePostboxState();
	const [welcomeVisible, setWelcomeVisible] = useWelcome();
	const allHidden = COLUMNS.every((column) => column.widgets.every((id) => hidden.includes(id)));

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Dashboard', 'admin-redesign-exploration')}
			actions={
				<>
					<ShowMenu hidden={hidden} onToggle={toggleHidden} welcomeVisible={welcomeVisible} onToggleWelcome={setWelcomeVisible} />
					<ClassicViewLink url={CONFIG.classicUrl} />
				</>
			}
		>
			<div className="admin-redesign-dashboard">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />

				{CONFIG.welcome && welcomeVisible && <WelcomePanel onDismiss={() => setWelcomeVisible(false)} />}

				{/* `dashboard-widgets` is the id plugin styles for widgets are scoped to. */}
				<div id="dashboard-widgets" className="admin-redesign-dashboard__columns" hidden={allHidden}>
					{COLUMNS.map((column) => (
						<div key={column.context} className="admin-redesign-dashboard__column" data-context={column.context}>
							{column.widgets.map((id) => {
								const widget = WIDGETS[id];
								const Core = widget?.kind === 'core' ? CORE[id] : null;

								if (!widget) {
									return null;
								}

								return (
									<WidgetCard
										key={id}
										id={id}
										title={widget.title}
										className={Core ? 'is-core' : 'is-legacy'}
										isClosed={closed.includes(id)}
										isHidden={hidden.includes(id)}
										onToggle={() => toggleClosed(id)}
										actions={
											widget.configureUrl ? (
												<a className="admin-redesign-dashboard-card__configure" href={widget.configureUrl}>
													{__('Configure', 'admin-redesign-exploration')}
												</a>
											) : null
										}
									>
										{Core ? <Core /> : <LegacyWidget id={id} />}
									</WidgetCard>
								);
							})}
						</div>
					))}
				</div>

				{allHidden && (
					<p className="admin-redesign-dashboard-empty">
						{__('Every widget is hidden. Choose what shows from “Show on dashboard” above.', 'admin-redesign-exploration')}
					</p>
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(DashboardStage);
