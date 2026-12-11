<?php
/**
 * Installs the DataViews term screens into wp-admin.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\TermsScreen;
use AdminRedesign\Settings;
use AdminRedesign\TermLists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * TermScreenManager module.
 *
 * Owns everything about where the DataViews term screens live in wp-admin: the submenu pages, the
 * repointing of the native taxonomy items, the redirect that takes classic `edit-tags.php` traffic
 * to the new screen, and the menu highlighting that keeps the right item open.
 *
 * The post-type twin of this is `Admin\ScreenManager`, and the two are deliberately separate modules
 * rather than one with a mode: they hook different core screens (`load-edit.php` versus
 * `load-edit-tags.php`), read different registries, and answer to different capabilities, so the
 * only thing a merged class would share is the word "screen".
 *
 * The whole module gates on boot support. Without the core `@wordpress/boot` script module there is
 * no screen to send anyone to, so nothing is registered, nothing is rewritten, and nothing is
 * redirected — wp-admin behaves exactly as it does without this plugin installed.
 *
 * @package AdminRedesign\Admin
 */
class TermScreenManager implements ModuleInterface {

	use Module;

	/**
	 * Query args on `edit-tags.php` that mean the request is not a plain list view.
	 *
	 * `action` + `tag_ID` + `_wpnonce` is core's delete flow, `message` and `error` are its results,
	 * and a result the actor cannot read is a term deletion that silently reports nothing. A result
	 * page is also the one place the classic table is the ONLY thing that can render what just
	 * happened, so it is left alone rather than redirected away from.
	 *
	 * @var string[]
	 */
	private const CLASSIC_OPERATION_ARGS = [ 'action', 'tag_ID', '_wpnonce', 'message', 'error' ];


	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && TermsScreen::is_boot_supported();
	}

	/**
	 * Register hooks.
	 *
	 * `admin_menu` runs before `admin_enqueue_scripts`, so building the screens there is early
	 * enough for each to claim its slug before the generated page decides whether to boot.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_menu', [ $this, 'register_admin_pages' ] );
		add_action( 'admin_menu', [ $this, 'rewrite_menu_destinations' ], 1000 );
		add_action( 'admin_menu', [ $this, 'prefer_current_menu_parent' ], 1001 );
		add_action( 'load-edit-tags.php', [ $this, 'redirect_classic_list' ] );
		add_filter( 'parent_file', [ $this, 'filter_parent_file' ] );
		add_filter( 'submenu_file', [ $this, 'filter_submenu_file' ], 10, 2 );
	}

	/**
	 * Build a TermsScreen per enabled term list and register its submenu pages.
	 *
	 * @return void
	 */
	public function register_admin_pages(): void {
		foreach ( TermLists::registry()->enabled() as $taxonomy => $config ) {
			$screen = new TermsScreen( $config );

			$screen->add_menu_page();
			$screen->hook_into_page();

		}
	}

	/**
	 * Point every native taxonomy item at the DataViews page, and dedupe.
	 *
	 * Runs late so every other plugin's menu changes are already in `$submenu`. Once per MENU
	 * PARENT, not once per taxonomy: core adds a taxonomy's term item under every UI-visible post
	 * type it is attached to, each pointing at a `post_type`-specific `edit-tags.php` URL, and
	 * repointing only the first would leave an editor who reaches Categories from the Pages menu on
	 * the classic table.
	 *
	 * @return void
	 */
	public function rewrite_menu_destinations(): void {
		foreach ( TermLists::registry()->enabled() as $config ) {
			$taxonomy = (string) $config['taxonomy'];

			foreach ( TermsScreen::get_parent_slugs( $config ) as $parent_slug ) {
				SubmenuRewriter::rewrite(
					$parent_slug,
					TermsScreen::get_classic_slugs( $taxonomy, $parent_slug ),
					[
						'pageSlug'  => (string) $config['pageSlug'],
						'menuTitle' => (string) $config['menuTitle'],
						'pageTitle' => (string) $config['pageTitle'],
					]
				);
			}
		}
	}


	/**
	 * Send classic term-table traffic to the DataViews page.
	 *
	 * The guards are the whole feature, in order of how load-bearing they are:
	 *
	 * - A POST is a form submission — the add-term form, a bulk action. Redirecting it would discard
	 *   the request body.
	 * - A `page` parameter means this is somebody else's screen borrowing `edit-tags.php`.
	 * - `classic=1` is the documented escape hatch. It has to work even for a taxonomy whose
	 *   DataViews screen is fine, or there is no way back.
	 * - One of `CLASSIC_OPERATION_ARGS` means core is mid-operation or reporting a result.
	 * - An unregistered or switched-off taxonomy has no destination to go to.
	 *
	 * The search term rides along, so a bookmark of a filtered classic table lands on the same
	 * subset: `s` is the classic table's own query arg AND the key this plugin's view codec reads.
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

		foreach ( self::CLASSIC_OPERATION_ARGS as $arg ) {
			if ( isset( $_GET[ $arg ] ) ) {
				return;
			}
		}

		$taxonomy = isset( $_GET['taxonomy'] )
			? sanitize_key( wp_unslash( $_GET['taxonomy'] ) )
			: '';

		if ( '' === $taxonomy || ! Settings::is_enabled( Settings::taxonomy_key( $taxonomy ) ) ) {
			return;
		}

		$config = TermLists::registry()->get( $taxonomy );

		if ( null === $config ) {
			return;
		}

		if ( ! current_user_can( TermsScreen::get_capability( $taxonomy ) ) ) {
			return;
		}

		$redirect_url = TermsScreen::get_page_url( $config );

		if ( ! empty( $_GET['s'] ) ) {
			$redirect_url = add_query_arg(
				's',
				sanitize_text_field( wp_unslash( $_GET['s'] ) ),
				$redirect_url
			);
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		wp_safe_redirect( $redirect_url );
		exit;
	}

	/**
	 * Put the menu this request came through at the front of `$submenu`, so core's own resolution
	 * picks it.
	 *
	 * This is the load-bearing half of getting the right top-level menu open, and `filter_parent_file()`
	 * is the decorative one. `wp-admin/menu-header.php` applies the `parent_file` filter and then
	 * immediately calls `get_admin_page_parent()`, which RECOMPUTES the global and throws the
	 * filtered value away. Its resolution walks `$submenu` in key order and returns the first parent
	 * whose items include the current `page` slug — so a page registered under two parents always
	 * resolves to whichever happens to come first, which for a taxonomy on `post` and `page` is
	 * always Posts. An editor who clicks "Topics" under Pages would watch the Posts menu open.
	 *
	 * (Core's own earlier branch — "the submenu entry whose slug is `{$pagenow}?post_type={$typenow}`"
	 * — would have answered correctly, but that entry is the post type's "All X" item, and
	 * `Admin\ScreenManager` has repointed it at the DataViews list by the time this runs.)
	 *
	 * Reordering the KEYS of `$submenu` is invisible everywhere else: `_wp_menu_output()` iterates
	 * `$menu` for display order and only looks items up in `$submenu` by key, so no menu changes
	 * position and no item changes order within its menu. The only order-sensitive readers are
	 * `get_admin_page_parent()` and `user_can_access_admin_page()`, and both want the answer this
	 * produces — every parent this page is registered under carries the same capability, so which
	 * one the access check finds cannot change the outcome.
	 *
	 * @return void
	 */
	public function prefer_current_menu_parent(): void {
		global $submenu;

		if ( ! is_array( $submenu ) ) {
			return;
		}

		$config = $this->config_for_current_page();

		if ( null === $config ) {
			return;
		}

		$current = self::current_parent_slug();

		if ( '' === $current || ! isset( $submenu[ $current ] ) ) {
			return;
		}

		if ( ! in_array( $current, TermsScreen::get_parent_slugs( $config ), true ) ) {
			return;
		}

		$reordered = [ $current => $submenu[ $current ] ];

		foreach ( $submenu as $parent => $items ) {
			if ( $parent !== $current ) {
				$reordered[ $parent ] = $items;
			}
		}

		$submenu = $reordered; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
	}

	/**
	 * Keep the menu this page was reached through open while a DataViews term page is showing.
	 *
	 * The parent is read from the REQUEST rather than from the config, because a term screen under
	 * several menus can legitimately be reached through any of them and the menu that should stay
	 * open is the one the actor clicked. `$pagenow` plus `post_type` is exactly what core used to
	 * build the item's URL, so reversing it lands on the same menu file.
	 *
	 * Not sufficient on its own — see `prefer_current_menu_parent()` for why core discards this
	 * filter's value a few lines later. It is still the right answer to the question the filter
	 * asks, it is what the `submenu_file` filter's second argument carries, and it is what any
	 * other consumer of the filter reads.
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

		$current = self::current_parent_slug();

		if ( '' !== $current && in_array( $current, TermsScreen::get_parent_slugs( $config ), true ) ) {
			return $current;
		}

		return TermsScreen::get_primary_parent_slug( $config );
	}

	/**
	 * Highlight the rewritten taxonomy item rather than nothing at all.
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
	 * The menu file the current request's URL belongs to.
	 *
	 * @return string Menu file, or an empty string when the request is not a menu-hosted page.
	 */
	private static function current_parent_slug(): string {
		global $pagenow;

		$file = is_string( $pagenow ) ? $pagenow : '';

		if ( '' === $file ) {
			return '';
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the current screen's own post type.
		$post_type = isset( $_GET['post_type'] ) ? sanitize_key( wp_unslash( $_GET['post_type'] ) ) : '';

		if ( 'edit.php' === $file && '' !== $post_type && 'post' !== $post_type ) {
			return 'edit.php?post_type=' . $post_type;
		}

		return $file;
	}

	/**
	 * The enabled term-list config this request is showing, or null.
	 *
	 * @return array<string, mixed>|null
	 */
	private function config_for_current_page(): ?array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the current screen's own page slug.
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		if ( '' === $page ) {
			return null;
		}

		$config = TermLists::registry()->get_by_page_slug( $page );

		if ( null === $config || ! Settings::is_enabled( Settings::taxonomy_key( (string) $config['taxonomy'] ) ) ) {
			return null;
		}

		return $config;
	}
}
