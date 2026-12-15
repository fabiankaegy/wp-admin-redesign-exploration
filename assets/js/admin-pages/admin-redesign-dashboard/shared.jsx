/**
 * What the Dashboard's widgets share: the payload, core's admin-ajax calls, dates, the card.
 */

import { useId } from '@wordpress/element';
import { Button, DropdownMenu, MenuGroup, MenuItem } from '@wordpress/components';
import { Icon, chevronDown, chevronUp, dragHandle, moreVertical } from '@wordpress/icons';
import { __, sprintf } from '@wordpress/i18n';
import { dateI18n, getSettings } from '@wordpress/date';

export const CONFIG = window.adminRedesignDashboard ?? {};

export const list = (value) => (Array.isArray(value) ? value : []);

/**
 * POST to admin-ajax.php, the way core's own dashboard scripts do.
 *
 * @param {object} fields Form fields, `action` included.
 * @returns {Promise<Response>} The response.
 */
export const postAjax = (fields) =>
	fetch(CONFIG.ajaxUrl, {
		method: 'POST',
		credentials: 'same-origin',
		body: new URLSearchParams(fields),
	});

/**
 * Store which boxes are collapsed and which are hidden, through core's own action. It writes
 * both lists every time, so both are always sent.
 *
 * @param {string[]} closed Collapsed box ids.
 * @param {string[]} hidden Hidden box ids.
 * @returns {Promise<Response>} The response.
 */
export const savePostboxes = (closed, hidden) =>
	postAjax({
		action: 'closed-postboxes',
		closedpostboxesnonce: CONFIG.nonces?.postboxes ?? '',
		page: CONFIG.page || 'dashboard',
		closed: closed.join(','),
		hidden: hidden.join(','),
	});

/** The meta box contexts, in column order. */
export const CONTEXTS = ['normal', 'side', 'column3', 'column4'];

/**
 * Store each column's boxes, through core's own action. `page_columns` 0 leaves the stored
 * column count alone.
 *
 * @param {string[][]} layout Box ids per context, in `CONTEXTS` order.
 * @returns {Promise<Response>} The response.
 */
export const saveOrder = (layout) => {
	const fields = {
		action: 'meta-box-order',
		_ajax_nonce: CONFIG.nonces?.order ?? '',
		page: CONFIG.page || 'dashboard',
		page_columns: '0',
	};
	CONTEXTS.forEach((context, index) => {
		fields[`order[${context}]`] = (layout[index] ?? []).join(',');
	});
	return postAjax(fields);
};

/**
 * Run one of core's comment moderation actions (`dim-comment`, `delete-comment`), the ones its
 * own dashboard and Comments screen use, so every hook they fire still fires.
 *
 * @param {object} fields Action, id, nonce and flags.
 * @returns {Promise<void>} Rejects when core says no.
 */
export const moderate = async (fields) => {
	const response = await postAjax(fields);
	const text = (await response.text()).trim();

	if (!response.ok || text === '0' || text === '-1' || text.includes('<wp_error')) {
		throw new Error(__('The comment could not be changed.', 'admin-redesign-exploration'));
	}
};

/**
 * A date the way core's Activity widget writes it: "Today, 3:45 pm", "Tomorrow, 9:00 am",
 * "Mar 4, 3:45 pm", or with the year when it is not this one.
 *
 * @param {string} iso ISO 8601 date.
 * @returns {string} The label.
 */
export const relativeDate = (iso) => {
	const settings = getSettings();
	const time = settings.formats?.time || 'g:i a';
	const date = new Date(iso);
	const day = (d) => dateI18n('Y-m-d', d);
	const now = new Date();
	const tomorrow = new Date(now.getTime() + 86400000);
	const yesterday = new Date(now.getTime() - 86400000);

	if (day(date) === day(now)) {
		/* translators: %s: time. */
		return __('Today, %s', 'admin-redesign-exploration').replace('%s', dateI18n(time, date));
	}
	if (day(date) === day(tomorrow)) {
		/* translators: %s: time. */
		return __('Tomorrow, %s', 'admin-redesign-exploration').replace('%s', dateI18n(time, date));
	}
	if (day(date) === day(yesterday)) {
		/* translators: %s: time. */
		return __('Yesterday, %s', 'admin-redesign-exploration').replace('%s', dateI18n(time, date));
	}
	if (dateI18n('Y', date) === dateI18n('Y', now)) {
		return dateI18n(`M j, ${time}`, date);
	}

	return dateI18n('M j, Y', date);
};

/**
 * One dashboard widget: a titled card with a drag handle, a collapse button and a menu.
 *
 * The body stays mounted while collapsed, hidden or configuring, only `hidden`: a
 * compatibility-mode widget's markup was moved into it once, with its plugin's event handlers
 * on it, and must not be thrown away and drawn again.
 *
 * @param {object}   props               Props.
 * @param {string}   props.id            Box id.
 * @param {string}   props.title         Title.
 * @param {boolean}  props.isClosed      Collapsed.
 * @param {boolean}  props.isHidden      Hidden from the dashboard.
 * @param {boolean}  props.isDragging    Being dragged: drawn as the drop placeholder.
 * @param {Function} props.onToggle      Collapse or expand.
 * @param {Function} props.onDragStart   Pointer down on the handle.
 * @param {Array}    props.menu          Menu items: `{ label, icon, onClick, isDisabled }`.
 * @param {object}   [props.headerExtra] Header content before the buttons.
 * @param {string}   [props.className]   Extra class.
 * @param {object}   props.children      Body.
 * @returns {object} The card.
 */
export const WidgetCard = ({
	id,
	title,
	isClosed,
	isHidden,
	isDragging,
	onToggle,
	onDragStart,
	menu,
	headerExtra,
	className,
	children,
}) => {
	const bodyId = useId();

	return (
		<section
			className={[
				'admin-redesign-dashboard-card',
				className,
				isClosed && 'is-closed',
				isDragging && 'is-dragging',
			]
				.filter(Boolean)
				.join(' ')}
			data-widget={id}
			hidden={isHidden}
			aria-labelledby={`${bodyId}-title`}
		>
			<header className="admin-redesign-dashboard-card__header">
				<button
					type="button"
					className="admin-redesign-dashboard-card__handle"
					aria-label={sprintf(
						/* translators: %s: widget title. */
						__('Drag to move %s. Use the widget menu to move it with the keyboard.', 'admin-redesign-exploration'),
						title,
					)}
					tabIndex={-1}
					onPointerDown={onDragStart}
				>
					<Icon icon={dragHandle} size={20} />
				</button>
				<h2 id={`${bodyId}-title`} className="admin-redesign-dashboard-card__title">
					{title}
				</h2>
				<div className="admin-redesign-dashboard-card__actions">
					{headerExtra}
					<Button
						size="small"
						icon={isClosed ? chevronDown : chevronUp}
						label={isClosed ? __('Expand', 'admin-redesign-exploration') : __('Collapse', 'admin-redesign-exploration')}
						aria-expanded={!isClosed}
						aria-controls={bodyId}
						onClick={onToggle}
					/>
					<DropdownMenu
						icon={moreVertical}
						label={sprintf(
							/* translators: %s: widget title. */
							__('%s options', 'admin-redesign-exploration'),
							title,
						)}
						toggleProps={{ size: 'small' }}
						popoverProps={{ placement: 'bottom-end' }}
					>
						{({ onClose }) =>
							menu.map((group, index) => (
								// Groups are fixed per card.
								// eslint-disable-next-line react/no-array-index-key
								<MenuGroup key={index}>
									{group.map((item) => (
										<MenuItem
											key={item.label}
											icon={item.icon}
											iconPosition="left"
											disabled={item.isDisabled}
											isDestructive={item.isDestructive}
											onClick={() => {
												item.onClick();
												onClose();
											}}
										>
											{item.label}
										</MenuItem>
									))}
								</MenuGroup>
							))
						}
					</DropdownMenu>
				</div>
			</header>
			<div id={bodyId} className="admin-redesign-dashboard-card__body" hidden={isClosed}>
				{children}
			</div>
		</section>
	);
};

/**
 * A short list's empty line.
 *
 * @param {object} props          Props.
 * @param {object} props.children Text.
 * @returns {object} The paragraph.
 */
export const Empty = ({ children }) => <p className="admin-redesign-dashboard-empty">{children}</p>;
