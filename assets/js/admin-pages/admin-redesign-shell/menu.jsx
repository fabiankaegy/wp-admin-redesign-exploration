/**
 * The admin menu, rendered in the browser.
 *
 * The server still prints the menu, and that markup is still the source: plugins add to it in
 * PHP, with their own classes, icons and counts, and nothing else describes it. The shell reads
 * the markup into a model once per document — this one at load, a fetched one on every
 * navigation — and renders the same markup from it with React, so core's and the skin's CSS apply
 * as they do to the server's.
 *
 * What changes is who decides the state. Which item is current is the shell's to say, so it moves
 * the moment a link is clicked instead of when the next page arrives; the server's own answer
 * replaces the guess when its document comes in. Flyouts and folding, which core binds to the
 * server's elements at load, are handled here.
 *
 * And because the items are the same elements from one screen to the next, the current item's
 * submenu can open and the last one's close as one movement: the items below slide to where they
 * are going instead of being somewhere else in the next frame. Both are CSS transitions between
 * two states (`shell.css`), so a click halfway turns the movement around from where it is.
 */

import { createRoot, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from '@wordpress/element';

import { getConfig, screenKey } from './urls';
import { setState, useShell } from './store';

/** Classes that say which item is current or open: state, set when rendering. */
const STATE_CLASSES = ['wp-has-current-submenu', 'wp-menu-open', 'wp-not-current-submenu', 'current', 'opensub', 'selected'];

/** Attributes that follow from the state, or that React takes under another name. */
const STATE_ATTRIBUTES = ['class', 'style', 'aria-current', 'aria-haspopup', 'data-ariahaspopup'];

const OPEN_MS = 90;
const CLOSE_MS = 200;

/** How long the menu may count as moving when nothing says it has stopped. */
const SETTLE_MS = 1000;

/** Recoloured icons, by source and colour. */
const painted = new Map();

/**
 * A plugin's SVG menu icon in one of the colour scheme's icon colours.
 *
 * Plugins hand `add_menu_page()` a base64 SVG, which core prints as a background image and
 * recolours by script (`wp.svgPainter`): once at load, and on hover. The painter keeps the
 * elements it found at load, and the shell's menu is other elements, so the shell does the same
 * recolouring itself, the way core does it.
 *
 * @param {string} icon  The icon, base64.
 * @param {string} color A hex colour.
 * @returns {string|null} The icon in that colour, base64; null when it cannot be read.
 */
function paintIcon(icon, color) {
	const key = `${color}:${icon}`;

	if (!painted.has(key)) {
		let result = null;

		try {
			result = window.btoa(
				window
					.atob(icon)
					.replace(/fill="(.+?)"/g, `fill="${color}"`)
					.replace(/style="(.+?)"/g, `style="fill:${color}"`)
					.replace(/fill:.*?;/g, `fill: ${color};`),
			);
		} catch {
			// Not base64, or not Latin-1: the icon stays as the server printed it.
		}

		painted.set(key, result);
	}

	return painted.get(key);
}

/**
 * An element's classes without the state ones.
 *
 * @param {Element} element Element.
 * @returns {string} Class names.
 */
function baseClasses(element) {
	return Array.from(element.classList)
		.filter((name) => !STATE_CLASSES.includes(name))
		.join(' ');
}

/**
 * An element's attributes as React props, without the ones the state decides.
 *
 * @param {Element} element Element.
 * @returns {object} Props.
 */
function baseProps(element) {
	const props = {};

	for (const { name, value } of element.attributes) {
		// An inline handler is a string here, which React would not take.
		if (!STATE_ATTRIBUTES.includes(name) && !name.startsWith('on')) {
			props['tabindex' === name ? 'tabIndex' : name] = value;
		}
	}

	return props;
}

/**
 * Read the server's menu markup into a model.
 *
 * @param {Element|null} list The `#adminmenu` element of a document.
 * @returns {object|null} `{ items, current }`, or null without a menu.
 */
export function parseMenu(list) {
	if (!list) {
		return null;
	}

	const current = { top: null, sub: null };

	const items = Array.from(list.children, (li, index) => {
		const link = li.querySelector(':scope > a');
		const key = li.id || `item-${index}`;

		if ('collapse-menu' === li.id) {
			const button = li.querySelector('button');

			return { kind: 'collapse', key, props: baseProps(li), className: baseClasses(li), label: button?.getAttribute('aria-label') ?? '', html: button?.innerHTML ?? '' };
		}

		if (!link) {
			return { kind: 'static', key, props: baseProps(li), className: baseClasses(li), html: li.innerHTML };
		}

		const submenu = li.querySelector(':scope > .wp-submenu');
		const icon = link.querySelector('.wp-menu-image')?.getAttribute('style')?.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/)?.[1];

		if (li.classList.contains('wp-has-current-submenu') || li.classList.contains('current')) {
			current.top = key;
		}

		return {
			kind: 'item',
			key,
			props: baseProps(li),
			className: baseClasses(li),
			link: { props: baseProps(link), className: baseClasses(link), html: link.innerHTML, icon },
			submenu: submenu && {
				className: submenu.className,
				items: Array.from(submenu.children, (child, childIndex) => {
					const childLink = child.querySelector(':scope > a');

					if (!childLink) {
						return { key: `head-${childIndex}`, props: baseProps(child), className: baseClasses(child), html: child.innerHTML };
					}

					if (child.classList.contains('current')) {
						current.sub = childLink.getAttribute('href');
					}

					return {
						key: childLink.getAttribute('href') || `item-${childIndex}`,
						props: baseProps(child),
						className: baseClasses(child),
						link: { props: baseProps(childLink), className: baseClasses(childLink), html: childLink.innerHTML },
					};
				}),
			},
		};
	});

	return { items, current };
}

/**
 * Which item a URL makes current, going by the menu's own links.
 *
 * @param {object[]} items The menu's items.
 * @param {string}   url   The URL being navigated to.
 * @returns {object|null} `{ top, sub }`, or null when no link in the menu leads there.
 */
function currentFor(items, url) {
	const target = screenKey(url);
	const leadsThere = (href) => href && screenKey(new URL(href, getConfig().adminUrl)) === target;

	for (const item of items) {
		const sub = item.submenu?.items.find((child) => leadsThere(child.link?.props.href));

		if (sub) {
			return { top: item.key, sub: sub.link.props.href };
		}
	}

	const top = items.find((item) => leadsThere(item.link?.props.href));

	return top ? { top: top.key, sub: null } : null;
}

/**
 * Fold or unfold the menu, as core's own button handler does (`common.js`), and remember it.
 *
 * @returns {boolean} Whether the menu is folded now.
 */
function toggleFold() {
	const { classList } = document.body;
	let folded;

	if (window.innerWidth <= 960) {
		// Folded by core at this width unless the person unfolded it.
		folded = !classList.contains('auto-fold');
		classList.toggle('auto-fold', folded);

		if (!folded) {
			classList.remove('folded');
			window.setUserSetting?.('mfold', 'o');
		}

		window.setUserSetting?.('unfold', folded ? 0 : 1);
	} else {
		folded = !classList.contains('folded');
		classList.toggle('folded', folded);
		window.setUserSetting?.('mfold', folded ? 'f' : 'o');
	}

	window.jQuery?.(document).trigger('wp-collapse-menu', { state: folded ? 'folded' : 'open' });

	return folded;
}

/**
 * Whether the menu is folded: by the person, or by core at widths it folds at.
 *
 * @returns {boolean} Folded.
 */
function isFolded() {
	const { classList } = document.body;

	return classList.contains('folded') || (classList.contains('auto-fold') && window.innerWidth <= 960 && window.innerWidth > 782);
}

/**
 * Keep a flyout inside the viewport, as core's `adjustSubmenu()` does.
 *
 * @param {HTMLElement} item The open menu item.
 * @returns {Function} Undo.
 */
function fitFlyout(item) {
	const submenu = item.querySelector(':scope > .wp-submenu');

	if (!submenu) {
		return () => {};
	}

	const overflow = submenu.getBoundingClientRect().bottom - (window.innerHeight - 10);
	const room = item.getBoundingClientRect().top - 40;

	if (overflow > 1 && room > 1) {
		submenu.style.marginTop = `-${Math.min(overflow, room)}px`;
	}

	return () => {
		submenu.style.marginTop = '';
	};
}

/**
 * One top-level item and its submenu.
 *
 * A submenu is either in place, under its item, or a flyout beside the menu; core's classes on the
 * item say which. The current item's is in place. So is the one that was current a moment ago,
 * for as long as it takes to close (`isClosing`): it has to stay in the menu's flow to have a
 * height to close from. Only the item's own classes say that; its link is an ordinary item's
 * again from the click.
 *
 * @param {object}   props            Props.
 * @param {object}   props.item       The item.
 * @param {boolean}  props.isCurrent  Whether it, or one of its children, is the current screen.
 * @param {string}   props.currentSub The current child's link, if any.
 * @param {boolean}  props.isOpen     Whether its flyout is open.
 * @param {boolean}  props.isClosing  Whether its submenu, in place a moment ago, is closing.
 * @param {boolean}  props.animates   Whether submenus open and close in place at all right now.
 * @param {Function} props.onOpen     Called with whether the flyout should be open.
 * @param {Function} props.onClosed   Called once the submenu has closed.
 * @returns {Element} The item.
 */
function MenuItem({ item, isCurrent, currentSub, isOpen, isClosing, animates, onOpen, onClosed }) {
	const ref = useRef(null);
	const { submenu, link } = item;

	let state = 'wp-not-current-submenu';

	if (isCurrent) {
		state = submenu ? 'wp-has-current-submenu wp-menu-open' : 'current';
	}

	const inPlace = 'wp-has-current-submenu wp-menu-open';
	let expansion;

	if (submenu && animates) {
		expansion = isCurrent ? 'open' : 'closed';
	}

	// After the browser has laid the flyout out, before it paints it.
	useLayoutEffect(() => (isOpen && ref.current ? fitFlyout(ref.current) : undefined), [isOpen]);

	// A plugin's SVG icon, in the colour of the item's state (`paintIcon()`).
	const [hovered, setHovered] = useState(false);
	const scheme = window._wpColorScheme?.icons;
	let color = scheme?.base;

	if (isCurrent) {
		color = scheme?.current;
	} else if (hovered || isOpen) {
		color = scheme?.focus;
	}

	useLayoutEffect(() => {
		const image = link.icon && /^#[0-9a-f]{3,8}$/i.test(color ?? '') ? ref.current?.querySelector(':scope > a .wp-menu-image') : null;
		const icon = image && paintIcon(link.icon, color);

		if (icon) {
			image.setAttribute('style', `background-image: url("data:image/svg+xml;base64,${icon}") !important;`);
		}
	}, [link.icon, link.html, color]);

	/*
	 * A submenu that was closing in place has closed: it is a flyout from here. Only the end of
	 * the movement says so. Turning around halfway cancels the movement it interrupts, and that
	 * is not the submenu having closed.
	 */
	useEffect(() => {
		const element = ref.current;

		if (!isClosing || !element) {
			return undefined;
		}

		const onEnd = (event) => {
			if (event.target === element && 'grid-template-rows' === event.propertyName) {
				onClosed(item.key);
			}
		};

		element.addEventListener('transitionend', onEnd);

		return () => element.removeEventListener('transitionend', onEnd);
	}, [isClosing, onClosed, item.key]);

	return (
		<li
			{...item.props}
			ref={ref}
			className={`${item.className} ${isClosing ? inPlace : state}${isOpen ? ' opensub' : ''}`}
			data-submenu={expansion}
			onPointerEnter={(event) => {
				setHovered(true);

				if ('mouse' === event.pointerType) {
					onOpen(true, ref.current, event);
				}
			}}
			onPointerMove={(event) => 'mouse' === event.pointerType && !isOpen && onOpen(true, ref.current, event)}
			onPointerLeave={(event) => {
				setHovered(false);

				if ('mouse' === event.pointerType) {
					onOpen(false, ref.current);
				}
			}}
			onFocus={() => onOpen(true, ref.current)}
			onBlur={(event) => !ref.current?.contains(event.relatedTarget) && onOpen(false, ref.current)}
		>
			<a
				{...link.props}
				className={`${link.className} ${state}`}
				aria-current={isCurrent && !submenu ? 'page' : undefined}
				aria-haspopup={submenu && !isCurrent ? 'menu' : undefined}
				dangerouslySetInnerHTML={{ __html: link.html }}
			/>
			{submenu && (
				<ul className={submenu.className}>
					{submenu.items.map((child) => {
						const isCurrentChild = isCurrent && !!child.link && child.link.props.href === currentSub;
						const childState = isCurrentChild ? ' current' : '';

						return child.link ? (
							<li key={child.key} {...child.props} className={child.className + childState}>
								<a
									{...child.link.props}
									className={child.link.className + childState}
									aria-current={isCurrentChild ? 'page' : undefined}
									dangerouslySetInnerHTML={{ __html: child.link.html }}
								/>
							</li>
						) : (
							<li key={child.key} {...child.props} className={child.className} dangerouslySetInnerHTML={{ __html: child.html }} />
						);
					})}
				</ul>
			)}
		</li>
	);
}

/**
 * The admin menu.
 *
 * @param {object}      props      Props.
 * @param {HTMLElement} props.list The `<ul>` the menu renders into.
 * @returns {Element[]} The menu's items; the `<ul>` is the root's container.
 */
function Menu({ list }) {
	const menu = useShell((state) => state.menu);
	const pendingUrl = useShell((state) => state.pendingUrl);
	const [open, setOpen] = useState(null);
	const [folded, setFolded] = useState(isFolded);
	const [wide, setWide] = useState(() => window.innerWidth > 782);
	const [, redraw] = useReducer((count) => count + 1, 0);
	const timer = useRef();
	const settling = useRef();
	// Where the pointer is, and where it was when the menu last rearranged itself under it.
	const pointer = useRef({ x: -1, y: -1 });
	const rest = useRef(null);

	// The item a click is on its way to is current already: the screen follows.
	const current = useMemo(
		() => (pendingUrl && currentFor(menu.items, pendingUrl)) || menu.current,
		[menu, pendingUrl],
	);

	/*
	 * Submenus open and close in place only where one is in place to begin with: not folded, where
	 * every submenu is a flyout, and not in core's small-screen menu, which opens them itself.
	 * Without motion there is nothing to wait for, so nothing is kept closing.
	 */
	const animates = wide && !folded && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const moves = useRef(animates);

	moves.current = animates;

	/*
	 * The items that were current a moment ago, whose submenus are still closing in place, and
	 * the item the last render had as current.
	 *
	 * Refs, brought up to date while rendering, and not state set while rendering: a state update
	 * made during a render is dropped when an earlier, lower-priority update to the same state is
	 * still waiting, and a pointer entering the menu queues exactly that a millisecond before the
	 * click. The submenu then closed with no movement at all, but only for real clicks.
	 */
	const closing = useRef(new Set()).current;
	const shown = useRef(current.top);

	// The current item changed: the last one's submenu starts closing, from wherever it is.
	if (current.top !== shown.current) {
		closing.delete(current.top);

		if (animates && menu.items.some((item) => item.key === shown.current && item.submenu)) {
			closing.add(shown.current);
		}

		shown.current = current.top;
	}

	if (!animates) {
		closing.clear();
	}

	const onClosed = useCallback(
		(key) => {
			if (closing.delete(key)) {
				redraw();
			}
		},
		[closing],
	);

	useEffect(() => {
		const onResize = () => {
			setFolded(isFolded());
			setWide(window.innerWidth > 782);
		};

		window.addEventListener('resize', onResize);

		return () => window.removeEventListener('resize', onResize);
	}, []);

	useEffect(() => () => clearTimeout(timer.current), []);

	useEffect(() => {
		const onMove = (event) => {
			pointer.current = { x: event.clientX, y: event.clientY };

			// It moved: whatever is under it now is being pointed at.
			if (rest.current && (rest.current.x !== event.clientX || rest.current.y !== event.clientY)) {
				delete list.dataset.settling;
			}
		};

		window.addEventListener('pointermove', onMove, { passive: true });

		return () => window.removeEventListener('pointermove', onMove);
	}, [list]);

	/*
	 * The current item shows its submenu in place: a flyout left open on it would show it twice.
	 * And its submenu opening moves every item below it, so the pointer that clicked is now
	 * resting on another item without having gone there: that is not asking for its flyout.
	 */
	useLayoutEffect(() => {
		clearTimeout(timer.current);
		setOpen(null);
		rest.current = { ...pointer.current };

		// Until the items have stopped, or the pointer moves, none of them shows as hovered:
		// they are passing under the pointer, not being pointed at (`shell.css`).
		clearTimeout(settling.current);

		if (moves.current) {
			list.dataset.settling = '';
			settling.current = setTimeout(() => delete list.dataset.settling, SETTLE_MS);
		} else {
			delete list.dataset.settling;
		}
	}, [current.top, list]);

	// The items have stopped once no submenu's row is moving any more.
	useEffect(() => {
		const onEnd = (event) => {
			const isRow = (property) => 'grid-template-rows' === property;

			if (isRow(event.propertyName) && !list.getAnimations({ subtree: true }).some((animation) => isRow(animation.transitionProperty))) {
				clearTimeout(settling.current);
				delete list.dataset.settling;
			}
		};

		list.addEventListener('transitionend', onEnd);

		return () => {
			list.removeEventListener('transitionend', onEnd);
			clearTimeout(settling.current);
		};
	}, [list]);

	/**
	 * Open or close an item's flyout once the pointer has meant it: resting on the item, or gone
	 * from it for a moment.
	 *
	 * @param {string}       key     The item.
	 * @param {boolean}      wanted  Open or close.
	 * @param {HTMLElement}  element The item's element.
	 * @param {PointerEvent} [event] The pointer event asking, if one is.
	 */
	const onOpen = (key, wanted, element, event) => {
		if (!wanted) {
			clearTimeout(timer.current);
			timer.current = setTimeout(() => setOpen((now) => (now === key ? null : now)), CLOSE_MS);
			return;
		}

		if (event && rest.current?.x === event.clientX && rest.current?.y === event.clientY) {
			return;
		}

		// Back on the open item before it closed.
		if (open === key) {
			clearTimeout(timer.current);
			return;
		}

		// Asking for the flyout of a submenu that is still closing in place: it is a flyout now.
		onClosed(key);

		const submenu = element?.querySelector(':scope > .wp-submenu');

		// A submenu shown in place (the current item's) is no flyout; neither is core's small-screen menu.
		if (!submenu || parseInt(window.getComputedStyle(submenu).top, 10) > -5 || window.innerWidth <= 782) {
			return;
		}

		clearTimeout(timer.current);
		timer.current = setTimeout(() => setOpen(key), OPEN_MS);
	};

	return menu.items.map((item) => {
		if ('static' === item.kind) {
			return <li key={item.key} {...item.props} className={`${item.className} wp-not-current-submenu`} dangerouslySetInnerHTML={{ __html: item.html }} />;
		}

		if ('collapse' === item.kind) {
			return (
				<li key={item.key} {...item.props} className={item.className}>
					<button
						type="button"
						id="collapse-button"
						aria-label={item.label}
						aria-expanded={!folded}
						onClick={() => {
							setOpen(null);
							setFolded(toggleFold());
						}}
						dangerouslySetInnerHTML={{ __html: item.html }}
					/>
				</li>
			);
		}

		return (
			<MenuItem
				key={item.key}
				item={item}
				isCurrent={current.top === item.key}
				currentSub={current.sub}
				isOpen={open === item.key}
				isClosing={closing.has(item.key) && current.top !== item.key}
				animates={animates}
				onOpen={(wanted, element, event) => onOpen(item.key, wanted, element, event)}
				onClosed={onClosed}
			/>
		);
	});
}

/**
 * Take the admin menu over from the server's markup.
 */
export function mountMenu() {
	const list = document.getElementById('adminmenu');
	const menu = parseMenu(list);

	if (!list || !menu) {
		return;
	}

	setState({ menu });

	/*
	 * The `<ul>` itself is the container: core's small-screen handlers are delegated to it, and
	 * stay. The first render replaces the server's items with the same markup.
	 */
	createRoot(list).render(<Menu list={list} />);
}
