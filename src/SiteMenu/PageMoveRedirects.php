<?php
/**
 * Redirects from a page's old URL after the site menu moved it.
 *
 * Nesting a page in the site menu changes its URL (`/contact/` becomes `/about/contact/`). The
 * old path is kept on the page, and a request for it that would otherwise be a 404 is sent to
 * the page's current URL, so existing links keep working.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * PageMoveRedirects.
 *
 * @package AdminRedesign\SiteMenu
 */
class PageMoveRedirects implements ModuleInterface {

	use Module;

	/**
	 * Meta key holding a page's old paths, one row each.
	 *
	 * @var string
	 */
	public const META_KEY = '_admin_redesign_old_path';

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
		add_action( 'template_redirect', [ $this, 'maybe_redirect' ], 5 );
	}

	/**
	 * Keep a page's old path.
	 *
	 * @param int    $page_id  Page.
	 * @param string $old_path Path without slashes around it, as `get_page_uri()` gives it.
	 *
	 * @return void
	 */
	public static function remember( int $page_id, string $old_path ): void {
		$old_path = trim( $old_path, '/' );

		if ( '' === $old_path || in_array( $old_path, get_post_meta( $page_id, self::META_KEY ), true ) ) {
			return;
		}

		add_post_meta( $page_id, self::META_KEY, $old_path );
	}

	/**
	 * Send a 404 for a page's old path to the page.
	 *
	 * @return void
	 */
	public function maybe_redirect(): void {
		if ( ! is_404() || empty( $_SERVER['REQUEST_URI'] ) ) {
			return;
		}

		$path = (string) wp_parse_url( esc_url_raw( wp_unslash( $_SERVER['REQUEST_URI'] ) ), PHP_URL_PATH );
		$home = (string) wp_parse_url( home_url( '/' ), PHP_URL_PATH );
		$path = trim( substr( $path, strlen( rtrim( $home, '/' ) ) ), '/' );

		if ( '' === $path ) {
			return;
		}

		$pages = get_posts(
			[
				'post_type'      => 'page',
				'post_status'    => 'publish',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'no_found_rows'  => true,
				'meta_key'       => self::META_KEY, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- only on 404s.
				'meta_value'     => $path, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- only on 404s.
			]
		);

		if ( empty( $pages ) ) {
			return;
		}

		wp_safe_redirect( get_permalink( (int) $pages[0] ), 301 );
		exit;
	}
}
