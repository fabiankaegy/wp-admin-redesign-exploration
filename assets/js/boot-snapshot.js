/**
 * Paint a boot screen's last frame while the screen boots.
 *
 * A boot screen's HTML is an empty mount: nothing of the screen exists until its script modules
 * have loaded, boot has rendered and the data has arrived. Navigating to one therefore cross-fades
 * (core's admin view transition) from the page you left into an empty content area, then builds
 * the screen up piece by piece in front of you.
 *
 * So each screen, once it has finished loading, keeps a copy of what it drew: the mount's markup
 * and the CSS boot injected at runtime for it, in `localStorage`, so a new tab or window opens on
 * it too. Copies are filed per screen and route, whatever the route's query: the Posts list on
 * page 3 opens on the copy page 1 left, which has the same layout. The next load of that screen
 * paints the copy on its first frame, over the mount, from this script — inline and
 * parser-blocking, before boot has run. When the screen has drawn its own
 * content — its rows, cards or form (`config.ready`), or most of what the copy holds on a screen
 * that has none of those — the copy fades out over it. The data is fresh by then; the copy only
 * ever fills the time it takes to arrive.
 *
 * The copy is inert and lets every pointer event through: it is a picture of the screen, never
 * something to use. Copies are filed under `config.scope`, which changes with the build (hashed
 * class names change), the user and the login session; each load drops every copy filed under
 * another scope, and the login page drops them all, so what a list showed does not outlive the
 * session that saw it. Nothing is stored once the person has started using the screen, so the
 * copy is always the screen as a fresh load draws it.
 *
 * Printed by `AdminRedesign\Admin\BootSnapshot` inside `<admin-redesign-snapshot>`, as
 * `(function (config) { … })( config )`.
 *
 * @param {object} config       Settings from the server.
 * @param {string} config.scope Build, user and login session the copies are filed under.
 * @param {string} config.ready Selector that means the screen has drawn its content.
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
		storage = window.localStorage;
	} catch (e) {
		storage = null;
	}

	if (!host || !storage || !window.MutationObserver) {
		return;
	}

	var namespace = PREFIX + config.scope + ':';
	var ownKey = namespace + screen();
	// Runtime CSS by hash, shared by every copy: most of it is the same on every screen.
	var cssKey = namespace + 'css';

	forgetOtherScopes();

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

	/*
	 * The app shell moves between screens without loading their pages, so this script never runs
	 * for the screens it arrives at. It asks for their copies, and files new ones, through here.
	 */
	window.adminRedesignSnapshot = {
		read: function (url) {
			var entry = read(namespace + screen(new URL(url, window.location.href)));

			return entry ? entry.html : null;
		},
		capture: function (url) {
			capture(namespace + screen(new URL(url, window.location.href)));
		},
	};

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
	 * A screen: its URL, with boot's route (`p`) cut to its path. The route's query is only state
	 * — a page, a filter, a search — that leaves the layout as it is.
	 *
	 * @param {Location|URL} [where] The screen's URL. Default: the one this load is a visit to.
	 *
	 * @return {string} Screen.
	 */
	function screen(where) {
		var location = where || window.location;
		var params = new URLSearchParams(location.search);
		var route = (params.get('p') || '').split('?')[0];

		if ('' === route || '/' === route) {
			params.delete('p');
		} else {
			params.set('p', route);
		}

		var query = params.toString();

		return location.pathname + (query ? '?' + query : '');
	}

	/**
	 * Drop the copies of another build, user or login session.
	 */
	function forgetOtherScopes() {
		Object.keys(storage).forEach(function (stored) {
			if (0 === stored.indexOf(PREFIX) && 0 !== stored.indexOf(namespace)) {
				storage.removeItem(stored);
			}
		});
	}

	/**
	 * Fill the host with this screen's copy, if there is one.
	 *
	 * @return {boolean} Whether a copy was painted.
	 */
	function paint() {
		var entry = read(ownKey);
		var css = read(cssKey);

		if (!entry || !css) {
			return false;
		}

		var text = [];

		for (var i = 0; i < entry.css.length; i++) {
			// Another tab may have replaced the CSS between this copy's writes.
			if (!(entry.css[i] in css)) {
				return false;
			}

			text.push(css[entry.css[i]]);
		}

		snapshotCss = document.createElement('style');
		snapshotCss.textContent = text.join('\n');
		document.head.appendChild(snapshotCss);

		// Replaces this script too, which is done with by now.
		host.innerHTML = entry.html;

		return true;
	}

	function mount() {
		return document.querySelector('.boot-layout-container:not(#' + host.id + ')');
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
				// Still the screen this page was loaded as: the app shell may have moved on since.
				if (!interacted && !document.hidden && namespace + screen() === ownKey) {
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
	 * Store what the screen drew, for the next load of this screen.
	 *
	 * @param {string} [key] The screen's key. Default: the screen this load is a visit to.
	 */
	function capture(key) {
		var root = mount();

		key = key || ownKey;

		if (!root) {
			return;
		}

		var copy = root.cloneNode(true);

		// Markup that isn't the screen's own (a plugin's, moved in from the server) keeps its box and
		// none of its content: plugin scripts find their nodes by class, and would act on a copy too.
		var live = root.querySelectorAll('[data-boot-snapshot="skip"]');
		copy.querySelectorAll('[data-boot-snapshot="skip"]').forEach(function (node, index) {
			var height = live[index] ? live[index].getBoundingClientRect().height : 0;
			node.replaceChildren();
			node.style.minBlockSize = height + 'px';
		});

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

		var chunks = runtimeStyles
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
			});

		var stored = read(cssKey) || {};
		var css = {};
		var hashes = chunks.map(function (chunk) {
			var hash = hashOf(chunk);
			css[hash] = chunk;
			return hash;
		});

		// Keep what the other copies use, and nothing they no longer do.
		Object.keys(storage).forEach(function (name) {
			var entry = name !== cssKey && name !== key && 0 === name.indexOf(namespace) && read(name);

			(entry && entry.css ? entry.css : []).forEach(function (hash) {
				if (hash in stored) {
					css[hash] = stored[hash];
				}
			});
		});

		write(cssKey, css);
		write(key, { at: Date.now(), css: hashes, html: copy.innerHTML });
	}

	/**
	 * A short hash of a string (djb2), to file identical CSS once.
	 *
	 * @param {string} text Text.
	 *
	 * @return {string} Hash.
	 */
	function hashOf(text) {
		var hash = 5381;

		for (var i = 0; i < text.length; i++) {
			hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
		}

		return (hash >>> 0).toString(36) + text.length.toString(36);
	}

	function read(name) {
		try {
			return JSON.parse(storage.getItem(name) || 'null');
		} catch (e) {
			return null;
		}
	}

	/**
	 * Store one value; while storage is full, make room by dropping the oldest copy.
	 *
	 * @param {string} name  Key.
	 * @param {object} value Value.
	 */
	function write(name, value) {
		var json = JSON.stringify(value);

		for (;;) {
			try {
				storage.setItem(name, json);
				return;
			} catch (e) {
				var oldest = null;
				var oldestAt = Infinity;

				Object.keys(storage).forEach(function (stored) {
					var entry = stored !== cssKey && stored !== name && 0 === stored.indexOf(namespace) && read(stored);

					if (entry && entry.at < oldestAt) {
						oldest = stored;
						oldestAt = entry.at;
					}
				});

				if (!oldest) {
					// Too large to keep: this screen boots without a copy.
					return;
				}

				storage.removeItem(oldest);
			}
		}
	}
});
