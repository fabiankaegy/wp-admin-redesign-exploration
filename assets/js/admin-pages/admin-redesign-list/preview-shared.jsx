/**
 * Pieces shared by every place that mounts an `EditorProvider` purely to draw a `BlockPreview`,
 * never to edit anything: the split view's canvas (`preview-pane.jsx`) and the grid layout's
 * per-card preview (`card-preview.jsx`).
 */

/**
 * Editor settings for a preview-only render.
 *
 * `styles` and `__unstableResolvedAssets` are what `BlockPreview` injects into its iframe,
 * `__experimentalFeatures` is the theme.json feature set block supports read, and
 * `__experimentalBlockBindingsSupportedAttributes` lets bound attributes (Post Date's date) take
 * their values — the four keys `ListScreen::get_preview_settings()` trims the payload down to. They arrive with the editor
 * stack (`window.adminRedesignListPreviewSettings`), not in the config, so a list that never
 * previews never computes them; read on first use, after the stack is here. `isPreviewMode` is
 * core's own flag for "this editor is not for editing", which is what makes the render skip
 * editor chrome.
 *
 * @returns {object} Settings.
 */
let previewSettings = null;

export function getPreviewSettings() {
	if (!previewSettings) {
		const server = window.adminRedesignListPreviewSettings ?? {};

		previewSettings = {
			...server,
			isPreviewMode: true,
			styles: [
				...(server.styles ?? []),
				// An empty Page List says so in the editor ("Cannot retrieve Pages."); on the site
				// it renders nothing, and a preview should look like the site.
				{ css: '.wp-block-page-list > .components-notice { display: none; }' },
			],
		};
	}

	return previewSettings;
}

/**
 * A centered placeholder, for every "there is nothing to draw" case.
 *
 * @param {object} props             Component props.
 * @param {string} props.children    Message.
 * @param {string} [props.className] Extra class name, e.g. sizing it for a card instead of a
 * full canvas.
 * @returns {object} The placeholder.
 */
export const Placeholder = ({ children, className = '' }) => (
	<div className={`admin-redesign__preview-placeholder ${className}`.trim()}>
		<p>{children}</p>
	</div>
);
