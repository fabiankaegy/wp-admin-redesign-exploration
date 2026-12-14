<?php
/**
 * Dashboard → Updates as a boot page, rendered in place on `update-core.php`.
 *
 * The main view only: what can be updated (WordPress, plugins, themes, translations), when
 * updates were last checked, and the automatic update setting. Every update itself is core's:
 * each button submits the same form, with the same fields and nonce, that the classic screen
 * posts to `update-core.php?action=do-*-upgrade`. Core's progress screen, maintenance mode and
 * its filesystem credentials form (FTP) are untouched. So are the automatic update switch and
 * "Check again", which are links to core's own handlers.
 *
 * The functions that draw the classic screen live in `update-core.php` itself, which has not
 * run yet when this page takes over, so the data comes from the public update API
 * (`get_core_updates()`, `get_plugin_updates()`, `get_theme_updates()`,
 * `wp_get_translation_update_data()`) with the classic screen's wording. What plugins print on
 * `core_upgrade_preamble` and `after_core_auto_updates_settings` follows in sections.
 *
 * Not on multisite: there the site admin's Updates screen sends people to the network admin.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Automatic_Updater;
use WP_Theme;

/**
 * UpdatesScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class UpdatesScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding the server-rendered plugin output.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-updates-legacy';

	/**
	 * Id of the element holding what plugins print after the automatic update setting.
	 *
	 * @var string
	 */
	public const AUTO_UPDATES_ELEMENT_ID = 'admin-redesign-updates-auto';

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'update-core.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_UPDATES;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'WordPress Updates' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-updates';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignUpdates';
	}

	/**
	 * Under Dashboard.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'index.php';
	}

	/**
	 * Single sites only; a network has its own Updates screen.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ! is_multisite();
	}

	/**
	 * Any one of the update capabilities, as the classic screen asks.
	 *
	 * @return bool
	 */
	protected function user_can_view(): bool {
		return current_user_can( 'update_core' ) || current_user_can( 'update_plugins' ) || current_user_can( 'update_themes' ) || current_user_can( 'update_languages' );
	}

	/**
	 * Mark core's update progress (`do-core-upgrade`, `do-plugin-upgrade` and the rest) on
	 * `body`, so `classic-chrome.css` can draw it like the boot pages around it.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_filter(
			'admin_body_class',
			static function ( string $classes ): string {
				// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
				$action = isset( $_GET['action'] ) ? sanitize_key( wp_unslash( $_GET['action'] ) ) : '';

				return 'update-core.php' === ( $GLOBALS['pagenow'] ?? '' ) && str_starts_with( $action, 'do-' )
					? $classes . ' admin-redesign-update-progress'
					: $classes;
			}
		);
	}

	/**
	 * The listing only; every `action` is core's.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$action = isset( $_GET['action'] ) ? sanitize_key( wp_unslash( $_GET['action'] ) ) : 'upgrade-core';

		return 'upgrade-core' === $action;
	}

	/**
	 * Check for a new WordPress version first, as the classic screen does ("Check again" forces
	 * it). Plugins and themes are checked on `load-update-core.php` by core itself.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( $this->should_take_over() ) {
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- the classic link carries no nonce either.
			wp_version_check( [], ! empty( $_GET['force-check'] ) );
		}

		parent::take_over();
	}

	/**
	 * What plugins print around the classic listing.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		ob_start();
		/** This action is documented in wp-admin/update-core.php */
		do_action( 'core_upgrade_preamble' );
		$preamble = (string) ob_get_clean();

		if ( '' !== trim( $preamble ) ) {
			?>
			<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
				<?php LegacySection::render_split( $preamble, __( 'More updates', 'admin-redesign-exploration' ) ); ?>
			</div>
			<?php
		}

		if ( current_user_can( 'update_core' ) && has_action( 'after_core_auto_updates_settings' ) ) {
			ob_start();
			/** This action is documented in wp-admin/update-core.php */
			do_action( 'after_core_auto_updates_settings', $this->get_auto_update_settings()['settings'] );
			$after = (string) ob_get_clean();

			if ( '' !== trim( $after ) ) {
				printf( '<div id="%s" class="admin-redesign-legacy-settings" hidden>%s</div>', esc_attr( self::AUTO_UPDATES_ELEMENT_ID ), $after ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- plugin output, printed as the classic screen prints it.
			}
		}
	}

	/**
	 * The automatic update setting for WordPress itself, worked out as the classic screen does.
	 *
	 * @return array{settings: array<string, bool>, status: string, toggle: array<string, string>|null}
	 */
	private function get_auto_update_settings(): array {
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

		$updater = new WP_Automatic_Updater();

		$upgrade_dev   = 'enabled' === get_site_option( 'auto_update_core_dev', 'enabled' );
		$upgrade_minor = 'enabled' === get_site_option( 'auto_update_core_minor', 'enabled' );
		$upgrade_major = 'enabled' === get_site_option( 'auto_update_core_major', 'unset' );
		$can_set       = true;

		if ( defined( 'WP_AUTO_UPDATE_CORE' ) ) {
			if ( false === WP_AUTO_UPDATE_CORE ) {
				$upgrade_dev   = false;
				$upgrade_minor = false;
				$upgrade_major = false;
			} elseif ( true === WP_AUTO_UPDATE_CORE || in_array( WP_AUTO_UPDATE_CORE, [ 'beta', 'rc', 'development', 'branch-development' ], true ) ) {
				$upgrade_dev   = true;
				$upgrade_minor = true;
				$upgrade_major = true;
			} elseif ( 'minor' === WP_AUTO_UPDATE_CORE ) {
				$upgrade_dev   = false;
				$upgrade_minor = true;
				$upgrade_major = false;
			}

			$can_set = false;
		}

		if ( $updater->is_disabled() ) {
			$upgrade_dev   = false;
			$upgrade_minor = false;
			$upgrade_major = false;
			$can_set       = false;
		}

		if ( has_filter( 'allow_major_auto_core_updates' ) ) {
			$can_set = false;
		}

		// phpcs:disable WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own filters.
		/** This filter is documented in wp-admin/includes/class-core-upgrader.php */
		$upgrade_dev = apply_filters( 'allow_dev_auto_core_updates', $upgrade_dev );
		/** This filter is documented in wp-admin/includes/class-core-upgrader.php */
		$upgrade_minor = apply_filters( 'allow_minor_auto_core_updates', $upgrade_minor );
		/** This filter is documented in wp-admin/includes/class-core-upgrader.php */
		$upgrade_major = apply_filters( 'allow_major_auto_core_updates', $upgrade_major );
		// phpcs:enable WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

		$action_url = self_admin_url( 'update-core.php?action=core-major-auto-updates-settings' );
		$toggle     = null;

		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		if ( $updater->is_vcs_checkout( ABSPATH ) ) {
			$status = __( 'This site appears to be under version control. Automatic updates are disabled.' );
		} elseif ( $upgrade_major ) {
			$status = __( 'This site is automatically kept up to date with each new version of WordPress.' );
			if ( $can_set ) {
				$toggle = [
					'label' => __( 'Switch to automatic updates for maintenance and security releases only.' ),
					'url'   => wp_nonce_url( add_query_arg( 'value', 'disable', $action_url ), 'core-major-auto-updates-nonce' ),
				];
			}
		} elseif ( $upgrade_minor ) {
			$status = __( 'This site is automatically kept up to date with maintenance and security releases of WordPress only.' );
			if ( $can_set ) {
				$toggle = [
					'label' => __( 'Enable automatic updates for all new versions of WordPress.' ),
					'url'   => wp_nonce_url( add_query_arg( 'value', 'enable', $action_url ), 'core-major-auto-updates-nonce' ),
				];
			}
		} else {
			$status = __( 'This site will not receive automatic updates for new versions of WordPress.' );
		}
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		return [
			'settings' => [
				'dev'   => (bool) $upgrade_dev,
				'minor' => (bool) $upgrade_minor,
				'major' => (bool) $upgrade_major,
			],
			'status'   => $status,
			'toggle'   => $toggle,
		];
	}

	/**
	 * One offered WordPress version, as the classic screen's `list_core_update()` describes it.
	 *
	 * @param object $update     An item from `get_core_updates()`.
	 * @param bool   $is_first   Whether it is the first offer (its button is the primary one).
	 *
	 * @return array<string, mixed>
	 */
	private static function prepare_core_update( object $update, bool $is_first ): array {
		global $wp_local_package, $wpdb;

		$wp_version     = wp_get_wp_version();
		$locale         = get_locale();
		$version_string = sprintf( '%s&ndash;%s', $update->current, $locale );

		if ( 'en_US' === $update->locale && 'en_US' === $locale ) {
			$version_string = $update->current;
		} elseif ( 'en_US' === $update->locale && ! empty( $update->packages->partial ) && $wp_version === $update->partial_version ) {
			$updates = get_core_updates();
			if ( $updates && 1 === count( $updates ) ) {
				$version_string = $update->current;
			}
		} elseif ( 'en_US' === $update->locale && 'en_US' !== $locale ) {
			$version_string = sprintf( '%s&ndash;%s', $update->current, $update->locale );
		}

		$version_string = html_entity_decode( $version_string, ENT_QUOTES, 'UTF-8' );
		$is_current     = ! isset( $update->response ) || 'latest' === $update->response;
		$action         = 'do-core-upgrade';
		$message        = '';
		$show_buttons   = true;

		// phpcs:disable WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment -- core's own strings.
		if ( preg_match( '/-\w+-\d+/', $update->current ) ) {
			preg_match( '/^\d+.\d+/', $update->current, $update_major );
			/* translators: %s: WordPress version. */
			$label = sprintf( __( 'Update to latest %s nightly' ), $update_major[0] );
		} else {
			/* translators: %s: WordPress version. */
			$label = sprintf( __( 'Update to version %s' ), $version_string );
		}

		if ( 'development' === $update->response ) {
			$message = __( 'You can update to the latest nightly build manually:' );
		} elseif ( $is_current ) {
			/* translators: %s: WordPress version. */
			$label  = sprintf( __( 'Re-install version %s' ), $version_string );
			$action = 'do-core-reinstall';
		} else {
			$php_compat    = version_compare( PHP_VERSION, $update->php_version, '>=' );
			$mysql_version = $wpdb->db_version();
			$mysql_compat  = ( file_exists( WP_CONTENT_DIR . '/db.php' ) && empty( $wpdb->is_mysql ) ) || version_compare( $mysql_version, $update->mysql_version, '>=' );
			/* translators: %s: WordPress version. */
			$version_url = sprintf( esc_url( __( 'https://wordpress.org/documentation/wordpress-version/version-%s/' ) ), sanitize_title( $update->current ) );
			/* translators: %s: URL to Update PHP page. */
			$php_message = ' ' . sprintf( __( '<a href="%s">Learn more about updating PHP</a>.' ), esc_url( wp_get_update_php_url() ) );

			if ( ! $mysql_compat && ! $php_compat ) {
				/* translators: 1: URL to WordPress release notes, 2: WordPress version number, 3: Minimum required PHP version number, 4: Minimum required MySQL version number, 5: Current PHP version number, 6: Current MySQL version number. */
				$message = sprintf( __( 'You cannot update because <a href="%1$s">WordPress %2$s</a> requires PHP version %3$s or higher and MySQL version %4$s or higher. You are running PHP version %5$s and MySQL version %6$s.' ), $version_url, $update->current, $update->php_version, $update->mysql_version, PHP_VERSION, $mysql_version ) . $php_message;
			} elseif ( ! $php_compat ) {
				/* translators: 1: URL to WordPress release notes, 2: WordPress version number, 3: Minimum required PHP version number, 4: Current PHP version number. */
				$message = sprintf( __( 'You cannot update because <a href="%1$s">WordPress %2$s</a> requires PHP version %3$s or higher. You are running version %4$s.' ), $version_url, $update->current, $update->php_version, PHP_VERSION ) . $php_message;
			} elseif ( ! $mysql_compat ) {
				/* translators: 1: URL to WordPress release notes, 2: WordPress version number, 3: Minimum required MySQL version number, 4: Current MySQL version number. */
				$message = sprintf( __( 'You cannot update because <a href="%1$s">WordPress %2$s</a> requires MySQL version %3$s or higher. You are running version %4$s.' ), $version_url, $update->current, $update->mysql_version, $mysql_version );
			} else {
				/* translators: 1: Installed WordPress version number, 2: URL to WordPress release notes, 3: New WordPress version number, including locale if necessary. */
				$message = sprintf( __( 'You can update from WordPress %1$s to <a href="%2$s">WordPress %3$s</a> manually:' ), $wp_version, $version_url, $version_string );
			}

			$show_buttons = $mysql_compat && $php_compat;
		}

		$hint = '';
		if ( 'en_US' !== $update->locale && ( ! isset( $wp_local_package ) || $wp_local_package !== $update->locale ) ) {
			$hint = __( 'This localized version contains both the translation and various other localization fixes.' );
		} elseif ( 'en_US' === $update->locale && 'en_US' !== $locale && ( empty( $update->packages->partial ) && $wp_version === $update->partial_version ) ) {
			/* translators: %s: WordPress version. */
			$hint = sprintf( __( 'You are about to install WordPress %s <strong>in English (US)</strong>. There is a chance this update will break your translation. You may prefer to wait for the localized version to be released.' ), 'development' !== $update->response ? $update->current : '' );
		}
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment

		return [
			'version'     => (string) $update->current,
			'locale'      => (string) $update->locale,
			'label'       => $label,
			'action'      => self_admin_url( 'update-core.php?action=' . $action ),
			'isCurrent'   => $is_current,
			'isPrimary'   => $is_first && ! $is_current,
			'message'     => wp_kses_post( $message ),
			'hint'        => wp_kses_post( $hint ),
			'showButtons' => $show_buttons,
			'canDismiss'  => 'en_US' !== $update->locale,
			'isDismissed' => ! empty( $update->dismissed ),
		];
	}

	/**
	 * WordPress itself.
	 *
	 * @return array<string, mixed>
	 */
	private function get_core(): array {
		require ABSPATH . WPINC . '/version.php'; // An unmodified `$wp_version`, as core_upgrade_preamble() reads it.

		$updates   = (array) get_core_updates();
		$dismissed = (array) get_core_updates(
			[
				'dismissed' => true,
				'available' => false,
			]
		);

		$state = 'latest';
		if ( isset( $updates[0]->version ) && version_compare( $updates[0]->version, $wp_version, '>' ) ) { // @phpstan-ignore-line -- set by version.php.
			$state = 'available';
		} elseif ( preg_match( '/alpha|beta|RC/', $wp_version ) ) {
			$state = 'development';
		}

		$offers = [];
		foreach ( array_values( $updates ) as $index => $update ) {
			$offers[] = self::prepare_core_update( $update, 0 === $index );
		}

		$auto = $this->get_auto_update_settings();

		return [
			'state'        => $state,
			'version'      => $wp_version,
			'updates'      => $offers,
			'dismissed'    => array_map( static fn( $update ) => self::prepare_core_update( $update, false ), array_values( $dismissed ) ),
			'maintenance'  => $updates && ( count( $updates ) > 1 || 'latest' !== $updates[0]->response ),
			'aboutUrl'     => self_admin_url( 'about.php' ),
			'autoStatus'   => $auto['status'],
			'autoToggle'   => $auto['toggle'],
			'autoMessage'  => $auto['settings']['major'] && 'available' === $state ? wp_kses_post( wp_get_auto_update_message() ) : '',
			'backupNotice' => wp_kses_post(
				sprintf(
					/* translators: 1: Documentation on WordPress backups, 2: Documentation on updating WordPress. */
					__( '<strong>Important:</strong> Before updating, please <a href="%1$s">back up your database and files</a>. For help with updates, visit the <a href="%2$s">Updating WordPress</a> documentation page.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
					__( 'https://developer.wordpress.org/advanced-administration/security/backup/' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
					__( 'https://wordpress.org/documentation/article/updating-wordpress/' ) // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				)
			),
		];
	}

	/**
	 * Compatibility lines for a plugin's update, as the classic list words them.
	 *
	 * @param object       $update              The update record.
	 * @param string       $cur_wp_version      Running WordPress version, without suffix.
	 * @param string|false $core_update_version An available WordPress version, if any.
	 *
	 * @return string[]
	 */
	private static function plugin_compat( object $update, string $cur_wp_version, $core_update_version ): array {
		$lines = [];

		foreach ( array_filter( [ $cur_wp_version, $core_update_version ] ) as $version ) {
			$lines[] = isset( $update->tested ) && version_compare( $update->tested, $version, '>=' )
				/* translators: %s: WordPress version. */
				? sprintf( __( 'Compatibility with WordPress %s: Yes (according to its author)' ), $version ) // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				/* translators: %s: WordPress version. */
				: sprintf( __( 'Compatibility with WordPress %s: Not tested' ), $version ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		return $lines;
	}

	/**
	 * Plugins with updates.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_plugins(): array {
		require_once ABSPATH . 'wp-admin/includes/plugin-install.php';

		$cur_wp_version = (string) preg_replace( '/-.*$/', '', wp_get_wp_version() );
		$core_updates   = get_core_updates();

		$core_update_version = false;
		if ( isset( $core_updates[0]->response ) && ! in_array( $core_updates[0]->response, [ 'latest', 'development' ], true ) && ! version_compare( $core_updates[0]->current, $cur_wp_version, '=' ) ) {
			$core_update_version = $core_updates[0]->current;
		}

		$auto_updates = wp_is_auto_update_enabled_for_type( 'plugin' ) ? (array) get_site_option( 'auto_update_plugins', [] ) : [];
		$out          = [];

		foreach ( (array) get_plugin_updates() as $file => $data ) {
			$data   = (object) _get_plugin_data_markup_translate( $file, (array) $data, false, true );
			$update = $data->update;

			$icon = '';
			foreach ( [ 'svg', '2x', '1x', 'default' ] as $size ) {
				if ( ! empty( $update->icons[ $size ] ) ) {
					$icon = $update->icons[ $size ];
					break;
				}
			}

			$compatible_php = is_php_version_compatible( $update->requires_php ?? null );

			$out[] = [
				'id'            => (string) $file,
				'name'          => wp_strip_all_tags( (string) $data->Name ),
				'version'       => (string) $data->Version,
				'newVersion'    => (string) $update->new_version,
				'icon'          => $icon,
				'compat'        => self::plugin_compat( $update, $cur_wp_version, $core_update_version ),
				'blocked'       => $compatible_php ? '' : __( 'This update does not work with your version of PHP.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				'notice'        => isset( $update->upgrade_notice ) ? wp_strip_all_tags( (string) $update->upgrade_notice ) : '',
				'detailsUrl'    => isset( $update->slug ) ? self_admin_url( 'plugin-install.php?tab=plugin-information&plugin=' . rawurlencode( (string) $update->slug ) . '&section=changelog' ) : '',
				'autoUpdate'    => in_array( $file, $auto_updates, true ),
			];
		}

		return $out;
	}

	/**
	 * Themes with updates.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_themes(): array {
		$auto_updates = wp_is_auto_update_enabled_for_type( 'theme' ) ? (array) get_site_option( 'auto_update_themes', [] ) : [];
		$out          = [];

		/**
		 * Theme with update.
		 *
		 * @var WP_Theme $theme
		 */
		foreach ( (array) get_theme_updates() as $stylesheet => $theme ) {
			$compatible_wp  = is_wp_version_compatible( $theme->update['requires'] ?? null );
			$compatible_php = is_php_version_compatible( $theme->update['requires_php'] ?? null );

			// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
			$blocked = '';
			if ( ! $compatible_wp && ! $compatible_php ) {
				$blocked = __( 'This update does not work with your versions of WordPress and PHP.' );
			} elseif ( ! $compatible_wp ) {
				$blocked = __( 'This update does not work with your version of WordPress.' );
			} elseif ( ! $compatible_php ) {
				$blocked = __( 'This update does not work with your version of PHP.' );
			}
			// phpcs:enable WordPress.WP.I18n.MissingArgDomain

			$out[] = [
				'id'         => (string) $stylesheet,
				'name'       => wp_strip_all_tags( (string) $theme->display( 'Name' ) ),
				'version'    => (string) $theme->display( 'Version' ),
				'newVersion' => (string) $theme->update['new_version'],
				'icon'       => $theme->get_screenshot() ? $theme->get_screenshot() . '?ver=' . $theme->version : '',
				'compat'     => [],
				'blocked'    => $blocked,
				'notice'     => '',
				'detailsUrl' => '',
				'autoUpdate' => in_array( $stylesheet, $auto_updates, true ),
			];
		}

		return $out;
	}

	/**
	 * Translations with updates.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_translations(): array {
		$out = [];

		foreach ( wp_get_translation_update_data() as $update ) {
			$out[] = [
				'id'       => (string) $update['id'],
				'name'     => (string) $update['name'],
				'language' => (string) $update['language'],
				'version'  => (string) $update['version'],
				'checked'  => (bool) $update['checked'],
				'deferred' => (bool) $update['deferred'],
			];
		}

		return $out;
	}

	/**
	 * The result of a classic action that brought the person back here.
	 *
	 * @return array<string, string>|null
	 */
	private static function get_message(): ?array {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended, WordPress.WP.I18n.MissingArgDomain -- reading the result of core's own redirect; core's own strings.
		$saved = isset( $_GET['core-major-auto-updates-saved'] ) ? sanitize_key( wp_unslash( $_GET['core-major-auto-updates-saved'] ) ) : '';

		if ( 'enabled' === $saved ) {
			return [ 'text' => __( 'Automatic updates for all WordPress versions have been enabled. Thank you!' ) ];
		}

		if ( 'disabled' === $saved ) {
			return [ 'text' => __( 'WordPress will only receive automatic security and maintenance releases from now on.' ) ];
		}

		if ( isset( $_GET['translation_updates'] ) && 'deferred' === sanitize_key( wp_unslash( $_GET['translation_updates'] ) ) ) {
			return [ 'text' => __( 'The unchecked translation updates will remain available until you select them.' ) ];
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended, WordPress.WP.I18n.MissingArgDomain

		return null;
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$current      = get_site_transient( 'update_core' );
		$last_checked = '';

		if ( $current && isset( $current->last_checked ) ) {
			$time = $current->last_checked + (int) ( (float) get_option( 'gmt_offset' ) * HOUR_IN_SECONDS );
			// phpcs:disable WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment -- core's own strings.
			$last_checked = sprintf(
				/* translators: 1: Date, 2: Time. */
				__( 'Last checked on %1$s at %2$s.' ),
				date_i18n( __( 'F j, Y' ), $time ),
				date_i18n( __( 'g:i a T' ), $time )
			);
			// phpcs:enable WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment
		}

		return [
			'title'                => $this->title(),
			'lastChecked'          => $last_checked,
			'checkUrl'             => self_admin_url( 'update-core.php?force-check=1' ),
			'classicUrl'           => $this->get_classic_url(),
			'nonce'                => wp_create_nonce( 'upgrade-core' ),
			'translationsNonce'    => wp_create_nonce( 'upgrade-translations' ),
			'pluginsAction'        => self_admin_url( 'update-core.php?action=do-plugin-upgrade' ),
			'themesAction'         => self_admin_url( 'update-core.php?action=do-theme-upgrade' ),
			'translationsAction'   => self_admin_url( 'update-core.php?action=do-translation-upgrade' ),
			'core'                 => current_user_can( 'update_core' ) ? $this->get_core() : null,
			'plugins'              => current_user_can( 'update_plugins' ) ? self::get_plugins() : null,
			'themes'               => current_user_can( 'update_themes' ) ? self::get_themes() : null,
			'translations'         => current_user_can( 'update_languages' ) ? self::get_translations() : null,
			'isEnglish'            => 'en_US' === get_locale(),
			'pluginAutoMessage'    => wp_is_auto_update_enabled_for_type( 'plugin' ) ? wp_strip_all_tags( wp_get_auto_update_message( 'plugin' ) ) : '',
			'themeAutoMessage'     => wp_is_auto_update_enabled_for_type( 'theme' ) ? wp_strip_all_tags( wp_get_auto_update_message( 'theme' ) ) : '',
			'message'              => self::get_message(),
			'legacyElementId'      => self::LEGACY_ELEMENT_ID,
			'autoUpdatesElementId' => self::AUTO_UPDATES_ELEMENT_ID,
		];
	}
}
