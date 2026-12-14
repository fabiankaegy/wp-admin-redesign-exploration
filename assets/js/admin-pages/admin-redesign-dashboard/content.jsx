/**
 * Dashboard — content module.
 *
 * The widgets are core's meta boxes, laid out in the columns the user arranged them in (see
 * `DashboardScreen`). Core's own widgets are drawn here; every other one is in compatibility
 * mode, its classic markup moved into a card. Arranging, collapsing and choosing what shows
 * write the same user settings the classic screen does.
 *
 * Each card renders once, into a host element of its own, and moving a card moves that host
 * between columns. A card that moved columns as a React child would remount: a half-typed
 * Quick Draft would be lost, and a plugin's iframe reloaded.
 */

import { createPortal, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from '@wordpress/element';
import { DropdownMenu, MenuGroup, MenuItem } from '@wordpress/components';
import { arrowDown, arrowLeft, arrowRight, arrowUp, check, cog, unseen } from '@wordpress/icons';
import { __ } from '@wordpress/i18n';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { COLOR_SCHEME_EVENT, withColorScheme } from '../../admin-shared/color-scheme';
import { AdoptedNotices, ClassicViewLink } from '../../admin-shared/core-settings';
import { CONFIG, CONTEXTS, WidgetCard, list, postAjax, savePostboxes } from './shared';
import useLayout from './use-layout';
import ActivityWidget from './widgets/activity';
import EventsNewsWidget from './widgets/events-news';
import GlanceWidget from './widgets/glance';
import LegacyWidget, { AdoptedMarkup, announceResize, hasUnreadableText } from './widgets/legacy';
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
const IDS = Object.keys(WIDGETS);
const HAS_CONTROL = new Set(list(CONFIG.hasControl));
const INITIAL_LAYOUT = CONTEXTS.map((context) => list(list(CONFIG.columns).find((column) => column.context === context)?.widgets));

const titleOf = (id) => WIDGETS[id]?.title || id;

/**
 * Which boxes are collapsed and hidden, saved through core's own action on every change.
 *
 * @returns {object} State and togglers.
 */
const usePostboxState = () => {
	const [closed, setClosed] = useState(() => IDS.filter((id) => WIDGETS[id].closed));
	const [hidden, setHidden] = useState(() => IDS.filter((id) => WIDGETS[id].hidden));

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
 * @param {string[]} props.order           Box ids in page order.
 * @returns {object} The menu.
 */
const ShowMenu = ({ hidden, onToggle, welcomeVisible, onToggleWelcome, order }) => (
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
				{order.map((id) => {
					const isShown = !hidden.includes(id);

					return (
						<MenuItem
							key={id}
							role="menuitemcheckbox"
							isSelected={isShown}
							icon={isShown ? check : null}
							onClick={() => onToggle(id)}
						>
							{titleOf(id)}
						</MenuItem>
					);
				})}
			</MenuGroup>
		)}
	</DropdownMenu>
);

/**
 * A widget's Configure form, the one PHP printed, swapped in for its body.
 *
 * @param {object}   props          Props.
 * @param {string}   props.id       Box id.
 * @param {boolean}  props.isOpen   Shown.
 * @param {Function} props.onCancel Close it.
 * @returns {object} The form host.
 */
const ConfigurePanel = ({ id, isOpen, onCancel }) => (
	<div className="admin-redesign-dashboard-configure" hidden={!isOpen}>
		<AdoptedMarkup selector={`.admin-redesign-dashboard-control[data-control="${CSS.escape(id)}"]`} />
		<button type="button" className="button-link admin-redesign-dashboard-configure__cancel" onClick={onCancel}>
			{__('Cancel', 'admin-redesign-exploration')}
		</button>
	</div>
);

/**
 * Plugin notices that stay unreadable under the dark layer (their own dark text on the dark
 * notice surface) move to a group the dark layer doesn't reach, and read as light notices.
 * They move back, and are judged again, whenever the scheme changes.
 *
 * @returns {object} The light notices' group.
 */
const LightNotices = () => {
	const ref = useRef(null);

	useEffect(() => {
		const sort = () =>
			window.requestAnimationFrame(() => {
				const light = ref.current;
				const region = document.querySelector('.admin-redesign-dashboard .admin-redesign-core-settings__notices');
				if (!light || !region) {
					return;
				}
				[...light.children].forEach((notice) => region.appendChild(notice));
				if (!document.body.classList.contains('admin-redesign-scheme-dark')) {
					return;
				}
				[...region.children].forEach((notice) => {
					if (hasUnreadableText(notice)) {
						light.appendChild(notice);
					}
				});
			});

		// After AdoptedNotices has moved the notices in.
		const timer = window.setTimeout(sort, 0);
		window.addEventListener(COLOR_SCHEME_EVENT, sort);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener(COLOR_SCHEME_EVENT, sort);
		};
	}, []);

	return <div ref={ref} className="admin-redesign-dashboard__light-notices" />;
};

const DashboardStage = () => {
	const gridRef = useRef(null);
	const columnRefs = useRef([]);
	const { closed, hidden, toggleClosed, toggleHidden } = usePostboxState();
	const [welcomeVisible, setWelcomeVisible] = useWelcome();
	const [configuring, setConfiguring] = useState(null);
	const { columns, drag, move, canMove, startDrag } = useLayout({ initial: INITIAL_LAYOUT, gridRef, titleOf });

	// One host per card, for the life of the page.
	const hosts = useMemo(
		() =>
			new Map(
				IDS.map((id) => {
					const host = document.createElement('div');
					host.className = 'admin-redesign-dashboard__slot';
					return [id, host];
				}),
			),
		[],
	);

	/*
	 * Put each card's host in its column, in order, moving only the hosts that are out of place:
	 * moving a node reloads any iframe in it, so the cards around a moved one stay where they are.
	 */
	useLayoutEffect(() => {
		columns.forEach((ids, index) => {
			const column = columnRefs.current[index];
			if (!column) {
				return;
			}
			let cursor = column.firstChild;
			ids.forEach((id) => {
				const host = hosts.get(id);
				if (host === cursor) {
					cursor = cursor.nextSibling;
				} else if (host) {
					column.insertBefore(host, cursor);
				}
			});
		});
	});

	const order = columns.flat();
	const allHidden = order.every((id) => hidden.includes(id));

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Dashboard', 'admin-redesign-exploration')}
			actions={
				<>
					<ShowMenu
						hidden={hidden}
						onToggle={toggleHidden}
						welcomeVisible={welcomeVisible}
						onToggleWelcome={setWelcomeVisible}
						order={order}
					/>
					<ClassicViewLink url={CONFIG.classicUrl} />
				</>
			}
		>
			<div className="admin-redesign-dashboard">
				<AdoptedNotices legacyElementId={CONFIG.legacyElementId} />
				<LightNotices />

				{CONFIG.welcome && welcomeVisible && <WelcomePanel onDismiss={() => setWelcomeVisible(false)} />}

				{/* `dashboard-widgets` is the id plugin styles for widgets are scoped to. */}
				<div
					id="dashboard-widgets"
					ref={gridRef}
					className="admin-redesign-dashboard__columns"
					style={{ '--admin-redesign-dashboard-columns': columns.length }}
					hidden={allHidden}
				>
					{columns.map((ids, index) => (
						<div
							// A column is its position.
							// eslint-disable-next-line react/no-array-index-key
							key={index}
							ref={(element) => {
								columnRefs.current[index] = element;
							}}
							className={`admin-redesign-dashboard__column${ids.every((id) => hidden.includes(id)) ? ' is-empty' : ''}`}
							data-column={index}
							data-empty-label={__('Drag widgets here', 'admin-redesign-exploration')}
						/>
					))}
				</div>

				{allHidden && (
					<p className="admin-redesign-dashboard-empty">
						{__('Every widget is hidden. Choose what shows from “Show on dashboard” above.', 'admin-redesign-exploration')}
					</p>
				)}

				{IDS.map((id) => {
					const widget = WIDGETS[id];
					const Core = widget.kind === 'core' ? CORE[id] : null;
					const moves = canMove(id);
					const isConfiguring = configuring === id;

					return createPortal(
						<WidgetCard
							id={id}
							title={widget.title}
							className={Core ? 'is-core' : 'is-legacy'}
							isClosed={closed.includes(id)}
							isHidden={hidden.includes(id)}
							isDragging={drag?.id === id}
							onToggle={() => toggleClosed(id)}
							onDragStart={(event) => startDrag(id, event)}
							menu={[
								[
									...(HAS_CONTROL.has(id)
										? [{ label: __('Configure', 'admin-redesign-exploration'), icon: cog, onClick: () => setConfiguring(id) }]
										: []),
									{ label: __('Move up', 'admin-redesign-exploration'), icon: arrowUp, isDisabled: !moves.up, onClick: () => move(id, 'up') },
									{ label: __('Move down', 'admin-redesign-exploration'), icon: arrowDown, isDisabled: !moves.down, onClick: () => move(id, 'down') },
									...(columns.length > 1
										? [
												{
													label: __('Move to the previous column', 'admin-redesign-exploration'),
													icon: arrowLeft,
													isDisabled: !moves.left,
													onClick: () => move(id, 'left'),
												},
												{
													label: __('Move to the next column', 'admin-redesign-exploration'),
													icon: arrowRight,
													isDisabled: !moves.right,
													onClick: () => move(id, 'right'),
												},
											]
										: []),
								],
								[{ label: __('Hide from dashboard', 'admin-redesign-exploration'), icon: unseen, onClick: () => toggleHidden(id) }],
							]}
						>
							{HAS_CONTROL.has(id) && <ConfigurePanel id={id} isOpen={isConfiguring} onCancel={() => setConfiguring(null)} />}
							<div className="admin-redesign-dashboard-card__content" hidden={isConfiguring}>
								{Core ? <Core /> : <LegacyWidget id={id} />}
							</div>
						</WidgetCard>,
						hosts.get(id),
						id,
					);
				})}

				{drag && (
					<div className="admin-redesign-dashboard-ghost" style={{ transform: `translate(${drag.x + 12}px, ${drag.y + 12}px)` }} aria-hidden="true">
						{titleOf(drag.id)}
					</div>
				)}
			</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(DashboardStage);
