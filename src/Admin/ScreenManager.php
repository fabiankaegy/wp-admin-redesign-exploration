<?php
/**
 * Installs the DataViews list screens into wp-admin.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Lists;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * ScreenManager module.
 *
 * Owns everything about where the DataViews lists live in wp-admin: the submenu pages, the
 * repointing of the native "All X" items, the redirect that takes classic list traffic to
 * the new screen, and the menu highlighting that keeps the right item open.
 *
 * The whole module gates on boot support. Without the core `@wordpress/boot` script module
 * there is no screen to send anyone to, so nothing is registered, nothing is rewritten, and
 * nothing is redirected — wp-admin behaves exactly as it does without this plugin
 * installed. That is the difference between "degraded" and "broken".
 *
 * @package AdminRedesign\Admin
 */
class ScreenManager implements ModuleInterface {

	use Module;


	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && ListScreen::is_boot_supported();
	}

	/**
	 * Register hooks.
	 *
	 * `admin_menu` runs before `admin_enqueue_scripts`, so building the screens there is
	 * early enough for each to claim its slug before the generated page decides whether to boot.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_menu', [ $this, 'register_admin_pages' ] );
		add_action( 'admin_menu', [ $this, 'rewrite_menu_destinations' ], 1000 );
		add_action( 'load-edit.php', [ $this, 'redirect_classic_list' ] );
		add_filter( 'parent_file', [ $this, 'filter_parent_file' ] );
		add_filter( 'submenu_file', [ $this, 'filter_submenu_file' ], 10, 2 );
	}

	/**
	 * Build a ListScreen per enabled list and register its submenu page.
	 *
	 * @return void
	 */
	public function register_admin_pages(): void {
		foreach ( Lists::registry()->enabled() as $post_type => $config ) {
			$screen = new ListScreen( $config );

			$screen->add_menu_page();
			$screen->hook_into_page();

		}
	}

	/**
	 * Point the native "All X" submenu item at the DataViews page, and dedupe.
	 *
	 * Runs late so every other plugin's menu changes are already in `$submenu`. Rewriting
	 * the existing item rather than adding a second one is the whole trick: an editor who
	 * clicks "All Posts" out of habit lands on the new screen, and the menu does not grow a
	 * near-duplicate entry pointing at the list they were trying to leave.
	 *
	 * @return void
	 */
	public function rewrite_menu_destinations(): void {
		foreach ( Lists::registry()->enabled() as $config ) {
			$post_type = (string) $config['postType'];

			SubmenuRewriter::rewrite(
				ListScreen::get_parent_slug( $post_type, $config ),
				// The item to repoint is the one whose destination is the post type's OWN
				// classic list, which is the default parent slug — not the parent above, which
				// a config may have moved somewhere else entirely.
				ListScreen::get_parent_slug( $post_type ),
				[
					'pageSlug'  => (string) $config['pageSlug'],
					'menuTitle' => (string) $config['menuTitle'],
					'pageTitle' => (string) $config['pageTitle'],
				]
			);
		}
	}


	/**
	 * Send classic list traffic to the DataViews page.
	 *
	 * The guards are the whole feature, in order of how load-bearing they are:
	 *
	 * - A POST is a form submission (bulk actions, the search form's fallback). Redirecting
	 *   it would discard the request body.
	 * - A `page` parameter means this is somebody else's screen borrowing `edit.php`.
	 * - `classic=1` is the documented escape hatch. It has to work even for a post type
	 *   whose DataViews screen is fine, or there is no way back.
	 * - An unregistered or switched-off post type has no destination to go to.
	 *
	 * `post_status`, `author` and `m` ride along, so a bookmark of the classic list's "Drafts"
	 * link, its "Mine" link or its month dropdown lands on the same subset here. `m` needs no
	 * translating: the DataViews screen's own month filter uses the same `YYYYMM` values.
	 *
	 * @return void
	 */
	public function redirect_classic_list(): void {
		// WP-CLI can load the admin side (`context: admin`), which fires this hook. A redirect
		// there ends the command without a word.
		if ( defined( 'WP_CLI' ) && WP_CLI ) {
			return;
		}

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing; a redirect off a GET needs no nonce.
		if ( isset( $_SERVER['REQUEST_METHOD'] ) && 'POST' === strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) ) {
			return;
		}

		if ( ! empty( $_GET['page'] ) ) {
			return;
		}

		if ( isset( $_GET['classic'] ) && '1' === sanitize_key( wp_unslash( $_GET['classic'] ) ) ) {
			return;
		}

		$post_type = isset( $_GET['post_type'] )
			? sanitize_key( wp_unslash( $_GET['post_type'] ) )
			: 'post';

		if ( ! Settings::is_enabled( $post_type ) ) {
			return;
		}

		$config = Lists::registry()->get( $post_type );

		if ( null === $config ) {
			return;
		}

		$redirect_url = ListScreen::get_page_url( $config );

		if ( ! empty( $_GET['post_status'] ) ) {
			$redirect_url = add_query_arg(
				'post_status',
				sanitize_key( wp_unslash( $_GET['post_status'] ) ),
				$redirect_url
			);
		}

		if ( ! empty( $_GET['author'] ) ) {
			$author = absint( wp_unslash( $_GET['author'] ) );

			if ( $author > 0 ) {
				$redirect_url = add_query_arg( 'author', $author, $redirect_url );
			}
		}

		// `YYYYMM`, and nothing else: anything that is not a month is a hand-edited URL, and
		// carrying it across would put a filter chip on screen that matches nothing.
		if ( ! empty( $_GET['m'] ) ) {
			$month = preg_replace( '/[^0-9]/', '', sanitize_text_field( wp_unslash( $_GET['m'] ) ) );

			if ( is_string( $month ) && 6 === strlen( $month ) ) {
				$redirect_url = add_query_arg( 'm', $month, $redirect_url );
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		wp_safe_redirect( $redirect_url );
		exit;
	}

	/**
	 * Keep the post type's own menu open while a DataViews page is showing.
	 *
	 * @param string $parent_file Parent file core resolved.
	 *
	 * @return string
	 */
	public function filter_parent_file( $parent_file ) {
		$config = $this->config_for_current_page();

		if ( null === $config ) {
			return $parent_file;
		}

		return ListScreen::get_parent_slug( (string) $config['postType'], $config );
	}

	/**
	 * Highlight the rewritten "All X" item rather than nothing at all.
	 *
	 * @param string $submenu_file Submenu file core resolved.
	 * @param string $parent_file  Parent file core resolved.
	 *
	 * @return string
	 */
	public function filter_submenu_file( $submenu_file, $parent_file ) {
		unset( $parent_file );

		$config = $this->config_for_current_page();

		if ( null === $config ) {
			return $submenu_file;
		}

		return (string) $config['pageSlug'];
	}

	/**
	 * The enabled list config this request is showing, or null.
	 *
	 * @return array<string, mixed>|null
	 */
	private function config_for_current_page(): ?array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the current screen's own page slug.
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		if ( '' === $page ) {
			return null;
		}

		$config = Lists::registry()->get_by_page_slug( $page );

		if ( null === $config || ! Settings::is_enabled( (string) $config['postType'] ) ) {
			return null;
		}

		return $config;
	}
}
