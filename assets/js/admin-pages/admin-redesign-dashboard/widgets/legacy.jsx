/**
 * Compatibility mode: markup PHP printed, moved into the page.
 *
 * Moved, not copied: a plugin's scripts bound their handlers to these nodes on DOM ready, and
 * a copy would have none. The nodes go back to the holder if the host ever unmounts, so
 * nothing a plugin holds a reference to is detached.
 */

import { useEffect, useRef, useState } from "@wordpress/element";
import { ThemeProvider } from "@wordpress/theme";

import { COLOR_SCHEME_EVENT } from "../../../admin-shared/color-scheme";
import { CONFIG } from "../shared";

const holder = () => document.getElementById(CONFIG.legacyElementId);

/**
 * Tell a widget it has a size now. Charts drawn while their box was `display: none` measured
 * nothing; most chart libraries redraw on `resize`.
 */
export const announceResize = () =>
  window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));

/**
 * Host for one element PHP printed into the holder.
 *
 * @param {object}   props             Props.
 * @param {string}   props.selector    Selector of the element, inside the holder.
 * @param {string}   [props.className] Host class.
 * @param {Function} [props.onAdopt]   Called with the host once the element is in it.
 * @returns {object} The host element.
 */
export const AdoptedMarkup = ({ selector, className, onAdopt }) => {
  const ref = useRef(null);

  useEffect(() => {
    const element = holder()?.querySelector(selector);
    const host = ref.current;

    if (!element || !host) {
      return undefined;
    }

    host.appendChild(element);
    announceResize();
    onAdopt?.(host);

    return () => {
      holder()?.appendChild(element);
    };
    // Adopt once; `onAdopt` is a fresh function each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector]);

  // Plugin markup stays out of the boot snapshot (see boot-snapshot.js).
  return <div ref={ref} className={className} data-boot-snapshot="skip" />;
};

/** sRGB channels of a computed colour, or null for a colour that isn't `rgb()`/`rgba()`. */
const parse = (color) => {
  const match = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(
    color,
  );
  return match
    ? {
        r: +match[1],
        g: +match[2],
        b: +match[3],
        a: match[4] === undefined ? 1 : +match[4],
      }
    : null;
};

const luminance = ({ r, g, b }) => {
  const [R, G, B] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The first opaque background behind `element`, up to `root`. */
const backgroundOf = (element, root) => {
  for (
    let node = element;
    node && node !== root.parentElement;
    node = node.parentElement
  ) {
    const color = parse(window.getComputedStyle(node).backgroundColor);
    if (color && color.a > 0.5) {
      return color;
    }
  }
  return parse(
    window.getComputedStyle(
      root.closest(".admin-redesign-dashboard-card") ?? root,
    ).backgroundColor,
  );
};

/**
 * Whether any text a plugin drew is unreadable where it sits: below 3:1 against its background.
 * Checks the first 300 elements that hold text directly, which is every widget seen so far,
 * collapsed or hidden ones included: computed colours don't need a layout.
 *
 * @param {HTMLElement} root The widget's host.
 * @returns {boolean} Unreadable text found.
 */
export const hasUnreadableText = (root) => {
  const elements = [...root.querySelectorAll("*")]
    .filter((element) =>
      [...element.childNodes].some(
        (node) => node.nodeType === 3 && node.textContent.trim(),
      ),
    )
    .slice(0, 300);

  return elements.some((element) => {
    // Text only screen readers get, or a part the plugin keeps hidden.
    if (
      element.closest(
        ".screen-reader-text, .hidden, [hidden]:not(.admin-redesign-dashboard-card, .admin-redesign-dashboard-card__body)",
      )
    ) {
      return false;
    }
    const text = parse(window.getComputedStyle(element).color);
    const background = backgroundOf(element, root);
    return text && background && text.a > 0.5 && contrast(text, background) < 3;
  });
};

/**
 * A compatibility-mode widget's body: its `postbox`, with the widget's id and its `inside`.
 *
 * In a dark scheme the classic-markup dark layer darkens core's own classes inside it. A plugin
 * that sets its own dark text defeats that, so a widget with unreadable text is drawn on a light
 * surface instead, on its own; every other widget stays dark.
 *
 * @param {object} props    Props.
 * @param {string} props.id Box id.
 * @returns {object} The host.
 */
const LegacyWidget = ({ id }) => {
  const hostRef = useRef(null);
  const observerRef = useRef(null);
  const [isLight, setIsLight] = useState(false);
  const [scheme, setScheme] = useState(
    () => window.adminRedesignColorScheme ?? {},
  );

  useEffect(() => {
    const onChange = (event) => setScheme(event.detail ?? {});

    window.addEventListener(COLOR_SCHEME_EVENT, onChange);
    return () => window.removeEventListener(COLOR_SCHEME_EVENT, onChange);
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  useEffect(() => {
    const check = () =>
      window.requestAnimationFrame(() => {
        const host = hostRef.current;
        if (
          !host ||
          !document.body.classList.contains("admin-redesign-scheme-dark")
        ) {
          setIsLight(false);
          return;
        }
        // Judge the widget as the dark layer draws it, not as the light surface does.
        host.classList.remove("is-light");
        setIsLight(hasUnreadableText(host));
      });

    window.addEventListener(COLOR_SCHEME_EVENT, check);
    return () => window.removeEventListener(COLOR_SCHEME_EVENT, check);
  }, []);

  useEffect(() => {
    hostRef.current?.classList.toggle("is-light", isLight);
    hostRef.current
      ?.closest(".admin-redesign-dashboard-card")
      ?.classList.toggle("has-light-body", isLight);
  }, [isLight]);

  // A light body takes light tokens too: widgets built on them (Jetpack Stats) would otherwise
  // draw dark panels on it. Otherwise the provider repeats the page's own seeds.
  const color = {
    primary: scheme.primary ?? "#3858e9",
    background: isLight ? "#ffffff" : (scheme.background ?? "#f8f8f8"),
  };

  return (
    <ThemeProvider color={color}>
      <AdoptedMarkup
        selector={`#${CSS.escape(id)}`}
        className="admin-redesign-dashboard-legacy"
        onAdopt={(host) => {
          hostRef.current = host;
          if (document.body.classList.contains("admin-redesign-scheme-dark")) {
            window.requestAnimationFrame(() =>
              setIsLight(hasUnreadableText(host)),
            );
          }

          // A widget that fills itself in later (WooCommerce Status fetches its figures) is
          // judged again as its content changes. Once light it stays light until the scheme
          // changes, so the light surface never flickers.
          let timer;
          observerRef.current = new window.MutationObserver(() => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
              if (
                document.body.classList.contains(
                  "admin-redesign-scheme-dark",
                ) &&
                !host.classList.contains("is-light") &&
                hasUnreadableText(host)
              ) {
                setIsLight(true);
              }
            }, 150);
          });
          observerRef.current.observe(host, {
            childList: true,
            subtree: true,
            characterData: true,
          });
        }}
      />
    </ThemeProvider>
  );
};

export default LegacyWidget;
