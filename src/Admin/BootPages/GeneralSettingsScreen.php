<?php
/**
 * Settings → General as a boot page, rendered in place on `options-general.php`.
 *
 * The shared machinery (taking over the request, plugin sections, saving, errors) is in
 * `AbstractCoreSettingsScreen`. General has its own boot page rather than the generic one,
 * because a few of its fields need more than a declared field can say: the admin email writes
 * `new_admin_email` (which mails a confirmation), the timezone select holds named zones and
 * UTC offsets that map onto two options, and the date and time formats preview themselves.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * GeneralSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class GeneralSettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Options the DataForm owns. A plugin-form submission must never write these.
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
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'general';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-general.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_GENERAL;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'General Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * General's own boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return Constants::OPTIONS_GENERAL_PAGE_SLUG;
	}

	/**
	 * Window global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignGeneralSettings';
	}

	/**
	 * Options the DataForm owns.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return self::CORE_OPTIONS;
	}

	/**
	 * The General options core keeps out of `/wp/v2/settings`.
	 *
	 * `admin_email` stays read-only in spirit: the form writes `new_admin_email`, which is what
	 * sends the confirmation link.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	protected function get_rest_settings(): array {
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
			$settings['users_can_register'] = self::rest_boolean( __( 'Anyone can register', 'admin-redesign-exploration' ) );
			$settings['default_role']       = self::rest_string( __( 'New User Default Role', 'admin-redesign-exploration' ), array_keys( wp_roles()->get_names() ) );
		}

		return $settings;
	}

	/**
	 * Send the admin email confirmation on REST writes too.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		parent::register_extra();
		add_action( 'rest_api_init', [ $this, 'attach_admin_email_confirmation' ] );
	}

	/**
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
	 * The config, plus what the Site Icon picker needs.
	 *
	 * The picker is the boot Media Library in a modal, so it reads the library's own
	 * `window.adminRedesignMedia`: the kinds of file, the upload limits and the registered fields.
	 * Only for users who can use the picker (see `can_pick_site_icon()`).
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		parent::enqueue_config();

		if ( ! $this->is_taking_over || ! self::can_pick_site_icon() ) {
			return;
		}

		wp_add_inline_script(
			$this->handle() . '-config',
			'window.' . MediaScreen::CONFIG_VAR . ' = ' . wp_json_encode( MediaScreen::get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
	}

	/**
	 * Can the current user choose the Site Icon here?
	 *
	 * Core's Site Icon asks only for `upload_files`. The picker also reads the attachment fields
	 * from core's `/wp/v2/entity-fields`, which asks for the attachment type's `edit_posts`; a user
	 * without it would open a picker that can only say it is not allowed to load.
	 *
	 * @return bool
	 */
	private static function can_pick_site_icon(): bool {
		$attachment = get_post_type_object( 'attachment' );

		return current_user_can( MediaScreen::CAPABILITY )
			&& null !== $attachment
			&& current_user_can( $attachment->cap->edit_posts );
	}

	/**
	 * The Site Icon as the control first shows it. The value itself comes from `/wp/v2/settings`;
	 * this only spares the form a media request for the preview. The preview is 64px, so it asks
	 * for the nearest size to 150px (the thumbnail) rather than the 512px icon.
	 *
	 * @return array{canEdit: bool, size: int, url: string}
	 */
	private static function get_site_icon_config(): array {
		return [
			'canEdit' => self::can_pick_site_icon(),
			'size'    => 512,
			'url'     => (string) get_site_icon_url( 150 ),
		];
	}

	/**
	 * The choices and locks the form needs, which `/wp/v2/settings` cannot describe.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$admin_email   = (string) get_option( 'admin_email' );
		$pending_email = (string) get_option( 'new_admin_email' );

		return [
			'siteIcon'          => self::get_site_icon_config(),
			'locks'             => [
				'url'  => defined( 'WP_SITEURL' ),
				'home' => defined( 'WP_HOME' ),
			],
			'pendingAdminEmail' => ( '' !== $pending_email && $pending_email !== $admin_email ) ? $pending_email : '',
			'roles'             => self::get_role_elements(),
			'languages'         => self::get_language_elements(),
			'timezones'         => self::get_timezone_elements(),
			'dateFormats'       => self::get_format_elements( 'date_formats', [ __( 'F j, Y' ), 'Y-m-d', 'm/d/Y', 'd/m/Y' ] ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own default format.
			'timeFormats'       => self::get_format_elements( 'time_formats', [ __( 'g:i a' ), 'g:i A', 'H:i' ] ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own default format.
			'weekdays'          => self::get_weekday_elements(),
		];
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
