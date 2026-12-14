<?php
/**
 * The Theme File Editor and Plugin File Editor, restyled in place.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Constants;
use AdminRedesign\Framework\GetAssetInfo;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * FileEditorSkin module.
 *
 * Not a boot page, on purpose. Everything that makes the editors safe lives in core's markup and
 * the script bound to it: `wp-theme-plugin-editor` finds the form, the textarea, the file tree
 * and the warning dialog by their ids, saves through `admin-ajax.php?action=edit-theme-plugin-file`,
 * and shows the result of core's loopback check (which puts the old file back when an edit
 * would take the site down) in the form's own notices. A boot page would have to redo all of
 * it, for two screens few people open, where a mistake costs the site. So core draws the
 * screens, and `file-editor.css` lays them out as an editor: the theme or plugin picker and the
 * file's name as the page header, the file tree in a column on the left, the code filling the
 * rest, and Update File in a save bar under it, in the design system's colours, dark schemes
 * included.
 *
 * Every hook stays core's: `load-theme-editor.php`, `admin_enqueue_scripts`, the
 * `wp_theme_editor_filetypes` and `editable_extensions` filters, `wp_enqueue_code_editor()`'s
 * settings. `DISALLOW_FILE_EDIT` is core's to enforce, and does: the menu items go and the
 * screens refuse to load. `?classic=1` drops the skin and leaves the classic frame.
 *
 * @package AdminRedesign\Admin
 */
class FileEditorSkin implements ModuleInterface {

	use Module;
	use GetAssetInfo;

	/**
	 * Build entry name (`dist/css/file-editor.css`).
	 *
	 * @var string
	 */
	public const ASSET_SLUG = 'file-editor';

	/**
	 * Body class the stylesheet keys on.
	 *
	 * @var string
	 */
	public const BODY_CLASS = 'admin-redesign-file-editor';

	/**
	 * The screens.
	 *
	 * @var string[]
	 */
	private const FILES = [ 'theme-editor.php', 'plugin-editor.php' ];

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin()
			&& ! is_network_admin()
			&& ListScreen::is_boot_supported()
			&& ClassicChrome::is_enabled()
			&& Settings::is_enabled( Constants::SCREEN_FILE_EDITORS );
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

		// After `ClassicChrome` (20), so the skin can follow the frame's stylesheet.
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ], 21 );
		add_filter( 'admin_body_class', [ $this, 'add_body_class' ] );
	}

	/**
	 * Whether this request is one of the editors, with the skin on.
	 *
	 * @return bool
	 */
	public static function is_skinned(): bool {
		global $pagenow;

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$classic = isset( $_GET['classic'] ) && '1' === sanitize_key( wp_unslash( $_GET['classic'] ) );

		return in_array( $pagenow, self::FILES, true ) && ! $classic;
	}

	/**
	 * The stylesheet.
	 *
	 * @return void
	 */
	public function enqueue_styles(): void {
		if ( ! self::is_skinned() ) {
			return;
		}

		wp_enqueue_style(
			'admin-redesign-file-editor',
			ADMIN_REDESIGN_DIST_URL . 'css/' . self::ASSET_SLUG . '.css',
			wp_style_is( ClassicChrome::STYLE_HANDLE, 'registered' ) ? [ 'code-editor', ClassicChrome::STYLE_HANDLE ] : [ 'code-editor' ],
			$this->get_asset_info( self::ASSET_SLUG, 'version' )
		);
	}

	/**
	 * Mark the screen.
	 *
	 * @param string $classes Space-separated body classes.
	 *
	 * @return string
	 */
	public function add_body_class( $classes ): string {
		return self::is_skinned() ? $classes . ' ' . self::BODY_CLASS : (string) $classes;
	}
}
