<?php
/**
 * The boot Media Library as the block editor's media modal.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\MediaScreen;
use AdminRedesign\Framework\GetAssetInfo;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * EditorMediaUpload module.
 *
 * Enqueues `js/editor-media-upload` in every block editor (posts, the Site Editor, widgets): a
 * script that fills `editor.MediaUpload` with the picker the Site Icon uses, after core fills it
 * with wp-admin's Backbone frame. Every block that asks for a file, and the featured image, then
 * opens the boot library. Screens that open the Backbone frame directly (the Customizer, the
 * classic editor) are not affected.
 *
 * @package AdminRedesign\Admin
 */
class EditorMediaUpload implements ModuleInterface {

	use Module;
	use GetAssetInfo;

	/**
	 * Build entry name (`dist/js/editor-media-upload.js`).
	 *
	 * @var string
	 */
	public const ASSET_SLUG = 'editor-media-upload';

	/**
	 * Script and style handle.
	 *
	 * @var string
	 */
	public const HANDLE = 'admin-redesign-editor-media-upload';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin();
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

		add_action( 'enqueue_block_editor_assets', [ $this, 'enqueue' ] );
	}

	/**
	 * Enqueue the script, its styles and the library's config.
	 *
	 * Only for a user who can use the picker: it needs `upload_files`, like core's frame, and reads
	 * the attachment fields from `/wp/v2/entity-fields`, which asks for the attachment type's
	 * `edit_posts`. Anyone else keeps core's frame.
	 *
	 * @return void
	 */
	public function enqueue(): void {
		$attachment = get_post_type_object( 'attachment' );

		if (
			! current_user_can( MediaScreen::CAPABILITY )
			|| null === $attachment
			|| ! current_user_can( $attachment->cap->edit_posts )
			|| ! file_exists( ADMIN_REDESIGN_DIST_PATH . 'js/' . self::ASSET_SLUG . '.js' )
		) {
			return;
		}

		$version = $this->get_asset_info( self::ASSET_SLUG, 'version' );

		wp_enqueue_script(
			self::HANDLE,
			ADMIN_REDESIGN_DIST_URL . 'js/' . self::ASSET_SLUG . '.js',
			$this->get_asset_info( self::ASSET_SLUG, 'dependencies' ),
			$version,
			true
		);
		wp_add_inline_script(
			self::HANDLE,
			'window.' . MediaScreen::CONFIG_VAR . ' = ' . wp_json_encode( MediaScreen::get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';',
			'before'
		);
		wp_set_script_translations( self::HANDLE, 'admin-redesign-exploration' );

		// The bundle's CSS: the library's, DataViews' and the picker's. `wp-theme` carries the
		// `--wpds-*` tokens they are written in.
		wp_enqueue_style(
			self::HANDLE,
			ADMIN_REDESIGN_DIST_URL . self::ASSET_SLUG . '.css',
			[ 'wp-components', 'wp-theme' ],
			$version
		);
	}
}
