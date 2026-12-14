/**
 * Paint a boot screen's last frame while the screen boots.
 *
 * A boot screen's HTML is an empty mount: nothing of the screen exists until its script modules
 * have loaded, boot has rendered and the data has arrived. Navigating to one therefore cross-fades
 * (core's admin view transition) from the page you left into an empty content area, then builds
 * the screen up piece by piece in front of you.
 *
 * So each screen, once it has finished loading, keeps a copy of what it drew: the mount's markup
 * and the CSS boot injected at runtime for it, in `sessionStorage` under the URL it was loaded
 * from. The next load of that URL paints the copy on its first frame, over the mount, from this
 * script — inline and parser-blocking, before boot has run. When the screen has drawn its own
 * content — its rows, cards or form (`config.ready`), or most of what the copy holds on a screen
 * that has none of those — the copy fades out over it. The data is fresh by then; the copy only
 * ever fills the time it takes to arrive.
 *
 * The copy is inert and lets every pointer event through: it is a picture of the screen, never
 * something to use. A copy from another build (hashed class names change) or another user is
 * ignored, and nothing is stored once the person has started using the screen, so the copy is
 * always the screen as a fresh load draws it.
 *
 * Printed by `AdminRedesign\Admin\BootSnapshot` inside `<admin-redesign-snapshot>`, as
 * `(function (config) { … })( config )`.
 *
 * @param {object} config         Settings from the server.
 * @param {string} config.version Build fingerprint: a copy from another build is ignored.
 * @param {string} config.scope   User and screen handle the copies are filed under.
 * @param {string} config.ready   Selector that means the screen has drawn its content.
 */
(function (config) {
	var PREFIX = 'adminRedesignSnapshot:';
	var CAPTURE_DELAY_MS = 1000;
	var GIVE_UP_MS = 5000;
	var FADE_MS = 150;
	// How much of the copy the live screen has to have drawn before it takes over.
	var DRAWN_RATIO = 0.8;
	// Fewer elements than this is a screen still booting, not one worth keeping.
	var MIN_CAPTURE_SIZE = 40;

	var host = document.currentScript && document.currentScript.parentNode;
	var storage;

	try {
		storage = window.sessionStorage;
	} catch (e) {
		storage = null;
	}

	if (!host || !storage || !window.MutationObserver) {
		return;
	}

	var key = PREFIX + config.scope + ':' + location.pathname + location.search;
	var cssKey = PREFIX + config.scope + ':css';

	var snapshotCss = null;
	var restored = paint();
	var copySize = restored ? host.getElementsByTagName('*').length : 0;

	// Nothing to paint: the empty host has no reason to sit over the screen.
	if (!restored) {
		host.remove();
	}

	/*
	 * Every <style> boot adds from here on is CSS its modules inject at runtime — the layout's
	 * own, among others — which the next copy needs to look right before those modules have run.
	 */
	var runtimeStyles = [];

	new MutationObserver(function (records) {
		records.forEach(function (record) {
			record.addedNodes.forEach(function (node) {
				if ('STYLE' === node.nodeName && node !== snapshotCss) {
					runtimeStyles.push(node);
				}
			});
		});
	}).observe(document.head, { childList: true });

	var interacted = false;

	['pointerdown', 'keydown', 'wheel'].forEach(function (type) {
		window.addEventListener(
			type,
			function () {
				interacted = true;
				// Someone is using the screen: what is under the copy is what they are reaching for.
				clear(false);
			},
			{ capture: true, once: true, passive: true }
		);
	});

	var ready = false;
	var checkQueued = false;

	// Checked once a frame at most, however many nodes boot adds in it.
	var readyObserver = new MutationObserver(function () {
		if (ready || checkQueued) {
			return;
		}

		checkQueued = true;
		requestAnimationFrame(function () {
			checkQueued = false;

			if (!ready && drawn()) {
				onReady();
			}
		});
	});

	readyObserver.observe(document.documentElement, { childList: true, subtree: true });

	setTimeout(function () {
		if (!ready) {
			readyObserver.disconnect();
			clear(false);
		}
	}, GIVE_UP_MS);

	/*
	 * A screen with none of the `config.ready` markers and no copy yet never reports itself
	 * drawn; it still gets a copy once it has settled after the page's load event.
	 */
	window.addEventListener('load', function () {
		setTimeout(function () {
			var root = mount();

			if (!ready && root && root.getElementsByTagName('*').length > MIN_CAPTURE_SIZE) {
				ready = true;
				readyObserver.disconnect();
				clear(true);
				scheduleCapture();
			}
		}, GIVE_UP_MS / 2);
	});

	/**
	 * Fill the host with this URL's copy, if there is one from this build.
	 *
	 * @return {boolean} Whether a copy was painted.
	 */
	function paint() {
		var entry = read(key);
		var css = read(cssKey);

		if (!entry || !css || entry.version !== config.version || css.version !== config.version) {
			return false;
		}

		snapshotCss = document.createElement('style');
		snapshotCss.textContent = css.text;
		document.head.appendChild(snapshotCss);

		// Replaces this script too, which is done with by now.
		host.innerHTML = entry.html;

		return true;
	}

	function mount() {
		return document.querySelector('.boot-layout-container');
	}

	/**
	 * Whether the live screen has drawn its content: its rows, cards or form, or — on a screen
	 * with none of those — most of what the copy holds.
	 *
	 * @return {boolean} Drawn.
	 */
	function drawn() {
		var root = mount();

		if (!root) {
			return false;
		}

		if (root.querySelector(config.ready)) {
			return true;
		}

		return copySize > 0 && root.getElementsByTagName('*').length >= copySize * DRAWN_RATIO;
	}

	function onReady() {
		ready = true;
		readyObserver.disconnect();

		// The next frame paints the screen with its content under the copy; then hand over.
		requestAnimationFrame(function () {
			clear(true);
		});

		scheduleCapture();
	}

	function scheduleCapture() {
		setTimeout(function () {
			var idle = window.requestIdleCallback || setTimeout;

			idle(function () {
				if (!interacted && !document.hidden) {
					capture();
				}
			});
		}, CAPTURE_DELAY_MS);
	}

	/**
	 * Take the copy off the screen.
	 *
	 * @param {boolean} fade Fade it out over the screen's own content rather than drop it.
	 */
	function clear(fade) {
		if (!restored) {
			return;
		}

		restored = false;

		var remove = function () {
			host.remove();

			if (snapshotCss) {
				snapshotCss.remove();
			}
		};

		if (!fade || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			remove();
			return;
		}

		host.classList.add('is-leaving');
		setTimeout(remove, FADE_MS);
	}

	/**
	 * Store what the screen drew, for the next load of this URL.
	 */
	function capture() {
		var root = mount();

		if (!root) {
			return;
		}

		var copy = root.cloneNode(true);

		// An iframe would load a blank document into the copy; keep its box and drop the rest.
		copy.querySelectorAll('iframe').forEach(function (frame) {
			var box = document.createElement('div');
			box.className = frame.className;
			box.style.cssText = frame.style.cssText;
			frame.replaceWith(box);
		});

		copy.querySelectorAll('script, template').forEach(function (node) {
			node.remove();
		});

		// The live screen boots beside the copy: nothing in it may claim an id, a form name or focus.
		copy.querySelectorAll('[id], [name], [autofocus], [for]').forEach(function (node) {
			node.removeAttribute('id');
			node.removeAttribute('name');
			node.removeAttribute('autofocus');
			node.removeAttribute('for');
		});

		var css = runtimeStyles
			.filter(function (style) {
				return style.isConnected;
			})
			.map(function (style) {
				if (style.textContent) {
					return style.textContent;
				}

				// Styles inserted rule by rule (`insertRule`) have no text of their own.
				try {
					return Array.prototype.map
						.call(style.sheet.cssRules, function (rule) {
							return rule.cssText;
						})
						.join('');
				} catch (e) {
					return '';
				}
			})
			.join('\n');

		write(cssKey, { version: config.version, text: css });
		write(key, { version: config.version, html: copy.innerHTML });
	}

	function read(name) {
		try {
			return JSON.parse(storage.getItem(name) || 'null');
		} catch (e) {
			return null;
		}
	}

	/**
	 * Store one value; when the session's storage is full, make room by dropping every copy.
	 *
	 * @param {string} name  Key.
	 * @param {object} value Value.
	 */
	function write(name, value) {
		var json = JSON.stringify(value);

		try {
			storage.setItem(name, json);
		} catch (e) {
			Object.keys(storage).forEach(function (stored) {
				if (0 === stored.indexOf(PREFIX)) {
					storage.removeItem(stored);
				}
			});

			try {
				storage.setItem(name, json);
			} catch (ignored) {
				// Too large to keep: this screen boots without a copy.
			}
		}
	}
});
