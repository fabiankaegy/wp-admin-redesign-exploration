<?php
/**
 * The toolbar and admin menu in the boot look.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Framework\GetAssetInfo;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * ChromeSkin module.
 *
 * `ClassicChrome` frames every classic screen like a `@wordpress/boot` page; the two
 * pieces of chrome around every screen, the toolbar and the admin menu, still wore
 * core's older look. This module restyles both in the WordPress design system's
 * (`--wpds-*`) vocabulary: rounded item surfaces lit on hover, one 24px icon box,
 * popover menus, an accent pill for the current menu item, and one style of count.
 *
 * - `chrome-skin-toolbar.css`, wherever the toolbar shows: wp-admin and the frontend.
 * - `chrome-skin-menu.css`, in wp-admin, after the toolbar skin, whose custom
 *   properties it reads.
 *
 * Neither changes a size: the toolbar stays 32px (46px on mobile), so the
 * `--wp-admin--admin-bar--height` and `html` margin core sets for themes stay right,
 * and the menu stays 160px (36px folded). Both apply from 783px up; core's mobile
 * toolbar and menu keep their own layout.
 *
 * Both depend on core's `wp-theme` style, which carries the `--wpds-*` tokens and is not
 * otherwise loaded on the frontend.
 *
 * Gated on boot support, like `ClassicChrome`: the skin exists to match the boot look,
 * so on a build without boot pages there is nothing to match.
 *
 * @package AdminRedesign\Admin
 */
class ChromeSkin implements ModuleInterface {

	use Module;
	use GetAssetInfo;

	/**
	 * Style handle of the toolbar skin.
	 *
	 * @var string
	 */
	public const TOOLBAR_HANDLE = 'admin-redesign-chrome-skin-toolbar';

	/**
	 * Style handle of the admin menu skin.
	 *
	 * @var string
	 */
	public const MENU_HANDLE = 'admin-redesign-chrome-skin-menu';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ListScreen::is_boot_supported() && self::is_enabled();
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

		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_admin' ] );
		add_action( 'wp_enqueue_scripts', [ $this, 'enqueue_toolbar' ] );
	}

	/**
	 * Whether the toolbar and admin menu are restyled.
	 *
	 * @return bool
	 */
	public static function is_enabled(): bool {
		/**
		 * Filters whether the toolbar and the admin menu get the WordPress design
		 * system's look, to match the boot frame.
		 *
		 * Default true. Return false to keep core's toolbar and menu, for a site that
		 * styles its own or relies on an admin colour scheme's colours.
		 *
		 * @param bool $enabled Whether the toolbar and menu skins are enqueued.
		 */
		return (bool) apply_filters( 'admin_redesign_chrome_skin', true );
	}

	/**
	 * Enqueue both skins in wp-admin.
	 *
	 * @return void
	 */
	public function enqueue_admin(): void {
		// The menu skin reads the toolbar skin's custom properties, toolbar or not.
		$this->register_toolbar();
		$this->enqueue_toolbar();

		wp_enqueue_style(
			self::MENU_HANDLE,
			ADMIN_REDESIGN_DIST_URL . 'css/chrome-skin-menu.css',
			[ self::TOOLBAR_HANDLE ],
			$this->get_asset_info( 'chrome-skin-menu', 'version' )
		);
	}

	/**
	 * Enqueue the toolbar skin, wherever the toolbar shows.
	 *
	 * @return void
	 */
	public function enqueue_toolbar(): void {
		if ( ! is_admin_bar_showing() ) {
			return;
		}

		$this->register_toolbar();
		wp_enqueue_style( self::TOOLBAR_HANDLE );
	}

	/**
	 * Register the toolbar skin. It also carries the `--admin-redesign-skin-*` custom
	 * properties the menu skin reads.
	 *
	 * @return void
	 */
	private function register_toolbar(): void {
		if ( wp_style_is( self::TOOLBAR_HANDLE, 'registered' ) ) {
			return;
		}

		wp_register_style(
			self::TOOLBAR_HANDLE,
			ADMIN_REDESIGN_DIST_URL . 'css/chrome-skin-toolbar.css',
			[ 'wp-theme' ],
			$this->get_asset_info( 'chrome-skin-toolbar', 'version' )
		);
	}
}
