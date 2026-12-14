<?php
/**
 * Tools → Site Health as a boot page, rendered in place on `site-health.php`.
 *
 * The Status tab runs core's own tests the way core's script does: the direct ones here, with
 * `site_status_test_result` applied, and the asynchronous ones from the browser, one after
 * another, against the endpoint each names (a REST route, or an admin-ajax action). Tests a
 * plugin adds through `site_status_tests` run the same way. When they are done the counts are
 * stored through core's `health-check-site-status-result` action, so the dashboard widget and the
 * menu bubble agree with the page.
 *
 * The Info tab is `WP_Debug_Data`, sections of label and value, with core's copy-to-clipboard
 * text and the directory sizes core loads afterwards.
 *
 * A tab a plugin adds (`site_health_navigation_tabs`) opens on the classic screen, where its
 * `site_health_tab_content` output has the styles it was written for. So do the requests the
 * classic screen answers itself: switching to HTTPS, and the version check probe.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Debug_Data;
use WP_Site_Health;

/**
 * SiteHealthScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class SiteHealthScreen extends AbstractInPlaceScreen {

	/**
	 * Info fields whose value core loads afterwards, from `/wp-site-health/v1/directory-sizes`.
	 *
	 * @var string[]
	 */
	private const SIZE_FIELDS = [ 'uploads_size', 'themes_size', 'plugins_size', 'fonts_size', 'wordpress_size', 'database_size', 'total_size' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'site-health.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_SITE_HEALTH;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Site Health' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-site-health';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignSiteHealth';
	}

	/**
	 * Under Tools.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'tools.php';
	}

	/**
	 * Same as the classic screen.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'view_site_health_checks';
	}

	/**
	 * The tab being shown: '' (Status) or 'debug' (Info).
	 *
	 * @return string
	 */
	private function current_tab(): string {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		return isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : '';
	}

	/**
	 * Status and Info only; anything the classic screen answers itself stays there.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		if ( ! empty( $_REQUEST['action'] ) || isset( $_GET['health-check-test-wp_version_check'] ) ) {
			return false;
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return in_array( $this->current_tab(), [ '', 'debug' ], true );
	}

	/**
	 * Core's own script for this screen runs the direct tests again on `admin_enqueue_scripts`,
	 * for a script this page does not load. Skip that.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( $this->should_take_over() ) {
			self::require_core();
			remove_action( 'admin_enqueue_scripts', [ WP_Site_Health::get_instance(), 'enqueue_scripts' ] );
		}

		parent::take_over();
	}

	/**
	 * Core's classes, which the classic screen loads itself.
	 *
	 * @return void
	 */
	private static function require_core(): void {
		if ( ! class_exists( 'WP_Site_Health' ) ) {
			require_once ABSPATH . 'wp-admin/includes/class-wp-site-health.php';
		}

		if ( ! class_exists( 'WP_Debug_Data' ) ) {
			require_once ABSPATH . 'wp-admin/includes/class-wp-debug-data.php';
		}
	}

	/**
	 * The tabs, core's and the ones plugins add, with where each opens.
	 *
	 * @return array<int, array<string, string>>
	 */
	private function get_tabs(): array {
		$tabs = [
			/* translators: Tab heading for Site Health Status page. */
			''      => _x( 'Status', 'Site Health' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			/* translators: Tab heading for Site Health Info page. */
			'debug' => _x( 'Info', 'Site Health' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		];

		/** This filter is documented in wp-admin/site-health.php */
		$tabs = (array) apply_filters( 'site_health_navigation_tabs', $tabs );

		$out = [];

		foreach ( $tabs as $slug => $label ) {
			$out[] = [
				'id'    => (string) $slug,
				'label' => wp_strip_all_tags( (string) $label ),
				'url'   => '' === $slug ? admin_url( 'site-health.php' ) : add_query_arg( 'tab', $slug, admin_url( 'site-health.php' ) ),
			];
		}

		return $out;
	}

	/**
	 * The tests, as core's own script receives them: direct ones already run, async ones to run.
	 *
	 * @return array<string, array<int, array<string, mixed>>>
	 */
	private static function get_status(): array {
		$site_health = WP_Site_Health::get_instance();
		$tests       = WP_Site_Health::get_tests();

		// Core leaves the HTTPS test out on development sites.
		if ( $site_health->is_development_environment() ) {
			unset( $tests['async']['https_status'] );
		}

		$direct = [];

		foreach ( $tests['direct'] as $test ) {
			$callback = null;

			if ( is_string( $test['test'] ) && is_callable( [ $site_health, 'get_test_' . $test['test'] ] ) ) {
				$callback = [ $site_health, 'get_test_' . $test['test'] ];
			} elseif ( is_callable( $test['test'] ) ) {
				$callback = $test['test'];
			}

			if ( $callback ) {
				/** This filter is documented in wp-admin/includes/class-wp-site-health.php */
				$direct[] = apply_filters( 'site_status_test_result', call_user_func( $callback ) );
			}
		}

		$async = [];

		foreach ( $tests['async'] as $test ) {
			if ( is_string( $test['test'] ) ) {
				$async[] = [
					'test'    => $test['test'],
					'label'   => (string) ( $test['label'] ?? '' ),
					'hasRest' => (bool) ( $test['has_rest'] ?? false ),
					'headers' => (object) ( $test['headers'] ?? [] ),
				];
			}
		}

		return [
			'direct' => array_values( array_filter( $direct, 'is_array' ) ),
			'async'  => $async,
		];
	}

	/**
	 * `WP_Debug_Data`, as sections the app draws, and core's copy-to-clipboard text.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_info(): array {
		WP_Debug_Data::check_for_updates();

		$info     = WP_Debug_Data::debug_data();
		$sections = [];

		foreach ( $info as $id => $section ) {
			if ( empty( $section['fields'] ) ) {
				continue;
			}

			$fields = [];

			foreach ( $section['fields'] as $field_id => $field ) {
				$value = $field['value'] ?? '';

				$fields[] = [
					'id'     => (string) $field_id,
					'label'  => wp_strip_all_tags( (string) ( $field['label'] ?? $field_id ) ),
					'value'  => is_array( $value ) ? array_map( 'strval', $value ) : (string) $value,
					'isSize' => in_array( (string) $field_id, self::SIZE_FIELDS, true ),
				];
			}

			$sections[] = [
				'id'          => (string) $id,
				'label'       => wp_strip_all_tags( (string) $section['label'] ),
				'description' => wp_kses_post( (string) ( $section['description'] ?? '' ) ),
				'showCount'   => ! empty( $section['show_count'] ),
				'fields'      => $fields,
			];
		}

		return [
			'sections' => $sections,
			'copyText' => WP_Debug_Data::format( $info, 'debug' ),
		];
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		self::require_core();

		$tab    = $this->current_tab();
		$config = [
			'title'      => $this->title(),
			'tab'        => $tab,
			'tabs'       => $this->get_tabs(),
			'classicUrl' => '' === $tab ? $this->get_classic_url() : add_query_arg( 'tab', $tab, $this->get_classic_url() ),
			'statusUrl'  => admin_url( 'site-health.php' ),
			'ajaxUrl'    => admin_url( 'admin-ajax.php' ),
			'nonces'     => [
				'status' => wp_create_nonce( 'health-check-site-status' ),
				'result' => wp_create_nonce( 'health-check-site-status-result' ),
			],
		];

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading the result of core's own redirect.
		if ( isset( $_GET['https_updated'] ) ) {
			$config['message'] = $_GET['https_updated']
				? [
					'type' => 'success',
					'text' => __( 'Site URLs switched to HTTPS.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				]
				: [
					'type' => 'error',
					'text' => __( 'Site URLs could not be switched to HTTPS.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				];
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		if ( 'debug' === $tab ) {
			$config['info'] = self::get_info();
		} else {
			$config['status'] = self::get_status();
		}

		return $config;
	}
}
