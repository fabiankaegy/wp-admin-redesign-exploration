/**
 * Vite config for admin-redesign.
 *
 * The plugin ships no blocks and one editor entry, `js/editor-media-upload` (a classic script that
 * swaps the editor's media modal for the boot Media Library). Almost every asset it owns
 * belongs to a `@wordpress/boot` admin screen and is emitted as Script Modules;
 * `input` is the stylesheets that load outside a boot bundle: one
 * for the classic `edit.php` table, one for the classic-chrome frame that
 * `ClassicChrome` enqueues on ordinary wp-admin screens, one that
 * `FileEditorSkin` lays the Theme and Plugin File Editors out with, one for the
 * floating version badge `VersionBadge` enqueues on every admin screen, and
 * the two `ChromeSkin` enqueues for the toolbar (wp-admin and the frontend)
 * and the admin menu.
 *
 * The boot screens are handled by `wpAdminPages` (via `wp()`'s
 * `adminPagesDir`): it discovers every `assets/js/admin-pages/<page>/content.*`
 * (+ sibling `route.*`) as a module entry emitted to `dist/modules/<page>/`,
 * folds each page's imported CSS into `dist/modules/<page>/content.css`, and
 * emits the empty `dist/modules/<page>/loader.js` anchor module the boot
 * dependency graph hangs off, and writes `dist/build.php`, which registers each
 * page from its `page.json`. `loader.js` is generated, never authored — see
 * assets/js/README.md.
 *
 * It also opts these entries into the `@wordpress/build` `.asset.php` shape
 * (classic script handles in `dependencies`, module specifiers in
 * `module_dependencies`), which is what the generated page reads to build the
 * synthetic `-prerequisites` carrier script's dependency list.
 *
 * Externals need no configuration here: in the Script Modules `@wordpress/route`
 * is the only import that is Script-Module-eligible, so it stays a bare ESM
 * import for WP's runtime import map; `@wordpress/dataviews` and
 * `@wordpress/icons` carry no WP script metadata and are bundled from
 * node_modules; every other `@wordpress/*` and React import is rewritten to its
 * `window.*` global with the classic handle recorded in the sidecar.
 */
import type { ViteUserConfig } from 'vite-plus';
import { wp } from '@10up/wp-vite-plugins';

// Annotated as `ViteUserConfig` instead of wrapped in `defineConfig()` —
// see the `defineConfig()` note in the repo-root `vite.config.mts`.
const config: ViteUserConfig = {
	plugins: [
		wp({
			// Every Script Module comes from here; `input` is the stylesheets.
			adminPagesDir: './assets/js/admin-pages',
			adminPages: { php: { textdomain: 'admin-redesign-exploration' } },
		}),
	],
	build: {
		outDir: 'dist',
		// `dist/.vite/manifest.json`: each page's static chunk graph, which `BootPreload` modulepreloads.
		manifest: true,
		rollupOptions: {
			input: {
				'css/admin-styles': './assets/css/admin.css',
				'css/classic-chrome': './assets/css/classic-chrome.css',
				'css/file-editor': './assets/css/file-editor.css',
				'css/version-badge': './assets/css/version-badge.css',
				'css/chrome-skin-toolbar': './assets/css/chrome-skin-toolbar.css',
				'css/chrome-skin-menu': './assets/css/chrome-skin-menu.css',
				'js/editor-media-upload': './assets/js/editor/media-upload.jsx',
				'js/site-menu-block': './assets/js/blocks/site-menu.jsx',
			},
			output: {
				entryFileNames: '[name].js',
				assetFileNames: '[name][extname]',
			},
		},
	},
};

export default config;
