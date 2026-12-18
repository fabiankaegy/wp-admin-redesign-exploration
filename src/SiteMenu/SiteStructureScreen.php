<?php
/**
 * Pages › Site structure: every page on the site in one tree, and the site menu.
 *
 * The screen the site editor's Pages panel could become (Gutenberg #88791): the site menu, the
 * pages and dynamic pages that are not in it, and the system pages, edited by dragging or from
 * each row's actions. The data comes from `SiteMenuController`.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

use AdminRedesign\Constants;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * SiteStructureScreen.
 *
 * @package AdminRedesign\SiteMenu
 */
class SiteStructureScreen implements ModuleInterface {

	use Module;

	/**
	 * Boot page slug, the name of its directory under `assets/js/admin-pages/`.
	 *
	 * @var string
	 */
	public const PAGE_SLUG = 'admin-redesign-site-structure';

	/**
	 * The generated page's handle.
	 *
	 * @var string
	 */
	private const HANDLE = self::PAGE_SLUG . '-wp-admin';

	/**
	 * Menu the screen sits under.
	 *
	 * @var string
	 */
	public const PARENT_SLUG = 'edit.php?post_type=page';

	/**
	 * The generated render function.
	 *
	 * @var string
	 */
	private const RENDER_FUNCTION = 'admin_redesign_admin_redesign_site_structure_wp_admin_render_page';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && function_exists( self::RENDER_FUNCTION );
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_menu', [ $this, 'add_menu_page' ] );
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ], 10, 2 );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'enqueue_config' ] );
	}

	/**
	 * Add the screen under Pages, right after All Pages.
	 *
	 * @return void
	 */
	public function add_menu_page(): void {
		add_submenu_page(
			self::PARENT_SLUG,
			__( 'Site structure', 'admin-redesign-exploration' ),
			__( 'Site structure', 'admin-redesign-exploration' ),
			SiteMenuController::CAPABILITY,
			self::PAGE_SLUG,
			[ $this, 'render_page' ],
			1
		);
	}

	/**
	 * Admin URL of the screen.
	 *
	 * @return string
	 */
	public static function get_page_url(): string {
		return add_query_arg( 'page', self::PAGE_SLUG, admin_url( self::PARENT_SLUG ) );
	}

	/**
	 * Render the mount point.
	 *
	 * @return void
	 */
	public function render_page(): void {
		call_user_func( self::RENDER_FUNCTION );
	}

	/**
	 * Claim the request for this page.
	 *
	 * @param bool   $is_ours   Whether another filter claimed it.
	 * @param string $requested Requested page slug.
	 *
	 * @return bool
	 */
	public function is_current_page( bool $is_ours, string $requested ): bool {
		return $is_ours || self::PAGE_SLUG === $requested;
	}

	/**
	 * Drop core stylesheets that would restyle the components the screen uses.
	 *
	 * @param string[] $handles Style handles.
	 *
	 * @return string[]
	 */
	public function filter_style_dependencies( array $handles ): array {
		return array_values( array_diff( $handles, [ 'wp-editor', 'wp-edit-post', 'wp-edit-site', 'wp-block-editor' ] ) );
	}

	/**
	 * Hand the app its configuration as `window.adminRedesignSiteStructure`.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		$config = [
			'title'       => __( 'Site structure', 'admin-redesign-exploration' ),
			'path'        => '/' . Constants::REST_NAMESPACE . '/' . SiteMenuController::ROUTE,
			'structure'   => SiteStructure::get(),
			'pagesUrl'    => admin_url( 'edit.php?post_type=page' ),
			'canPublish'  => current_user_can( 'publish_pages' ),
			'canSettings' => current_user_can( 'manage_options' ),
			'isBlockTheme' => wp_is_block_theme(),
		];

		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- inline only.
		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.adminRedesignSiteStructure = ' . wp_json_encode( $config, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-config' );
	}
}
