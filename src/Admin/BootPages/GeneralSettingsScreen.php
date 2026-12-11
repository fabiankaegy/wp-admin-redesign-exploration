<?php
/**
 * Settings → General as a boot page, rendered in place on `options-general.php`.
 *
 * Exploration spike. See docs/explorations/core-settings-screens.md for the reasoning.
 *
 * Two kinds of field live on this screen, and each keeps the save path it already has:
 *
 * - Core's own fields are a DataForm over the `root/site` entity, saved to `/wp/v2/settings`.
 *   Core exposes most of them already; this class registers the rest (`home`,
 *   `users_can_register`, `default_role`, `new_admin_email`, `gmt_offset`).
 * - Everything another plugin added with `add_settings_section()` / `add_settings_field()` is
 *   printed by PHP, exactly as the classic screen prints it, inside a form that posts to
 *   `options.php`. The app moves that markup into its own card, so plugin scripts that bound to
 *   it on `DOMContentLoaded` keep working. Saving submits that form natively: `options.php`
 *   runs every sanitize callback, `add_settings_error()` and `update_option_*` side effect,
 *   then redirects back here with `settings-updated=true`.
 *
 * The page is NOT a `?page=` screen with a redirect, unlike the list screens. It takes over the
 * request on `load-options-general.php`, after every other callback on that hook has run, and
 * prints itself between core's own admin header and footer. `$pagenow`, the screen id,
 * `admin_enqueue_scripts( 'options-general.php' )` and `admin_notices` are all what a plugin
 * written for the classic screen expects.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * GeneralSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class GeneralSettingsScreen implements ModuleInterface {

	use Module;

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = Constants::OPTIONS_GENERAL_PAGE_SLUG . '-wp-admin';

	/**
	 * The generated render function for this page.
	 *
	 * @var string
	 */
	private const RENDER_FUNCTION = 'admin_redesign_admin_redesign_options_general_wp_admin_render_page';

	/**
	 * Window global carrying the config payload.
	 *
	 * @var string
	 */
	public const CONFIG_VAR = 'adminRedesignGeneralSettings';

	/**
	 * Settings API page (and `option_page`) of the screen.
	 *
	 * @var string
	 */
	public const OPTION_PAGE = 'general';

	/**
	 * POST field that marks a submission as coming from the legacy-sections form.
	 *
	 * @var string
	 */
	public const LEGACY_MARKER = 'admin_redesign_legacy_sections';

	/**
	 * Id of the element holding the server-rendered legacy sections.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-legacy-settings';

	/**
	 * Options the DataForm owns. A legacy-form submission must never write these: `options.php`
	 * sets every allowed option that is missing from the POST to null.
	 *
	 * @var string[]
	 */
	private const CORE_OPTIONS = [
		'blogname',
		'blogdescription',
		'site_icon',
		'gmt_offset',
		'date_format',
		'time_format',
		'start_of_week',
		'timezone_string',
		'WPLANG',
		'new_admin_email',
		'admin_email',
		'siteurl',
		'home',
		'users_can_register',
		'default_role',
	];

	/**
	 * Whether this request is the one the page took over.
	 *
	 * @var bool
	 */
	private bool $is_taking_over = false;

	/**
	 * Can this module be registered?
	 *
	 * Outside the admin as well: the REST registrations have to exist on REST requests.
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
		if ( ! Settings::is_enabled( Constants::SCREEN_OPTIONS_GENERAL ) ) {
			return;
		}

		add_action( 'init', [ $this, 'register_rest_settings' ] );
		add_action( 'rest_api_init', [ $this, 'attach_admin_email_confirmation' ] );
		add_filter( 'allowed_options', [ $this, 'filter_allowed_options' ], PHP_INT_MAX );

		if ( ! is_admin() || ! self::is_boot_supported() ) {
			return;
		}

		add_action( 'load-options-general.php', [ $this, 'take_over' ], PHP_INT_MAX );
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ] );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'enqueue_config' ] );
	}

	/**
	 * Expose the General options core keeps out of `/wp/v2/settings`.
	 *
	 * Re-registering into the `general` group is what core does for the ones it exposes; the
	 * option names, groups and stored formats stay as they are. `admin_email` stays read-only in
	 * spirit: the form writes `new_admin_email`, which is what sends the confirmation link.
	 *
	 * @return void
	 */
	public function register_rest_settings(): void {
		$settings = [
			'new_admin_email' => [
				'type'         => 'string',
				'label'        => __( 'Administration Email Address', 'admin-redesign-exploration' ),
				'show_in_rest' => [ 'schema' => [ 'format' => 'email' ] ],
			],
			'gmt_offset'      => [
				'type'         => 'number',
				'label'        => __( 'UTC offset', 'admin-redesign-exploration' ),
				'show_in_rest' => true,
			],
		];

		// Single site only, as on the classic screen.
		if ( ! is_multisite() ) {
			$settings['home']               = [
				'type'         => 'string',
				'label'        => __( 'Site Address (URL)', 'admin-redesign-exploration' ),
				'show_in_rest' => [ 'schema' => [ 'format' => 'uri' ] ],
			];
			$settings['users_can_register'] = [
				'type'         => 'boolean',
				'label'        => __( 'Anyone can register', 'admin-redesign-exploration' ),
				'show_in_rest' => true,
			];
			$settings['default_role']       = [
				'type'         => 'string',
				'label'        => __( 'New User Default Role', 'admin-redesign-exploration' ),
				'show_in_rest' => [ 'schema' => [ 'enum' => array_keys( wp_roles()->get_names() ) ] ],
			];
		}

		foreach ( $settings as $option => $args ) {
			register_setting( self::OPTION_PAGE, $option, $args );
		}
	}

	/**
	 * Send the "confirm your new admin email" message for REST writes too.
	 *
	 * Core attaches `update_option_new_admin_email()` in `wp-admin/includes/admin-filters.php`,
	 * which a REST request never loads, so without this a REST write would store the pending
	 * address and mail nobody.
	 *
	 * @return void
	 */
	public function attach_admin_email_confirmation(): void {
		if ( ! function_exists( 'update_option_new_admin_email' ) ) {
			require_once ABSPATH . 'wp-admin/includes/misc.php';
		}

		foreach ( [ 'add_option_new_admin_email', 'update_option_new_admin_email' ] as $hook ) {
			if ( ! has_action( $hook, 'update_option_new_admin_email' ) ) {
				add_action( $hook, 'update_option_new_admin_email', 10, 2 );
			}
		}
	}

	/**
	 * Keep a legacy-form submission away from the options the DataForm owns.
	 *
	 * Runs last, so options other plugins add to the `general` group by `register_setting()` or
	 * by this same filter are all still allowed. Only a POST carrying the marker is narrowed;
	 * the classic screen's own form keeps the full list.
	 *
	 * @param array<string, string[]> $allowed_options Options allowed per option page.
	 *
	 * @return array<string, string[]>
	 */
	public function filter_allowed_options( $allowed_options ) {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- options.php verifies the nonce itself; this only narrows what it may write.
		if ( ! isset( $_POST[ self::LEGACY_MARKER ], $_POST['option_page'] ) || self::OPTION_PAGE !== $_POST['option_page'] ) {
			return $allowed_options;
		}

		$allowed_options[ self::OPTION_PAGE ] = array_values(
			array_diff( (array) ( $allowed_options[ self::OPTION_PAGE ] ?? [] ), self::CORE_OPTIONS )
		);

		return $allowed_options;
	}

	/**
	 * Print the boot page in place of the classic General screen, then stop.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( ! $this->should_take_over() ) {
			return;
		}

		global $title, $parent_file, $submenu_file;

		// phpcs:disable WordPress.WP.GlobalVariablesOverride.Prohibited -- what options-general.php itself sets before the header.
		$title        = __( 'General Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		$parent_file  = 'options-general.php';
		$submenu_file = 'options-general.php';
		// phpcs:enable WordPress.WP.GlobalVariablesOverride.Prohibited

		$this->is_taking_over = true;

		require_once ABSPATH . 'wp-admin/admin-header.php';

		/*
		 * common.js moves admin notices after `.wp-header-end`, or else after the first
		 * `.wrap h1` — which is the page's hidden no-JavaScript fallback. Give it the marker so
		 * notices stay where the app can find and adopt them.
		 */
		echo '<hr class="wp-header-end" hidden />';

		$this->render_legacy_sections();
		call_user_func( self::RENDER_FUNCTION );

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
	private function should_take_over(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		if ( isset( $_GET['classic'] ) && '1' === sanitize_key( wp_unslash( $_GET['classic'] ) ) ) {
			return false;
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		if ( isset( $_SERVER['REQUEST_METHOD'] ) && 'GET' !== strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) ) {
			return false;
		}

		return current_user_can( 'manage_options' );
	}

	/**
	 * Print what other plugins added to this screen, in the page's own section layout.
	 *
	 * A Settings API section already is what the admin-redesign settings pattern calls a
	 * section: a title, a description (its callback), and fields. So each one is printed as a
	 * two-column section like the form's own: title and description on the left, the fields
	 * on the right. Fields in core's `default` slot, which the classic screen puts inside its
	 * own table, get a section of their own first. Otherwise the output is what
	 * `do_settings_sections()` prints, `before_section` / `after_section` wrappers included,
	 * and it all stays one `<form>` posted to `options.php`. Hidden until the app moves it in.
	 *
	 * @return void
	 */
	private function render_legacy_sections(): void {
		if ( ! self::has_legacy_sections() ) {
			return;
		}

		global $wp_settings_sections, $wp_settings_fields;

		$page = self::OPTION_PAGE;
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<form method="post" action="options.php" novalidate="novalidate">
				<?php settings_fields( $page ); ?>
				<input type="hidden" name="<?php echo esc_attr( self::LEGACY_MARKER ); ?>" value="1" />
				<?php
				if ( ! empty( $wp_settings_fields[ $page ]['default'] ) ) {
					ob_start();
					?>
					<table class="form-table" role="presentation">
						<?php do_settings_fields( $page, 'default' ); ?>
					</table>
					<?php
					$this->render_legacy_section(
						__( 'More settings', 'admin-redesign-exploration' ),
						'<p>' . esc_html__( 'Added to this screen by your plugins.', 'admin-redesign-exploration' ) . '</p>',
						(string) ob_get_clean()
					);
				}

				foreach ( (array) ( $wp_settings_sections[ $page ] ?? [] ) as $section ) {
					if ( ! empty( $section['before_section'] ) ) {
						if ( ! empty( $section['section_class'] ) ) {
							echo wp_kses_post( sprintf( $section['before_section'], esc_attr( $section['section_class'] ) ) );
						} else {
							echo wp_kses_post( $section['before_section'] );
						}
					}

					ob_start();
					if ( $section['callback'] ) {
						call_user_func( $section['callback'], $section );
					}
					$intro = (string) ob_get_clean();

					ob_start();
					if ( isset( $wp_settings_fields[ $page ][ $section['id'] ] ) ) {
						?>
						<table class="form-table" role="presentation">
							<?php do_settings_fields( $page, $section['id'] ); ?>
						</table>
						<?php
					}
					$fields = (string) ob_get_clean();

					/*
					 * A section callback is meant to print an introduction, but some print
					 * controls too (a whole table of radios is common on Permalinks). Those
					 * belong with the fields, not in the description column.
					 */
					if ( preg_match( '/<(input|select|textarea|table|button)\b/i', $intro ) ) {
						$fields = $intro . $fields;
						$intro  = '';
					}

					$this->render_legacy_section( (string) $section['title'], $intro, $fields );

					if ( ! empty( $section['after_section'] ) ) {
						echo wp_kses_post( $section['after_section'] );
					}
				}
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * One plugin section: title and introduction on the left, fields on the right.
	 *
	 * Both are the plugin's own output, printed as the classic screen prints it: the Settings
	 * API echoes section titles and callback output unescaped, and so does this.
	 *
	 * @param string $title  Section title, as the plugin registered it (may contain markup).
	 * @param string $intro  Printed output of the section callback, when it is only text.
	 * @param string $fields Printed fields.
	 *
	 * @return void
	 */
	private function render_legacy_section( string $title, string $intro, string $fields ): void {
		?>
		<section class="admin-redesign-settings-section admin-redesign-legacy-section">
			<div class="admin-redesign-settings-section__intro">
				<?php if ( '' !== $title ) : ?>
					<h2 class="admin-redesign-settings-section__title"><?php echo $title; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the Settings API prints titles as registered. ?></h2>
				<?php endif; ?>
				<?php if ( '' !== trim( $intro ) ) : ?>
					<div class="admin-redesign-settings-section__description"><?php echo $intro; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own callback output. ?></div>
				<?php endif; ?>
			</div>
			<div class="admin-redesign-settings-section__fields">
				<?php echo $fields; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own field callbacks' output. ?>
			</div>
		</section>
		<?php
	}

	/**
	 * Whether any plugin added a section or field to the General screen.
	 *
	 * @return bool
	 */
	private static function has_legacy_sections(): bool {
		global $wp_settings_sections, $wp_settings_fields;

		return ! empty( $wp_settings_sections[ self::OPTION_PAGE ] ) || ! empty( $wp_settings_fields[ self::OPTION_PAGE ] );
	}

	/**
	 * Admin URL of the classic screen.
	 *
	 * @return string
	 */
	public static function get_classic_url(): string {
		return admin_url( 'options-general.php?classic=1' );
	}

	/**
	 * Whether the build's page for this screen is loaded.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( self::RENDER_FUNCTION );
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
	 * Hand the app its configuration. Runs on the page's `_init`.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.' . self::CONFIG_VAR . ' = ' . wp_json_encode( $this->get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-config' );
	}

	/**
	 * The choices and locks the form needs, which `/wp/v2/settings` cannot describe.
	 *
	 * @return array<string, mixed>
	 */
	private function get_app_config(): array {
		$admin_email   = (string) get_option( 'admin_email' );
		$pending_email = (string) get_option( 'new_admin_email' );

		return [
			'classicUrl'        => self::get_classic_url(),
			'isMultisite'       => is_multisite(),
			'legacyElementId'   => self::LEGACY_ELEMENT_ID,
			'hasLegacySections' => self::has_legacy_sections(),
			'locks'             => [
				'url'  => defined( 'WP_SITEURL' ),
				'home' => defined( 'WP_HOME' ),
			],
			'pendingAdminEmail' => ( '' !== $pending_email && $pending_email !== $admin_email ) ? $pending_email : '',
			'settingsErrors'    => self::get_settings_error_payload(),
			'roles'             => self::get_role_elements(),
			'languages'         => self::get_language_elements(),
			'timezones'         => self::get_timezone_elements(),
			'dateFormats'       => self::get_format_elements( 'date_formats', [ __( 'F j, Y' ), 'Y-m-d', 'm/d/Y', 'd/m/Y' ] ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own default format.
			'timeFormats'       => self::get_format_elements( 'time_formats', [ __( 'g:i a' ), 'g:i A', 'H:i' ] ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own default format.
			'weekdays'          => self::get_weekday_elements(),
		];
	}

	/**
	 * The errors `options.php` collected on the last save, so the app can put each one under
	 * the field it is about.
	 *
	 * `get_settings_errors()` also merges them into the global list, so core's own
	 * `settings_errors()` call later in the page still prints them as notices; the app removes
	 * the ones it shows inline.
	 *
	 * @return array<int, array{setting: string, code: string, message: string, type: string}>
	 */
	private static function get_settings_error_payload(): array {
		$errors = [];

		foreach ( get_settings_errors() as $error ) {
			$errors[] = [
				'setting' => (string) ( $error['setting'] ?? '' ),
				'code'    => (string) ( $error['code'] ?? '' ),
				'message' => wp_strip_all_tags( (string) ( $error['message'] ?? '' ) ),
				'type'    => (string) ( $error['type'] ?? 'error' ),
			];
		}

		return $errors;
	}

	/**
	 * Roles a new user can get, as the classic select lists them.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	private static function get_role_elements(): array {
		if ( ! function_exists( 'get_editable_roles' ) ) {
			require_once ABSPATH . 'wp-admin/includes/user.php';
		}

		$elements = [];

		foreach ( get_editable_roles() as $role => $details ) {
			$elements[] = [
				'value' => (string) $role,
				'label' => translate_user_role( (string) $details['name'] ),
			];
		}

		return $elements;
	}

	/**
	 * Installed languages. Installing a new one, which the classic screen can do on save, is
	 * left to the classic screen.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	private static function get_language_elements(): array {
		if ( ! function_exists( 'wp_get_available_translations' ) ) {
			require_once ABSPATH . 'wp-admin/includes/translation-install.php';
		}

		$translations = wp_get_available_translations();
		$elements     = [
			[
				'value' => 'en_US',
				'label' => 'English (United States)',
			],
		];

		foreach ( get_available_languages() as $locale ) {
			$elements[] = [
				'value' => (string) $locale,
				'label' => (string) ( $translations[ $locale ]['native_name'] ?? $locale ),
			];
		}

		return $elements;
	}

	/**
	 * Named timezones, then fixed UTC offsets: the two halves of the classic select.
	 *
	 * Offsets use the classic screen's own `UTC+5.5` values; the app splits them into
	 * `gmt_offset` and an empty `timezone_string`, which is what `options.php` does.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	private static function get_timezone_elements(): array {
		$elements = [];

		foreach ( timezone_identifiers_list() as $zone ) {
			$elements[] = [
				'value' => $zone,
				'label' => str_replace( [ '_', '/' ], [ ' ', ' – ' ], $zone ),
			];
		}

		$offsets = [ -12, -11.5, -11, -10.5, -10, -9.5, -9, -8.5, -8, -7.5, -7, -6.5, -6, -5.5, -5, -4.5, -4, -3.5, -3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 5.75, 6, 6.5, 7, 7.5, 8, 8.5, 8.75, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.75, 13, 13.75, 14 ];

		foreach ( $offsets as $offset ) {
			$value      = 'UTC' . ( $offset >= 0 ? '+' : '' ) . $offset;
			$elements[] = [
				'value' => $value,
				'label' => str_replace( [ '.25', '.5', '.75' ], [ ':15', ':30', ':45' ], $value ),
			];
		}

		return $elements;
	}

	/**
	 * Preset formats with a rendered preview, as the classic radio list shows them.
	 *
	 * @param string   $hook     `date_formats` or `time_formats`.
	 * @param string[] $defaults Core's own defaults for that filter.
	 *
	 * @return array<int, array{value: string, label: string, description: string}>
	 */
	private static function get_format_elements( string $hook, array $defaults ): array {
		$elements = [];

		foreach ( array_unique( (array) apply_filters( $hook, $defaults ) ) as $format ) { // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.DynamicHooknameFound -- core's own filter.
			$elements[] = [
				'value'       => (string) $format,
				'label'       => date_i18n( (string) $format ),
				'description' => (string) $format,
			];
		}

		return $elements;
	}

	/**
	 * Weekdays for "Week Starts On".
	 *
	 * @return array<int, array{value: int, label: string}>
	 */
	private static function get_weekday_elements(): array {
		global $wp_locale;

		$elements = [];

		for ( $day = 0; $day <= 6; $day++ ) {
			$elements[] = [
				'value' => $day,
				'label' => (string) $wp_locale->get_weekday( $day ),
			];
		}

		return $elements;
	}
}
