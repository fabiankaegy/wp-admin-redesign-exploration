<?php
/**
 * REST routes for the site structure: read it, and save the site menu.
 *
 * Saving the menu also makes the page hierarchy match it. A page nested under another page in
 * the menu becomes that page's child, and a page anywhere else in the menu becomes a top-level
 * page, so the menu and the URLs say the same thing. Each page's old path is kept, and
 * `PageMoveRedirects` sends visitors from it to the new one.
 *
 * Everything else the screen does to a page (rename, duplicate, trash, set as homepage) goes
 * through core's own `/wp/v2/pages` and `/wp/v2/settings` routes.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

use AdminRedesign\Constants;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Post;
use WP_REST_Request;
use WP_REST_Response;

/**
 * SiteMenuController.
 *
 * @package AdminRedesign\SiteMenu
 */
class SiteMenuController implements ModuleInterface {

	use Module;

	/**
	 * Route, relative to the namespace.
	 *
	 * @var string
	 */
	public const ROUTE = 'site-structure';

	/**
	 * Who may change the site menu: the same people who may change classic menus.
	 *
	 * @var string
	 */
	public const CAPABILITY = 'edit_theme_options';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return true;
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'rest_api_init', [ $this, 'register_routes' ] );
	}

	/**
	 * Register the route.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			Constants::REST_NAMESPACE,
			self::ROUTE,
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_item' ],
					'permission_callback' => [ $this, 'check_permission' ],
				],
				[
					'methods'             => 'PUT',
					'callback'            => [ $this, 'update_item' ],
					'permission_callback' => [ $this, 'check_permission' ],
					'args'                => [
						'menu' => [
							'type'     => 'array',
							'required' => true,
						],
					],
				],
			]
		);
	}

	/**
	 * Permission check.
	 *
	 * @return bool
	 */
	public function check_permission(): bool {
		return current_user_can( self::CAPABILITY );
	}

	/**
	 * The structure.
	 *
	 * @return WP_REST_Response
	 */
	public function get_item(): WP_REST_Response {
		return rest_ensure_response( SiteStructure::get() );
	}

	/**
	 * Save the menu, then move pages to match it.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response
	 */
	public function update_item( WP_REST_Request $request ): WP_REST_Response {
		$tree  = SiteMenu::save( (array) $request->get_param( 'menu' ) );
		$moved = [];

		$this->apply_hierarchy( $tree, 0, $moved );

		$response          = SiteStructure::get();
		$response['moved'] = $moved;

		return rest_ensure_response( $response );
	}

	/**
	 * Give every page in the menu the parent and order the menu gives it.
	 *
	 * The homepage is never a parent: its URL is the site's root, so a page under it in the menu
	 * stays a top-level page. It is not moved either.
	 *
	 * @param array<int, array<string, mixed>>          $items  One level of the tree.
	 * @param int                                       $parent Page the level is under, or 0.
	 * @param array<int, array<string, string|int>>     $moved  Pages whose URL changed.
	 *
	 * @return void
	 */
	private function apply_hierarchy( array $items, int $parent, array &$moved ): void {
		$front = 'page' === get_option( 'show_on_front' ) ? (int) get_option( 'page_on_front' ) : 0;
		$order = 0;

		foreach ( $items as $item ) {
			$page_id  = 'page' === $item['type'] ? (int) $item['id'] : 0;
			$is_front = $page_id && $page_id === $front || ( 'dynamic' === $item['type'] && 'front' === $item['key'] );

			if ( $page_id && ! $is_front ) {
				$this->move_page( $page_id, $parent, $order, $moved );
			}

			++$order;
			$this->apply_hierarchy( (array) $item['children'], $page_id && ! $is_front ? $page_id : 0, $moved );
		}
	}

	/**
	 * Move one page, keeping its old path when its URL changes.
	 *
	 * @param int                                   $page_id Page.
	 * @param int                                   $parent  New parent.
	 * @param int                                   $order   New menu order.
	 * @param array<int, array<string, string|int>> $moved   Pages whose URL changed.
	 *
	 * @return void
	 */
	private function move_page( int $page_id, int $parent, int $order, array &$moved ): void {
		$page = get_post( $page_id );

		if ( ! $page instanceof WP_Post || ! current_user_can( 'edit_post', $page_id ) ) {
			return;
		}

		if ( (int) $page->post_parent === $parent && (int) $page->menu_order === $order ) {
			return;
		}

		$old_path = get_page_uri( $page );

		wp_update_post(
			[
				'ID'          => $page_id,
				'post_parent' => $parent,
				'menu_order'  => $order,
			]
		);

		clean_post_cache( $page_id );
		$new_path = get_page_uri( $page_id );

		if ( 'publish' === $page->post_status && $old_path && $old_path !== $new_path ) {
			PageMoveRedirects::remember( $page_id, (string) $old_path );
			$moved[] = [
				'id'    => $page_id,
				'title' => $page->post_title,
				'from'  => '/' . $old_path . '/',
				'to'    => '/' . $new_path . '/',
			];
		}
	}
}
