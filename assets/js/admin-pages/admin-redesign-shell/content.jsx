/**
 * The app shell: every boot screen in one application.
 *
 * Core's boot app is mounted once per document with ONE route, and this module is that route's
 * content: its `stage` renders whichever screen is current. Moving to another screen swaps what
 * the stage renders; the app around it — the router, the layout, the notices, the data stores —
 * and the admin menu and toolbar outside it all stay.
 *
 * `start()` is the page's bootstrap (`AdminRedesign\Admin\Shell` prints the call in place of the
 * generated page's own). See `navigate.js` for how a screen is arrived at, `document.js` for what
 * is taken from its document, and `menu.jsx` for the admin menu.
 */

import { __ } from '@wordpress/i18n';
import { Button } from '@wordpress/components';
import { Component, useEffect, useLayoutEffect, useReducer, useRef } from '@wordpress/element';
import { useSearch } from '@wordpress/route';

import { onShown, rendered } from './navigate';
import { useShell } from './store';

import './shell.css';

export { start } from './navigate';

/** How long the stage waits for the router to read a screen's own state before mounting it anyway. */
const GATE_MS = 300;

/**
 * Keeps a screen that threw from taking the shell with it: the menu and toolbar still work, and
 * loading the page is one click away.
 */
class ScreenBoundary extends Component {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch(error) {
		// eslint-disable-next-line no-console
		console.error('[admin-redesign] A screen failed to render.', error);
	}

	render() {
		if (!this.state.failed) {
			return this.props.children;
		}

		return (
			<div className="admin-redesign-shell-error" role="alert">
				<p>{__('This screen could not be shown.', 'admin-redesign-exploration')}</p>
				<Button variant="secondary" onClick={() => window.location.reload()}>
					{__('Reload the page', 'admin-redesign-exploration')}
				</Button>
			</div>
		);
	}
}

/**
 * The one stage of the boot app: the current screen's.
 *
 * @returns {Element|null} The screen.
 */
function ShellStage() {
	const screen = useShell((state) => state.screen);
	const search = useSearch({ strict: false });
	const shown = useRef(screen);
	const [, retry] = useReducer((count) => count + 1, 0);

	rendered.search = search;
	rendered.href = window.location.href;

	/*
	 * A screen whose own route state differs from the last one's is held until the router has
	 * read it from the URL (see `commitScreen()`): the search changes identity when it has.
	 */
	const gate = screen?.gate;
	const isHeld = !!gate && !gate.expired && search === gate.from;

	if (!isHeld) {
		shown.current = screen;
	}

	useEffect(() => {
		if (!isHeld) {
			return undefined;
		}

		const timer = setTimeout(() => {
			gate.expired = true;
			retry();
		}, GATE_MS);

		return () => clearTimeout(timer);
	}, [isHeld, gate]);

	const current = shown.current;

	useLayoutEffect(() => {
		if (current) {
			onShown(current);
		}
	}, [current]);

	if (!current?.Stage) {
		return null;
	}

	const { Stage } = current;

	// Keyed by the commit: arriving at a screen always mounts it afresh.
	return (
		<ScreenBoundary key={current.id}>
			<Stage />
		</ScreenBoundary>
	);
}

export const stage = ShellStage;
