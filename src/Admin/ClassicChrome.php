<?php
/**
 * The classic side of the boot look.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Constants;
use AdminRedesign\Framework\GetAssetInfo;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * ClassicChrome module.
 *
 * A site running this plugin ends up with two kinds of admin screen side by side: this
 * plugin's own `@wordpress/boot` pages, which core's `@wordpress/boot` script module frames
 * in a dark `#1e1e1e` backdrop (`#wpwrap`) behind a white, 12px-radius stage flush under the
 * admin bar and against the admin menu — and every other screen (Dashboard, Settings, Tools,
 * the classic list tables) still rendered the traditional way, flat against `#wpcontent`'s
 * plain white background. Left alone, that reads as two different products glued together.
 * This module enqueues `classic-chrome.css`, which gives the classic screens the SAME frame,
 * in plain CSS, so wp-admin feels like one surface regardless of which screens happen to be
 * boot-powered.
 *
 * Core itself ships a handful of `@wordpress/boot` pages as of WP 7.0 — the Fonts screen
 * (`font-library.php`) and Settings → Connectors (`options-connectors.php`) — which render
 * core's OWN boot frame (`.boot-layout-container` / `.boot-layout`) exactly like this plugin's
 * boot pages do. Core has no runtime signal for this that survives to `admin_enqueue_scripts`:
 * each page's generated `page-wp-admin.php` (`wp-includes/build/pages/{slug}/page-wp-admin.php`)
 * registers its OWN `admin_enqueue_scripts` callback that enqueues `@wordpress/boot` only as a
 * script-module DEPENDENCY of a page-specific module, at the same priority as this module's own
 * callback — so there is no dependable "is boot enqueued yet" check to hook into, only a fixed
 * `$pagenow` per page. `is_excluded_screen()` matches those `$pagenow` values, extendable via the
 * `admin_redesign_classic_chrome_excluded_screens` filter for sites (or future core
 * versions) that add more. `classic-chrome.css` also carries its own `:has(.boot-layout-container)` guard
 * as a safety net for any boot screen this PHP list misses.
 *
 * Gated on boot support: without the core `@wordpress/boot` script module none of this
 * plugin's own screens render as boot pages at all (`SettingsScreen`, `ListScreen`, etc.
 * never even register their menu pages — see their `register()` methods), so there is no
 * boot look anywhere in the install for the classic screens to match. Reframing the whole
 * of wp-admin for a look that does not exist would be a purely cosmetic change with no
 * payoff, so this module stands down with everything else that depends on boot.
 *
 * @package AdminRedesign\Admin
 */
class ClassicChrome implements ModuleInterface {

	use Module;
	use GetAssetInfo;

	/**
	 * Build entry name (`dist/css/classic-chrome.css`).
	 *
	 * @var string
	 */
	public const ASSET_SLUG = 'classic-chrome';

	/**
	 * Style handle.
	 *
	 * @var string
	 */
	public const STYLE_HANDLE = 'admin-redesign-classic-chrome';

	/**
	 * `$pagenow` values for core's own `@wordpress/boot` admin pages.
	 *
	 * There is no runtime flag core sets for these — see the class docblock — so this is a
	 * plain list of the direct-access PHP files core's generated boot pages ship as of WP 7.0.
	 * Extend it via `admin_redesign_classic_chrome_excluded_screens` rather than
	 * editing this constant directly.
	 *
	 * @var string[]
	 */
	private const CORE_BOOT_PAGES = [ 'font-library.php', 'options-connectors.php' ];

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && ListScreen::is_boot_supported() && self::is_enabled();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		$this->setup_asset_vars(
			dist_path: ADMIN_REDESIGN_DIST_PATH,
			fallback_version: ADMIN_REDESIGN_VERSION
		);

		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ] );
	}

	/**
	 * Whether the classic-chrome frame is switched on.
	 *
	 * @return bool
	 */
	public static function is_enabled(): bool {
		/**
		 * Filters whether classic wp-admin screens get the same neutral-backdrop,
		 * white-rounded-panel frame as this plugin's `@wordpress/boot` screens.
		 *
		 * Default true. Return false to leave every classic screen exactly as core styles
		 * it — for a site that wants the boot screens to visually stand apart, or that
		 * already carries its own admin theme and would rather not have this plugin's
		 * frame compete with it.
		 *
		 * @param bool $enabled Whether the classic-chrome frame is enqueued.
		 */
		return (bool) apply_filters( 'admin_redesign_classic_chrome', true );
	}

	/**
	 * Enqueue the classic-chrome stylesheet, everywhere except a screen that either already
	 * has its own boot frame or has no classic `.wrap` chrome to frame in the first place.
	 *
	 * @param string $hook_suffix Current admin page hook suffix.
	 *
	 * @return void
	 */
	public function enqueue_styles( string $hook_suffix ): void {
		if ( $this->is_excluded_screen( $hook_suffix ) ) {
			return;
		}

		wp_enqueue_style(
			self::STYLE_HANDLE,
			ADMIN_REDESIGN_DIST_URL . 'css/' . self::ASSET_SLUG . '.css',
			[],
			$this->get_asset_info( self::ASSET_SLUG, 'version' )
		);
	}

	/**
	 * Whether the current admin screen should be left alone.
	 *
	 * Three kinds of screen opt out:
	 *
	 * - This plugin's OWN boot pages: every page slug this plugin registers is prefixed
	 *   with `Constants::PAGE_SLUG_PREFIX`, and a submenu's hook suffix always contains its
	 *   own page slug (core's `get_plugin_page_hookname()` builds it from exactly that), so
	 *   the prefix shows up in the hook suffix regardless of which parent menu the page
	 *   hangs off. Those screens already have core's own boot frame; layering ours on top
	 *   would double it.
	 * - Core's own boot pages — see `self::is_core_boot_screen()`. Same reason: they already
	 *   carry core's boot frame.
	 * - The editor screens — see `self::is_editor_screen()`.
	 *
	 * @param string $hook_suffix Current admin page hook suffix.
	 *
	 * @return bool
	 */
	private function is_excluded_screen( string $hook_suffix ): bool {
		if ( str_contains( $hook_suffix, Constants::PAGE_SLUG_PREFIX ) ) {
			return true;
		}

		if ( self::is_core_boot_screen() ) {
			return true;
		}

		return self::is_editor_screen();
	}

	/**
	 * Whether the current admin screen is one of core's own `@wordpress/boot` pages.
	 *
	 * Core gives no runtime flag for this that survives to `admin_enqueue_scripts` (see the
	 * class docblock), so this matches on `$pagenow` against a short list of core's known boot
	 * pages, filterable so a site — or a future core version that ships more of these — can
	 * extend it without a plugin update.
	 *
	 * @return bool
	 */
	public static function is_core_boot_screen(): bool {
		global $pagenow;

		/**
		 * Filters the `$pagenow` values of core admin screens excluded from classic-chrome
		 * because they already render core's own `@wordpress/boot` frame.
		 *
		 * Default: `font-library.php`, `options-connectors.php`.
		 *
		 * @param string[] $excluded_screens `$pagenow` values to exclude.
		 */
		$excluded_screens = (array) apply_filters(
			'admin_redesign_classic_chrome_excluded_screens',
			self::CORE_BOOT_PAGES
		);

		return in_array( $pagenow, $excluded_screens, true );
	}

	/**
	 * Whether the current admin screen is the block editor or the Site Editor.
	 *
	 * Shared with `VersionBadge`, which excludes the same screens for the same reason: both
	 * render their own full-bleed canvas with no classic `.wrap` chrome, so a frame or a
	 * fixed-position overlay built for the rest of wp-admin would either miss entirely or
	 * cover the wrong thing.
	 *
	 * `site-editor.php` is checked explicitly, in case a future core version narrows what
	 * `is_block_editor()` reports — belt and suspenders for the one screen that is
	 * guaranteed to have no classic chrome at all.
	 *
	 * @return bool
	 */
	public static function is_editor_screen(): bool {
		global $pagenow;

		if ( 'site-editor.php' === $pagenow ) {
			return true;
		}

		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;

		return null !== $screen && $screen->is_block_editor();
	}
}
