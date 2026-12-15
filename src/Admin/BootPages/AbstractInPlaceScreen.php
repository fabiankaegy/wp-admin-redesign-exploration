<?php
/**
 * A core admin screen replaced by a boot page that renders in place, on the screen's own file.
 *
 * No redirect and no `?page=`: the page takes over its own request on `load-{file}`, after
 * every other callback on that hook, and prints itself between core's admin header and footer.
 * `$pagenow`, the screen id, `admin_enqueue_scripts( '{file}' )`, `admin_notices` and every
 * `load-{file}` callback are what a plugin written for the classic screen expects, so they stay
 * exactly that. A POST, `?classic=1`, or any request the screen says is not its main view falls
 * through to core's own screen.
 *
 * A subclass names the file, the boot page that draws it, its title and menu placement, and
 * the config the app reads. Anything the page needs in the document besides the app (a form
 * plugins print into, a second form) goes in `render_server_markup()`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\BootPreload;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * AbstractInPlaceScreen.
 *
 * @package AdminRedesign\Admin\BootPages
 */
abstract class AbstractInPlaceScreen implements ModuleInterface {

	use Module;

	/**
	 * Whether this request is the one the page took over.
	 *
	 * @var bool
	 */
	protected bool $is_taking_over = false;

	/**
	 * The classic screen's file, e.g. `users.php`.
	 *
	 * @return string
	 */
	abstract protected function screen_file(): string;

	/**
	 * Key of this screen's switch in Settings → Admin DataViews.
	 *
	 * @return string
	 */
	abstract public function screen_key(): string;

	/**
	 * Screen title.
	 *
	 * @return string
	 */
	abstract public function title(): string;

	/**
	 * The boot page (a directory under `assets/js/admin-pages/`) that draws this screen.
	 *
	 * @return string
	 */
	abstract protected function page_slug(): string;

	/**
	 * Window global the config is handed over in.
	 *
	 * @return string
	 */
	abstract protected function config_var(): string;

	/**
	 * The payload the app reads.
	 *
	 * @return array<string, mixed>
	 */
	abstract protected function get_app_config(): array;

	/**
	 * The top-level menu file that is current on this screen.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return $this->screen_file();
	}

	/**
	 * The submenu file that is current on this screen.
	 *
	 * @return string
	 */
	protected function submenu_file(): string {
		return $this->screen_file();
	}

	/**
	 * Capability the screen needs.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'manage_options';
	}

	/**
	 * Whether the current user may see the screen. Override when one capability is not enough.
	 *
	 * @return bool
	 */
	protected function user_can_view(): bool {
		return current_user_can( $this->capability() );
	}

	/**
	 * Whether the app shell may navigate to this screen without loading a page.
	 *
	 * @return bool
	 */
	protected function joins_shell(): bool {
		return true;
	}

	/**
	 * Whether this GET is the screen's main view (and not a step or tab the classic screen keeps).
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		return true;
	}

	/**
	 * Hooks of a subclass's own. Registered whenever the screen is switched on, in the admin or
	 * not (a REST field, a setting).
	 *
	 * @return void
	 */
	protected function register_extra(): void {}

	/**
	 * Anything the page needs in the document besides the app, printed before it.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {}

	/**
	 * The REST path of the records the app asks for first, to preload with the page, or null.
	 *
	 * It has to be the path the app requests for its opening view, query args and all, or the
	 * preload is wasted: apiFetch only answers a request from one whose path matches.
	 *
	 * @return string|null
	 */
	protected function first_batch_path(): ?string {
		return null;
	}

	/**
	 * Can this module be registered? The network admin keeps its own screens.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ! ( is_multisite() && is_network_admin() );
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		if ( ! Settings::is_enabled( $this->screen_key() ) ) {
			return;
		}

		$this->register_extra();

		if ( ! is_admin() || ! $this->is_boot_supported() ) {
			return;
		}

		$handle = $this->handle();

		add_action( 'load-' . $this->screen_file(), [ $this, 'take_over' ], PHP_INT_MAX );
		add_filter( $handle . '_is_current_page', [ $this, 'is_current_page' ] );
		add_filter( $handle . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( $handle . '_init', [ $this, 'enqueue_config' ] );
		add_filter( BootPreload::preload_filter( $handle ), [ $this, 'preload_first_batch' ] );
		if ( $this->joins_shell() ) {
			add_filter( 'admin_redesign_shell_files', fn ( array $files ): array => [ ...$files, $this->screen_file() ] );
		}
	}

	/**
	 * Preload the screen's first batch of records, so the first rows do not wait on a request.
	 *
	 * @param array $paths Paths the page preloads.
	 *
	 * @return array
	 */
	public function preload_first_batch( $paths ): array {
		$paths = is_array( $paths ) ? $paths : [];
		$path  = $this->is_taking_over ? $this->first_batch_path() : null;

		if ( null !== $path ) {
			$paths[] = $path;
		}

		return $paths;
	}

	/**
	 * Print the boot page in place of the classic screen, then stop.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( ! $this->should_take_over() ) {
			return;
		}

		global $title, $parent_file, $submenu_file;

		// phpcs:disable WordPress.WP.GlobalVariablesOverride.Prohibited -- what the classic screen itself sets before the header.
		$title        = $this->title();
		$parent_file  = $this->parent_file();
		$submenu_file = $this->submenu_file();
		// phpcs:enable WordPress.WP.GlobalVariablesOverride.Prohibited

		$this->is_taking_over = true;

		require_once ABSPATH . 'wp-admin/admin-header.php';

		/*
		 * common.js moves admin notices after `.wp-header-end`, or else after the first
		 * `.wrap h1` — which is the page's hidden no-JavaScript fallback. Give it the marker so
		 * notices stay where the app can find and adopt them.
		 */
		echo '<hr class="wp-header-end" hidden />';

		$this->render_server_markup();
		call_user_func( $this->render_function() );

		// Keep common.js from moving the no-JavaScript notice out of its hidden wrapper, where
		// the app would mistake it for a plugin notice. Runs while parsing, before common.js.
		echo '<script>document.querySelectorAll(".hide-if-js .notice").forEach(function(n){n.classList.add("inline");});</script>';

		require_once ABSPATH . 'wp-admin/admin-footer.php';
		exit;
	}

	/**
	 * Whether this request gets the boot page.
	 *
	 * @return bool
	 */
	protected function should_take_over(): bool {
		// WP-CLI can load the admin side, which fires `load-*` hooks.
		if ( defined( 'WP_CLI' ) && WP_CLI ) {
			return false;
		}

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		if ( isset( $_GET['classic'] ) && '1' === sanitize_key( wp_unslash( $_GET['classic'] ) ) ) {
			return false;
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		if ( isset( $_SERVER['REQUEST_METHOD'] ) && 'GET' !== strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) ) {
			return false;
		}

		return $this->user_can_view() && $this->is_main_view();
	}

	/**
	 * Admin URL of the classic screen.
	 *
	 * @return string
	 */
	public function get_classic_url(): string {
		return add_query_arg( 'classic', '1', admin_url( $this->screen_file() ) );
	}

	/**
	 * The generated page's handle: hook prefix, script handle, mount id.
	 *
	 * @return string
	 */
	protected function handle(): string {
		return $this->page_slug() . '-wp-admin';
	}

	/**
	 * The generated render function for this screen's page.
	 *
	 * @return string
	 */
	protected function render_function(): string {
		return 'admin_redesign_' . str_replace( '-', '_', $this->page_slug() ) . '_wp_admin_render_page';
	}

	/**
	 * Whether the build's page for this screen is loaded.
	 *
	 * @return bool
	 */
	public function is_boot_supported(): bool {
		return function_exists( $this->render_function() );
	}

	/**
	 * Boot the page on the request it took over.
	 *
	 * @param bool $is_ours Whether the request is already the page's.
	 *
	 * @return bool
	 */
	public function is_current_page( bool $is_ours ): bool {
		return $is_ours || $this->is_taking_over;
	}

	/**
	 * Drop core stylesheets that carry their own copy of DataViews' CSS.
	 *
	 * @param string[] $handles Style handles loaded ahead of the page's own.
	 *
	 * @return string[]
	 */
	public function filter_style_dependencies( array $handles ): array {
		return array_values( array_diff( $handles, [ 'wp-editor', 'wp-dataviews', 'wp-edit-post', 'wp-edit-site', 'wp-block-editor' ] ) );
	}

	/**
	 * Hand the app its configuration. Runs on the page's `_init`, for the screen taking over:
	 * several screens can share one page.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		if ( ! $this->is_taking_over ) {
			return;
		}

		$handle = $this->handle() . '-config';

		wp_register_script( $handle, false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			$handle,
			'window.' . $this->config_var() . ' = ' . wp_json_encode( $this->get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( $handle );
	}
}
