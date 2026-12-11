/**
 * A fully dark admin colour scheme (Night, Slate) for a boot screen's stage.
 *
 * `ColorSchemes` prints the scheme's seeds as `window.adminRedesignColorScheme` only when the
 * person's scheme is fully dark. The stage is then wrapped in a `ThemeProvider` seeded with the
 * scheme's dark surface, and the design system generates the rest: every `--wpds-*` token, and
 * the `--wp-components-*` variables `@wordpress/components` reads, follow it.
 *
 * Modals, popovers and drawers portal out of the stage into slots under `body`, so the
 * provider's tokens are also copied onto `body`. Not `<html>` through `isRoot`: core's boot
 * layout already has a root provider, an ancestor of this one, and React runs its layout effect
 * after ours, so it would write the light tokens back over the dark ones. Nothing of core's
 * writes to `body`, and every portal lives inside it.
 */

import { useEffect, useRef } from '@wordpress/element';
import { ThemeProvider } from '@wordpress/theme';

const SCHEME = window.adminRedesignColorScheme;

/**
 * Copies the custom properties of the provider it sits in onto `body`, and takes them back
 * off on unmount.
 *
 * @returns {object} An empty marker element.
 */
const BodyTokens = () => {
	const ref = useRef(null);

	useEffect(() => {
		const provider = ref.current?.parentElement;
		const body = ref.current?.ownerDocument.body;

		if (!provider || !body) {
			return undefined;
		}

		const names = Array.from(provider.style).filter((name) => name.startsWith('--'));

		names.forEach((name) => body.style.setProperty(name, provider.style.getPropertyValue(name)));

		return () => names.forEach((name) => body.style.removeProperty(name));
	}, []);

	return <span ref={ref} hidden />;
};

/**
 * Wrap a stage component in the dark scheme's theme, when the person uses one.
 *
 * @param {Function} Stage The page's stage component.
 * @returns {Function} The stage to export.
 */
export const withColorScheme = (Stage) => {
	if (!SCHEME?.background) {
		return Stage;
	}

	const color = { primary: SCHEME.primary, background: SCHEME.background };

	const SchemedStage = (props) => (
		<ThemeProvider color={color}>
			<BodyTokens />
			<Stage {...props} />
		</ThemeProvider>
	);

	return SchemedStage;
};
