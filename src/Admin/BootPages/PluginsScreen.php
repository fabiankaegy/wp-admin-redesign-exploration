<?php
/**
 * The Plugins screen: a DataViews table of the installed plugins.
 *
 * Replaces the `plugins.php` list table. Unlike the list screens this is NOT one instance per
 * anything, so it is its own module: there is exactly one plugins screen on a site, and it owns
 * its menu item, its redirect and its config payload directly.
 *
 * Deliberately NOT built on `ListRegistry`/`ListController`: those are WP_Query-shaped, and a
 * plugin is not a post. Reads come from core's own `/wp/v2/plugins` through `@wordpress/core-data`
 * (which exposes it as the `root`/`plugin` entity), and so do activation, deactivation and
 * deletion. The one thing core's REST API cannot do — update a plugin to a new version — is this
 * plugin's own endpoint, in `REST\PluginsController`.
 *
 * Site admin only. `can_register()` bails in the network admin, and network-wide plugin
 * management stays on core's own network screen — see the readme.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\PluginActionLinks;
use AdminRedesign\Admin\SubmenuRewriter;
use AdminRedesign\Constants;
use AdminRedesign\PluginIcons;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * PluginsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class PluginsScreen implements ModuleInterface {

	use Module;

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = Constants::PLUGINS_PAGE_SLUG . '-wp-admin';

	/**
	 * Window global carrying the config payload.
	 *
	 * @var string
	 */
	public const CONFIG_VAR = 'adminRedesignPlugins';

	/**
	 * Parent menu this page hangs off — core's own Plugins menu.
	 *
	 * @var string
	 */
	public const PARENT_SLUG = 'plugins.php';

	/**
	 * The capability that gates the whole screen, matching core's `plugins.php` menu.
	 *
	 * @var string
	 */
	public const CAPABILITY = 'activate_plugins';

	/**
	 * Query args on `plugins.php` that mean the request is not a plain list view.
	 *
	 * The redirect stands down for every one of them. The first group is a bulk or single
	 * operation in flight (`action`, `checked[]`, `plugin`, `_wpnonce`); the second is the
	 * RESULT of one, and a result the actor cannot read is a bulk activation that silently
	 * reports nothing. Both have to keep working through the classic screen, because that is
	 * where the operation was started.
	 *
	 * @var string[]
	 */
	private const CLASSIC_OPERATION_ARGS = [
		'action',
		'action2',
		'checked',
		'plugin',
		'_wpnonce',
		'activate',
		'activate-multi',
		'deactivate',
		'deactivate-multi',
		'deleted',
		'error',
		'charsout',
	];

	/**
	 * Can this module be registered?
	 *
	 * The network admin is out of scope: `/wp/v2/plugins` addresses the plugins directory but
	 * `status` writes there are per-site, and a network screen has different operations
	 * (network-activate, and no per-site state at all). Core's own network plugins screen keeps
	 * working untouched.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && function_exists( 'admin_redesign_admin_redesign_plugins_wp_admin_render_page' );
	}

	/**
	 * Register hooks.
	 *
	 * The whole screen is behind its settings toggle, redirect included: switching it off has to
	 * put `plugins.php` back exactly as core ships it, not leave a second screen half-wired.
	 *
	 * @return void
	 */
	public function register(): void {
		if ( ! Settings::is_enabled( Constants::SCREEN_PLUGINS ) ) {
			return;
		}

		// @phpstan-ignore return.void (the method also serves direct callers that use its return value; the action discards it)
		add_action( 'admin_menu', [ $this, 'add_menu_page' ] );
		add_action( 'admin_menu', [ $this, 'rewrite_menu_destination' ], 1000 );
		add_action( 'load-plugins.php', [ $this, 'redirect_classic_list' ] );
		add_filter( 'submenu_file', [ $this, 'filter_submenu_file' ] );
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ], 10, 2 );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'enqueue_config' ] );
	}

	/**
	 * Register the submenu page, returning the hook suffix core assigned it.
	 *
	 * Captured rather than derived through `get_plugin_page_hookname()`: `add_submenu_page()`
	 * returns `false` when the actor cannot see the page or a filter removed it, and an empty
	 * hook suffix is then exactly right — it can never match a real request, so the assets are
	 * never enqueued for a page that does not exist.
	 *
	 * @return string Hook suffix, or an empty string when the registration did not happen.
	 */
	public function add_menu_page(): string {
		$hook_suffix = add_submenu_page(
			self::PARENT_SLUG,
			__( 'Plugins', 'admin-redesign-exploration' ),
			__( 'Installed Plugins', 'admin-redesign-exploration' ),
			self::CAPABILITY,
			Constants::PLUGINS_PAGE_SLUG,
			[ $this, 'render_page' ]
		);

		return is_string( $hook_suffix ) ? $hook_suffix : '';
	}

	/**
	 * Point core's "Installed Plugins" submenu item at this screen.
	 *
	 * @return void
	 */
	public function rewrite_menu_destination(): void {
		SubmenuRewriter::rewrite(
			self::PARENT_SLUG,
			self::PARENT_SLUG,
			[
				'pageSlug'  => Constants::PLUGINS_PAGE_SLUG,
				'menuTitle' => __( 'Installed Plugins', 'admin-redesign-exploration' ),
				'pageTitle' => __( 'Plugins', 'admin-redesign-exploration' ),
			]
		);
	}

	/**
	 * Keep the repointed "Installed Plugins" item highlighted while this page is showing.
	 *
	 * @param string $submenu_file Submenu file core resolved.
	 *
	 * @return string
	 */
	public function filter_submenu_file( $submenu_file ) {
		return $this->is_requested() ? Constants::PLUGINS_PAGE_SLUG : $submenu_file;
	}

	/**
	 * Send classic `plugins.php` traffic to this screen.
	 *
	 * The guards, in order of how load-bearing they are:
	 *
	 * - A POST is a form submission — the bulk-action form, the search form's fallback.
	 *   Redirecting it would discard the request body.
	 * - A `page` parameter means this is somebody else's screen borrowing `plugins.php`, which
	 *   includes this very page.
	 * - `classic=1` is the documented escape hatch, and it has to work even when this screen is
	 *   perfectly healthy or there is no way back.
	 * - Any of `CLASSIC_OPERATION_ARGS`: an operation in flight or its result. Activating three
	 *   plugins from the classic screen must land on the classic screen's own notice.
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
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		if ( ! current_user_can( self::CAPABILITY ) ) {
			return;
		}

		wp_safe_redirect( self::get_page_url() );
		exit;
	}

	/**
	 * Admin URL of this screen.
	 *
	 * @return string
	 */
	public static function get_page_url(): string {
		return admin_url( self::PARENT_SLUG . '?page=' . Constants::PLUGINS_PAGE_SLUG );
	}

	/**
	 * The classic plugins table with the escape hatch already on it.
	 *
	 * @return string
	 */
	public static function get_classic_url(): string {
		return admin_url( 'plugins.php?classic=1' );
	}

	/**
	 * Render the mount point, or an explanation on a build without the boot module.
	 *
	 * @return void
	 */
	public function render_page(): void {
		if ( ! function_exists( 'admin_redesign_admin_redesign_plugins_wp_admin_render_page' ) ) {
			$this->render_unsupported_notice();
			return;
		}

		admin_redesign_admin_redesign_plugins_wp_admin_render_page();
	}

	/**
	 * Explain the situation and point at the classic table, which is fully functional.
	 *
	 * @return void
	 */
	private function render_unsupported_notice(): void {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Plugins', 'admin-redesign-exploration' ); ?></h1>
			<div class="notice notice-warning inline">
				<p>
					<?php
					esc_html_e(
						'This screen needs the WordPress admin application framework, which this version of WordPress does not provide.',
						'admin-redesign-exploration'
					);
					?>
				</p>
				<p>
					<a href="<?php echo esc_url( self::get_classic_url() ); ?>">
						<?php esc_html_e( 'Use the classic plugins table instead', 'admin-redesign-exploration' ); ?>
					</a>
				</p>
			</div>
		</div>
		<?php
	}

	/**
	 * Whether the current request is this page.
	 *
	 * @return bool
	 */
	private function is_requested(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the current screen's own page slug.
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		return Constants::PLUGINS_PAGE_SLUG === $page;
	}

	/**
	 * The runtime configuration payload the app reads.
	 *
	 * Nothing row-shaped: the plugins themselves come from core-data over REST. What is here is
	 * everything that response is missing — available updates, plugin icons, and the plugins'
	 * own row links — plus the capability flags that decide which actions are offered.
	 *
	 * @return array<string, mixed>
	 */
	private function get_app_config(): array {
		return [
			'pageSlug'     => Constants::PLUGINS_PAGE_SLUG,
			'pageTitle'    => __( 'Plugins', 'admin-redesign-exploration' ),
			'classicUrl'   => self::get_classic_url(),
			'adminUrl'     => admin_url(),
			'installUrl'   => admin_url( 'plugin-install.php' ),
			'updatePath'   => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_PLUGINS . '/update',
			'updates'      => self::get_updates(),
			'icons'        => PluginIcons::all(),
			'actionLinks'  => self::get_action_links(),
			'statuses'     => self::get_status_elements(),
			'isMultisite'  => is_multisite(),
			'capabilities' => [
				'activate' => current_user_can( self::CAPABILITY ),
				'update'   => current_user_can( 'update_plugins' ),
				'delete'   => current_user_can( 'delete_plugins' ),
				'install'  => current_user_can( 'install_plugins' ),
			],
		];
	}

	/**
	 * Statuses a plugin can be in, as DataViews filter elements.
	 *
	 * `network-active` is only offered on multisite: on a single site it is a state nothing can
	 * be in, and a filter chip that always matches nothing is a dead control.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	public static function get_status_elements(): array {
		$elements = [
			[
				'value' => 'active',
				'label' => __( 'Active', 'admin-redesign-exploration' ),
			],
			[
				'value' => 'inactive',
				'label' => __( 'Inactive', 'admin-redesign-exploration' ),
			],
		];

		if ( is_multisite() ) {
			$elements[] = [
				'value' => 'network-active',
				'label' => __( 'Network active', 'admin-redesign-exploration' ),
			];
		}

		return $elements;
	}

	/**
	 * Available updates, read out of the `update_plugins` site transient.
	 *
	 * That transient is the ONLY source: `/wp/v2/plugins` reports the installed version and says
	 * nothing about a newer one. Core's own table reads the same place. Icons are resolved
	 * separately, by `PluginIcons`.
	 *
	 * Keys are the EXTENSION-LESS plugin file (`akismet/akismet`), matching the `plugin` property
	 * of a `/wp/v2/plugins` item — core's controller does `substr( $file, 0, -4 )` — so the
	 * client can look the map up by the row's own id without transforming it.
	 *
	 * @return array<string, array<string, string>>
	 */
	private static function get_updates(): array {
		$transient = get_site_transient( 'update_plugins' );
		$pending   = is_object( $transient ) && is_array( $transient->response ?? null ) ? $transient->response : [];
		$updates   = [];

		foreach ( $pending as $file => $data ) {
			$new_version = is_object( $data ) ? (string) ( $data->new_version ?? '' ) : '';

			if ( '' !== $new_version ) {
				$updates[ self::plugin_key( (string) $file ) ] = [
					'newVersion' => $new_version,
					'url'        => esc_url_raw( (string) ( $data->url ?? '' ) ),
				];
			}
		}

		return $updates;
	}

	/**
	 * Every installed plugin's third-party row links, keyed the way the rows are.
	 *
	 * @return array<string, array<int, array{label: string, url: string}>>
	 */
	private static function get_action_links(): array {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}

		$links = [];

		foreach ( get_plugins() as $file => $data ) {
			$parsed = PluginActionLinks::for_plugin( (string) $file, is_array( $data ) ? $data : [] );

			if ( ! empty( $parsed ) ) {
				$links[ self::plugin_key( (string) $file ) ] = $parsed;
			}
		}

		return $links;
	}

	/**
	 * A plugin file as `/wp/v2/plugins` identifies it: the path without the `.php` extension.
	 *
	 * @param string $plugin_file Plugin file relative to the plugins directory.
	 *
	 * @return string
	 */
	public static function plugin_key( string $plugin_file ): string {
		return str_ends_with( $plugin_file, '.php' )
			? substr( $plugin_file, 0, -4 )
			: $plugin_file;
	}

	/**
	 * The plugin file for a key from the client, or an empty string when nothing matches.
	 *
	 * Resolved by LOOKUP against `get_plugins()` rather than by appending `.php` to whatever
	 * arrived: the value reaches `Plugin_Upgrader`, and a path derived from a request parameter
	 * has no business being trusted. A key that names no installed plugin comes back empty, and
	 * the caller turns that into a 404.
	 *
	 * @param string $key Extension-less plugin path, as `/wp/v2/plugins` reports it.
	 *
	 * @return string Plugin file relative to the plugins directory, or an empty string.
	 */
	public static function resolve_plugin_file( string $key ): string {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}

		foreach ( array_keys( get_plugins() ) as $file ) {
			if ( self::plugin_key( (string) $file ) === $key ) {
				return (string) $file;
			}
		}

		return '';
	}

	/**
	 * Whether the build's page for this screen is loaded.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( 'admin_redesign_admin_redesign_plugins_wp_admin_render_page' );
	}

	/**
	 * Boot the page on its own screen.
	 *
	 * @param bool   $is_ours   Whether the request is already the page's.
	 * @param string $requested The `?page=` query arg.
	 *
	 * @return bool
	 */
	public function is_current_page( bool $is_ours, string $requested ): bool {
		return $is_ours || Constants::PLUGINS_PAGE_SLUG === $requested;
	}

	/**
	 * Drop core stylesheets that carry their own copy of DataViews' CSS, so the copy this
	 * page bundles is the only one.
	 *
	 * @param string[] $handles Style handles loaded ahead of the page's own.
	 *
	 * @return string[]
	 */
	public function filter_style_dependencies( array $handles ): array {
		return array_values( array_diff( $handles, [ 'wp-editor', 'wp-dataviews', 'wp-edit-post', 'wp-edit-site', 'wp-block-editor' ] ) );
	}

	/**
	 * Hand the app its configuration as `window.adminRedesignPlugins`. Runs on the page's `_init`.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.adminRedesignPlugins = ' . wp_json_encode( $this->get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-config' );
	}
}
