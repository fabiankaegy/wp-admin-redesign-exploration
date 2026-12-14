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
 * Other `@wordpress/boot` pages, core's (the Fonts screen, Settings → Connectors) and other
 * plugins' (Jetpack, the AI plugin), render their own boot frame and are left alone. Every one of
 * them is a generated `page-wp-admin.php` that enqueues a `{page}-wp-admin-prerequisites` script on
 * `admin_enqueue_scripts` at the default priority, so this module enqueues at priority 20 and looks
 * for that handle in the queue: see `is_boot_screen()`. `classic-chrome.css` also carries its own
 * `:has(.boot-layout-container)` guard as a safety net.
 *
 * Screens a plugin draws itself are left alone too, unless a site opts them in: see
 * `is_plugin_screen()`. Plugins build those for core's plain, unpadded content area, with headers
 * above `#wpbody-content`, sticky bars and full-height app layouts, and the frame broke most of the
 * ones an audit of twenty popular plugins looked at.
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
	 * Body class on a plugin screen the frame stands down on.
	 *
	 * `chrome-skin-menu.css` keys on it to keep such a screen light in a dark scheme.
	 *
	 * @var string
	 */
	public const PLUGIN_SCREEN_CLASS = 'admin-redesign-plugin-screen';

	/**
	 * Whether the current screen is a plugin screen the frame stood down on.
	 *
	 * Set on `admin_enqueue_scripts`, read on `admin_body_class`, which core fires later.
	 *
	 * @var bool
	 */
	private bool $unframed_plugin_screen = false;

	/**
	 * Whether the frame was enqueued on the current screen.
	 *
	 * Set on `admin_enqueue_scripts`, read on `in_admin_header`, which core fires later.
	 *
	 * @var bool
	 */
	private bool $framed = false;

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

		// After the generated boot pages enqueue their prerequisites, at the default 10.
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ], 20 );
		add_filter( 'admin_body_class', [ $this, 'add_body_class' ] );
		add_action( 'in_admin_header', [ $this, 'remove_help_tabs' ] );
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

		if ( self::is_plugin_screen() && ! self::frames_plugin_screen() ) {
			$this->unframed_plugin_screen = true;
			return;
		}

		$this->framed = true;

		wp_enqueue_style(
			self::STYLE_HANDLE,
			ADMIN_REDESIGN_DIST_URL . 'css/' . self::ASSET_SLUG . '.css',
			[],
			$this->get_asset_info( self::ASSET_SLUG, 'version' )
		);
	}

	/**
	 * Mark a plugin screen the frame stood down on.
	 *
	 * @param string $classes Space-separated body classes.
	 *
	 * @return string
	 */
	public function add_body_class( $classes ): string {
		return $this->unframed_plugin_screen ? $classes . ' ' . self::PLUGIN_SCREEN_CLASS : (string) $classes;
	}

	/**
	 * Drop core's Help tab from a framed screen.
	 *
	 * Boot pages have no Help tab, so a classic screen that kept one put a flap in the
	 * header's corner the boot screen beside it lacks. Core prints the tab in `render_screen_meta()`, right
	 * after `in_admin_header`, so tabs added any time before that are gone too. Screen
	 * Options stays: it is a control, not documentation.
	 *
	 * @return void
	 */
	public function remove_help_tabs(): void {
		$screen = $this->framed ? get_current_screen() : null;

		if ( ! $screen ) {
			return;
		}

		$screen->remove_help_tabs();
		$screen->set_help_sidebar( '' );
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
	 * - Any other boot page, core's or a plugin's — see `self::is_boot_screen()`. Same reason.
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

		if ( self::is_boot_screen() ) {
			return true;
		}

		return self::is_editor_screen();
	}

	/**
	 * Whether the current admin screen is a `@wordpress/boot` page.
	 *
	 * Every generated boot page, core's and any plugin's built with `@wordpress/build` or
	 * `wpAdminPages`, enqueues a `{page}-wp-admin-prerequisites` script on `admin_enqueue_scripts`
	 * at the default priority. Only valid from priority 11 on.
	 *
	 * @return bool
	 */
	public static function is_boot_screen(): bool {
		global $pagenow;

		foreach ( wp_scripts()->queue as $handle ) {
			if ( str_ends_with( (string) $handle, '-wp-admin-prerequisites' ) ) {
				return true;
			}
		}

		/**
		 * Filters the `$pagenow` values of admin screens excluded from classic-chrome because
		 * they render a boot frame of their own.
		 *
		 * Generated boot pages are found on their own; this is for one built some other way.
		 *
		 * @param string[] $excluded_screens `$pagenow` values to exclude. Default empty.
		 */
		$excluded_screens = (array) apply_filters( 'admin_redesign_classic_chrome_excluded_screens', [] );

		return in_array( $pagenow, $excluded_screens, true );
	}

	/**
	 * Whether the current admin screen is one a plugin draws.
	 *
	 * A registered plugin page (`?page=`), or a screen for a post type or taxonomy core does not
	 * ship: the plugin's own list tables, which plugins decorate with headers and banners of their
	 * own. Core's screens, a plugin's column or notice on them included, are not.
	 *
	 * @return bool
	 */
	public static function is_plugin_screen(): bool {
		global $plugin_page;

		if ( ! empty( $plugin_page ) ) {
			return true;
		}

		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;

		if ( null === $screen ) {
			return false;
		}

		$post_type = $screen->post_type ? get_post_type_object( $screen->post_type ) : null;

		if ( null !== $post_type && ! $post_type->_builtin ) {
			return true;
		}

		$taxonomy = $screen->taxonomy ? get_taxonomy( $screen->taxonomy ) : false;

		return false !== $taxonomy && ! $taxonomy->_builtin;
	}

	/**
	 * Whether the current plugin screen gets the frame anyway.
	 *
	 * @return bool
	 */
	private static function frames_plugin_screen(): bool {
		/**
		 * Filters whether a screen a plugin draws gets the classic-chrome frame, and with it the
		 * dark repaint of a dark colour scheme.
		 *
		 * Default false: plugin screens keep core's plain content area. Return true for a screen
		 * built from core's own `.wrap` markup, which the frame and the dark schemes handle well.
		 *
		 * @param bool             $framed Whether the screen is framed. Default false.
		 * @param \WP_Screen|null $screen Current screen.
		 */
		return (bool) apply_filters( 'admin_redesign_classic_chrome_plugin_screen', false, get_current_screen() );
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
