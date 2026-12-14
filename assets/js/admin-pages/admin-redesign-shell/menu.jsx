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
 */

import { createRoot, useEffect, useLayoutEffect, useMemo, useRef, useState } from '@wordpress/element';

import { getConfig, screenKey } from './urls';
import { setState, useShell } from './store';

/** Classes that say which item is current or open: state, set when rendering. */
const STATE_CLASSES = ['wp-has-current-submenu', 'wp-menu-open', 'wp-not-current-submenu', 'current', 'opensub', 'selected'];

/** Attributes that follow from the state, or that React takes under another name. */
const STATE_ATTRIBUTES = ['class', 'style', 'aria-current', 'aria-haspopup', 'data-ariahaspopup'];

const OPEN_MS = 90;
const CLOSE_MS = 200;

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

		if (li.classList.contains('wp-has-current-submenu') || li.classList.contains('current')) {
			current.top = key;
		}

		return {
			kind: 'item',
			key,
			props: baseProps(li),
			className: baseClasses(li),
			link: { props: baseProps(link), className: baseClasses(link), html: link.innerHTML },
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
 * @param {object}   props           Props.
 * @param {object}   props.item      The item.
 * @param {boolean}  props.isCurrent Whether it, or one of its children, is the current screen.
 * @param {string}   props.currentSub The current child's link, if any.
 * @param {boolean}  props.isOpen    Whether its flyout is open.
 * @param {Function} props.onOpen    Called with whether the flyout should be open.
 * @returns {Element} The item.
 */
function MenuItem({ item, isCurrent, currentSub, isOpen, onOpen }) {
	const ref = useRef(null);
	const { submenu, link } = item;

	let state = 'wp-not-current-submenu';

	if (isCurrent) {
		state = submenu ? 'wp-has-current-submenu wp-menu-open' : 'current';
	}

	// After the browser has laid the flyout out, before it paints it.
	useLayoutEffect(() => (isOpen && ref.current ? fitFlyout(ref.current) : undefined), [isOpen]);

	return (
		<li
			{...item.props}
			ref={ref}
			className={`${item.className} ${state}${isOpen ? ' opensub' : ''}`}
			onPointerEnter={(event) => 'mouse' === event.pointerType && onOpen(true, ref.current, event)}
			onPointerMove={(event) => 'mouse' === event.pointerType && !isOpen && onOpen(true, ref.current, event)}
			onPointerLeave={(event) => 'mouse' === event.pointerType && onOpen(false, ref.current)}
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
 * @returns {Element[]} The menu's items; the `<ul>` is the root's container.
 */
function Menu() {
	const menu = useShell((state) => state.menu);
	const pendingUrl = useShell((state) => state.pendingUrl);
	const [open, setOpen] = useState(null);
	const [folded, setFolded] = useState(isFolded);
	const timer = useRef();
	// Where the pointer is, and where it was when the menu last rearranged itself under it.
	const pointer = useRef({ x: -1, y: -1 });
	const rest = useRef(null);

	// The item a click is on its way to is current already: the screen follows.
	const current = useMemo(
		() => (pendingUrl && currentFor(menu.items, pendingUrl)) || menu.current,
		[menu, pendingUrl],
	);

	// Core paints plugins' SVG icons by script, once, at load.
	useEffect(() => {
		window.wp?.svgPainter?.paint?.();
	}, [menu, current]);

	useEffect(() => {
		const onResize = () => setFolded(isFolded());

		window.addEventListener('resize', onResize);

		return () => window.removeEventListener('resize', onResize);
	}, []);

	useEffect(() => () => clearTimeout(timer.current), []);

	useEffect(() => {
		const onMove = (event) => {
			pointer.current = { x: event.clientX, y: event.clientY };
		};

		window.addEventListener('pointermove', onMove, { passive: true });

		return () => window.removeEventListener('pointermove', onMove);
	}, []);

	/*
	 * The current item shows its submenu in place: a flyout left open on it would show it twice.
	 * And its submenu opening moves every item below it, so the pointer that clicked is now
	 * resting on another item without having gone there: that is not asking for its flyout.
	 */
	useLayoutEffect(() => {
		clearTimeout(timer.current);
		setOpen(null);
		rest.current = { ...pointer.current };
	}, [current.top]);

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
				onOpen={(wanted, element, event) => onOpen(item.key, wanted, element, event)}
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
	createRoot(list).render(<Menu />);
}
