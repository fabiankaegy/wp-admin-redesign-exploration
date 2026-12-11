<?php
/**
 * The Themes screen: a DataViews grid over the installed themes.
 *
 * Replaces the `themes.php` theme grid. One screen per site, so this is its own module rather
 * than one instance per anything.
 *
 * `/wp/v2/themes` is entirely READ-ONLY — core registers only readable routes on it — so unlike
 * the Plugins screen, every write here goes through this plugin's own endpoints in
 * `REST\ThemesController`: activate, update and delete. Reads still come from core, through
 * `@wordpress/core-data`'s `root`/`theme` entity.
 *
 * Site admin only. Network-wide theme management (enable/disable for the network) stays on core's
 * own network screen — see the readme.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\SubmenuRewriter;
use AdminRedesign\Constants;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Theme;

/**
 * ThemesScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ThemesScreen implements ModuleInterface {

	use Module;

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = Constants::THEMES_PAGE_SLUG . '-wp-admin';

	/**
	 * Window global carrying the config payload.
	 *
	 * @var string
	 */
	public const CONFIG_VAR = 'adminRedesignThemes';

	/**
	 * Parent menu this page hangs off — core's own Appearance menu.
	 *
	 * @var string
	 */
	public const PARENT_SLUG = 'themes.php';

	/**
	 * The capability that gates the whole screen, matching core's Appearance menu.
	 *
	 * @var string
	 */
	public const CAPABILITY = 'switch_themes';

	/**
	 * Query args on `themes.php` that mean the request is not a plain grid view.
	 *
	 * `action` + `stylesheet` + `_wpnonce` is core's activate/delete/resume flow; `activated`,
	 * `deleted` and `error` are its results, and a result the actor cannot read is a theme switch
	 * that silently reports nothing. `theme` opens the theme-details overlay, which is a classic
	 * screen feature with its own URL.
	 *
	 * @var string[]
	 */
	private const CLASSIC_OPERATION_ARGS = [
		'action',
		'stylesheet',
		'theme',
		'_wpnonce',
		'activated',
		'deleted',
		'error',
		'resume',
		'enabled',
		'disabled',
	];

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && function_exists( 'admin_redesign_admin_redesign_themes_wp_admin_render_page' );
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		if ( ! Settings::is_enabled( Constants::SCREEN_THEMES ) ) {
			return;
		}

		// @phpstan-ignore return.void (the method also serves direct callers that use its return value; the action discards it)
		add_action( 'admin_menu', [ $this, 'add_menu_page' ] );
		add_action( 'admin_menu', [ $this, 'rewrite_menu_destination' ], 1000 );
		add_action( 'load-themes.php', [ $this, 'redirect_classic_list' ] );
		add_filter( 'submenu_file', [ $this, 'filter_submenu_file' ] );
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ], 10, 2 );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'enqueue_config' ] );
	}

	/**
	 * Register the submenu page, returning the hook suffix core assigned it.
	 *
	 * @return string Hook suffix, or an empty string when the registration did not happen.
	 */
	public function add_menu_page(): string {
		$hook_suffix = add_submenu_page(
			self::PARENT_SLUG,
			__( 'Themes', 'admin-redesign-exploration' ),
			__( 'Themes', 'admin-redesign-exploration' ),
			self::CAPABILITY,
			Constants::THEMES_PAGE_SLUG,
			[ $this, 'render_page' ]
		);

		return is_string( $hook_suffix ) ? $hook_suffix : '';
	}

	/**
	 * Point core's "Themes" submenu item at this screen.
	 *
	 * @return void
	 */
	public function rewrite_menu_destination(): void {
		SubmenuRewriter::rewrite(
			self::PARENT_SLUG,
			self::PARENT_SLUG,
			[
				'pageSlug'  => Constants::THEMES_PAGE_SLUG,
				'menuTitle' => __( 'Themes', 'admin-redesign-exploration' ),
				'pageTitle' => __( 'Themes', 'admin-redesign-exploration' ),
			]
		);
	}

	/**
	 * Keep the repointed "Themes" item highlighted while this page is showing.
	 *
	 * @param string $submenu_file Submenu file core resolved.
	 *
	 * @return string
	 */
	public function filter_submenu_file( $submenu_file ) {
		return $this->is_requested() ? Constants::THEMES_PAGE_SLUG : $submenu_file;
	}

	/**
	 * Send classic `themes.php` traffic to this screen.
	 *
	 * @see PluginsScreen::redirect_classic_list() For the shape of the guard set, which is the same.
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
		return admin_url( self::PARENT_SLUG . '?page=' . Constants::THEMES_PAGE_SLUG );
	}

	/**
	 * The classic theme grid with the escape hatch already on it.
	 *
	 * @return string
	 */
	public static function get_classic_url(): string {
		return admin_url( 'themes.php?classic=1' );
	}

	/**
	 * Render the mount point, or an explanation on a build without the boot module.
	 *
	 * @return void
	 */
	public function render_page(): void {
		if ( ! function_exists( 'admin_redesign_admin_redesign_themes_wp_admin_render_page' ) ) {
			$this->render_unsupported_notice();
			return;
		}

		admin_redesign_admin_redesign_themes_wp_admin_render_page();
	}

	/**
	 * Explain the situation and point at the classic grid, which is fully functional.
	 *
	 * @return void
	 */
	private function render_unsupported_notice(): void {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Themes', 'admin-redesign-exploration' ); ?></h1>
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
						<?php esc_html_e( 'Use the classic theme grid instead', 'admin-redesign-exploration' ); ?>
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

		return Constants::THEMES_PAGE_SLUG === $page;
	}

	/**
	 * The runtime configuration payload the app reads.
	 *
	 * Nothing row-shaped: the themes come from core-data over REST, screenshot included. What is
	 * here is the two things that response cannot carry — available updates, and the per-theme
	 * URLs only PHP can build (`wp_customize_url()` signs a return URL into its query string,
	 * and the Site Editor path is not derivable from a stylesheet alone).
	 *
	 * @return array<string, mixed>
	 */
	private function get_app_config(): array {
		return [
			'pageSlug'      => Constants::THEMES_PAGE_SLUG,
			'pageTitle'     => __( 'Themes', 'admin-redesign-exploration' ),
			'classicUrl'    => self::get_classic_url(),
			'adminUrl'      => admin_url(),
			'installUrl'    => admin_url( 'theme-install.php' ),
			'restBase'      => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_THEMES,
			'activeTheme'   => (string) get_stylesheet(),
			'updates'       => self::get_updates(),
			'themeUrls'     => self::get_theme_urls(),
			'statuses'      => self::get_status_elements(),
			'siteEditorUrl' => admin_url( 'site-editor.php' ),
			'capabilities'  => [
				'switch'    => current_user_can( self::CAPABILITY ),
				'update'    => current_user_can( 'update_themes' ),
				'delete'    => current_user_can( 'delete_themes' ),
				'customize' => current_user_can( 'customize' ),
				'install'   => current_user_can( 'install_themes' ),
			],
		];
	}

	/**
	 * Statuses a theme can be in, as DataViews filter elements.
	 *
	 * The same two values `/wp/v2/themes` reports in its own `status` property.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	public static function get_status_elements(): array {
		return [
			[
				'value' => 'active',
				'label' => __( 'Active', 'admin-redesign-exploration' ),
			],
			[
				'value' => 'inactive',
				'label' => __( 'Inactive', 'admin-redesign-exploration' ),
			],
		];
	}

	/**
	 * Available theme updates, from the `update_themes` site transient.
	 *
	 * `/wp/v2/themes` reports the installed version and nothing about a newer one, so this is the
	 * only source. Keys are stylesheets, which is exactly how the REST items identify themselves.
	 *
	 * @return array<string, array<string, string>>
	 */
	private static function get_updates(): array {
		$transient = get_site_transient( 'update_themes' );

		if ( ! is_object( $transient ) || ! is_array( $transient->response ?? null ) ) {
			return [];
		}

		$updates = [];

		foreach ( $transient->response as $stylesheet => $data ) {
			$new_version = is_array( $data ) ? (string) ( $data['new_version'] ?? '' ) : '';

			if ( '' === $new_version ) {
				continue;
			}

			$updates[ (string) $stylesheet ] = [
				'newVersion' => $new_version,
				'url'        => is_array( $data ) ? esc_url_raw( (string) ( $data['url'] ?? '' ) ) : '',
			];
		}

		return $updates;
	}

	/**
	 * Per-theme URLs the client cannot build.
	 *
	 * `customize` is `wp_customize_url()`, which puts a signed `return` argument on the URL, so
	 * closing the Customizer comes back to this screen rather than to the site's front page.
	 * `siteEditor` is only meaningful for a block theme, and only for the ACTIVE one — the Site
	 * Editor edits the active theme and has no way to be pointed at another, so it is absent for
	 * every other row rather than present and misleading.
	 *
	 * Themes the actor may not switch to (`is_allowed()` is false on multisite for a theme the
	 * network has not enabled) are omitted entirely: there is nothing useful to link to.
	 *
	 * @return array<string, array<string, string>>
	 */
	private static function get_theme_urls(): array {
		$urls   = [];
		$active = (string) get_stylesheet();

		foreach ( wp_get_themes() as $stylesheet => $theme ) {
			if ( ! $theme instanceof WP_Theme || ! $theme->is_allowed() ) {
				continue;
			}

			$stylesheet = (string) $stylesheet;
			$entry      = [
				'customize' => esc_url_raw( wp_customize_url( $stylesheet ) ),
			];

			if ( $stylesheet === $active && $theme->is_block_theme() ) {
				$entry['siteEditor'] = esc_url_raw( admin_url( 'site-editor.php' ) );
			}

			$urls[ $stylesheet ] = $entry;
		}

		return $urls;
	}

	/**
	 * Whether the build's page for this screen is loaded.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( 'admin_redesign_admin_redesign_themes_wp_admin_render_page' );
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
		return $is_ours || Constants::THEMES_PAGE_SLUG === $requested;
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
	 * Hand the app its configuration as `window.adminRedesignThemes`. Runs on the page's `_init`.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.adminRedesignThemes = ' . wp_json_encode( $this->get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-config' );
	}
}
