<?php
/**
 * Boot-rendered settings screen: one toggle per registered screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\Lists;
use AdminRedesign\Settings;
use AdminRedesign\TermLists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Post_Type;
use WP_Taxonomy;

/**
 * SettingsScreen module.
 *
 * The record is one object-typed option ridden through core's `/wp/v2/settings`, so the
 * screen inherits the Site Editor's save flow — edits are staged in the entity store, the
 * footer counts them, and `EntitiesSavedStates` performs the write — and every value is
 * readable by any other REST client without a bespoke endpoint.
 *
 * The setting is registered on `init` priority 30, after `Lists` and `TermLists` have populated
 * their registries: the schema's `properties` are one per registered post type and taxonomy and
 * `additionalProperties` is closed, so the schema cannot be built before the registries exist.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class SettingsScreen implements ModuleInterface {

	use Module;

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = Constants::SETTINGS_PAGE_SLUG . '-wp-admin';

	/**
	 * Settings group used for the `register_setting()` call.
	 *
	 * @var string
	 */
	public const SETTINGS_GROUP = 'admin_redesign';

	/**
	 * The core screens this plugin draws in place, on their own file: record key => classic file.
	 *
	 * @var array<string, string>
	 */
	private const IN_PLACE_SCREENS = [
		Constants::SCREEN_DASHBOARD          => 'index.php',
		Constants::SCREEN_UPDATES            => 'update-core.php',
		Constants::SCREEN_MEDIA_NEW          => 'media-new.php',
		Constants::SCREEN_ATTACHMENT_EDIT    => 'post.php',
		Constants::SCREEN_PLUGIN_INSTALL     => 'plugin-install.php',
		Constants::SCREEN_THEME_INSTALL      => 'theme-install.php',
		Constants::SCREEN_TERM_EDIT          => 'term.php',
		Constants::SCREEN_COMMENTS           => 'edit-comments.php',
		Constants::SCREEN_TOOLS              => 'tools.php',
		Constants::SCREEN_EXPORT             => 'export.php',
		Constants::SCREEN_IMPORT             => 'import.php',
		Constants::SCREEN_FILE_EDITORS       => 'theme-editor.php',
		Constants::SCREEN_SITE_HEALTH        => 'site-health.php',
		Constants::SCREEN_PRIVACY_REQUESTS   => 'export-personal-data.php',
		Constants::SCREEN_USERS              => 'users.php',
		Constants::SCREEN_USER_NEW           => 'user-new.php',
		Constants::SCREEN_PROFILE            => 'profile.php',
		Constants::SCREEN_OPTIONS_GENERAL    => 'options-general.php',
		Constants::SCREEN_OPTIONS_WRITING    => 'options-writing.php',
		Constants::SCREEN_OPTIONS_READING    => 'options-reading.php',
		Constants::SCREEN_OPTIONS_DISCUSSION => 'options-discussion.php',
		Constants::SCREEN_OPTIONS_MEDIA      => 'options-media.php',
		Constants::SCREEN_OPTIONS_PERMALINK  => 'options-permalink.php',
		Constants::SCREEN_OPTIONS_PRIVACY    => 'options-privacy.php',
		Constants::SCREEN_PRIVACY_POLICY_GUIDE => 'privacy-policy-guide.php',
		Constants::SCREEN_ALL_SETTINGS       => 'options.php',
		Constants::SCREEN_ABOUT              => 'about.php',
		Constants::SCREEN_AUTHORIZE_APPLICATION => 'authorize-application.php',
	];

	/**
	 * Can this module be registered?
	 *
	 * True outside the network admin even when the boot page will not render: the
	 * `register_setting()` call has to run on every request that can serve REST, including
	 * the front-end REST endpoint where `is_admin()` is false.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		/*
		 * `/wp/v2/settings` only ever addresses the CURRENT site's options, so a network
		 * admin screen would edit whichever site happened to be current rather than the
		 * network. Multisite manages this record per site; the screen is absent from the
		 * network admin entirely.
		 */
		return ! ( is_multisite() && is_network_admin() );
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'init', [ $this, 'register_settings' ], 30 );
		add_filter( 'rest_pre_get_setting', [ $this, 'filter_rest_setting_value' ], 10, 2 );

		if ( ! is_admin() || ! function_exists( 'admin_redesign_admin_redesign_settings_wp_admin_render_page' ) ) {
			return;
		}

		add_action( 'admin_menu', [ $this, 'add_menu_page' ] );
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ], 10, 2 );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'enqueue_config' ] );
	}

	/**
	 * Register the settings record on the core REST settings endpoint.
	 *
	 * Values are the strings `'1'` and `'0'`, not booleans — see the Settings class docblock
	 * for why. `additionalProperties` is closed so the endpoint refuses keys for post types
	 * that have no list.
	 *
	 * @return void
	 */
	public function register_settings(): void {
		$properties = [];

		foreach ( Lists::registry()->all() as $post_type => $config ) {
			$properties[ (string) $post_type ] = [
				'type'        => 'string',
				'enum'        => [ Settings::ON, Settings::OFF ],
				'description' => sprintf(
					/* translators: %s: post type label. */
					__( 'Whether the DataViews list replaces the classic list for %s.', 'admin-redesign-exploration' ),
					(string) ( $config['pageTitle'] ?? $post_type )
				),
			];
		}

		foreach ( TermLists::registry()->all() as $taxonomy => $config ) {
			$properties[ Settings::taxonomy_key( (string) $taxonomy ) ] = [
				'type'        => 'string',
				'enum'        => [ Settings::ON, Settings::OFF ],
				'description' => sprintf(
					/* translators: %s: taxonomy label. */
					__( 'Whether the DataViews term screen replaces the classic term table for %s.', 'admin-redesign-exploration' ),
					(string) ( $config['pageTitle'] ?? $taxonomy )
				),
			];
		}

		foreach ( self::get_screen_elements() as $screen ) {
			$properties[ $screen['key'] ] = [
				'type'        => 'string',
				'enum'        => [ Settings::ON, Settings::OFF ],
				'description' => sprintf(
					/* translators: %s: admin screen label, e.g. "Plugins". */
					__( 'Whether the DataViews screen replaces the classic screen for %s.', 'admin-redesign-exploration' ),
					$screen['label']
				),
			];
		}

		register_setting(
			self::SETTINGS_GROUP,
			Constants::OPTION_SETTINGS,
			[
				'type'              => 'object',
				'label'             => __( 'Admin DataViews settings', 'admin-redesign-exploration' ),
				'description'       => __( 'Which wp-admin screens use their DataViews equivalent instead of the classic screen.', 'admin-redesign-exploration' ),
				'default'           => Settings::get_defaults(),
				'sanitize_callback' => [ $this, 'sanitize_settings' ],
				'show_in_rest'      => [
					'schema' => [
						'type'                 => 'object',
						'properties'           => $properties,
						'additionalProperties' => false,
					],
				],
			]
		);
	}

	/**
	 * Sanitize the settings record.
	 *
	 * Validation lives here, not on the client: the REST endpoint is one of several ways
	 * this option can be written, and a rule enforced only in JavaScript is not a rule.
	 *
	 * The stored record is the base, so a key this screen no longer owns — a post type
	 * whose list was removed by a deactivated plugin — survives a save from here and starts
	 * working again if the plugin comes back.
	 *
	 * @param mixed $value Submitted value.
	 *
	 * @return array<string, string>
	 */
	public function sanitize_settings( $value ): array {
		$stored = get_option( Constants::OPTION_SETTINGS, [] );
		$stored = is_array( $stored ) ? $stored : [];
		$value  = is_array( $value ) ? $value : [];

		return array_merge( $stored, Settings::normalize( $value ) );
	}

	/**
	 * Present the record to the REST settings endpoint as exactly the schema describes it.
	 *
	 * Core runs the stored value through `rest_sanitize_value_from_schema()` and reports
	 * `null` for anything that does not validate. A record legitimately carries keys for post
	 * types that have no list right now, and `additionalProperties: false` makes their
	 * presence a validation failure — so without this filter the whole setting would read as
	 * null on any site that has ever switched a since-removed post type off. Filtering the
	 * read rather than opening the schema is what keeps the endpoint from becoming a place to
	 * invent new keys.
	 *
	 * @param mixed  $result Value to use, or null to fall through to `get_option()`.
	 * @param string $name   Setting name as shown in REST responses.
	 *
	 * @return mixed
	 */
	public function filter_rest_setting_value( $result, $name ) {
		if ( Constants::OPTION_SETTINGS !== $name ) {
			return $result;
		}

		return array_merge( Settings::get_defaults(), Settings::get_settings() );
	}

	/**
	 * Register the settings page under Settings.
	 *
	 * @return void
	 */
	public function add_menu_page(): void {
		add_submenu_page(
			'options-general.php',
			__( 'Admin DataViews Settings', 'admin-redesign-exploration' ),
			__( 'Admin DataViews', 'admin-redesign-exploration' ),
			'manage_options',
			Constants::SETTINGS_PAGE_SLUG,
			[ $this, 'render_boot_page' ]
		);
	}

	/**
	 * Configuration payload handed to the React app.
	 *
	 * @return array<string, mixed>
	 */
	private function get_app_config(): array {
		return [
			'optionKey'    => Constants::OPTION_SETTINGS,
			'defaults'     => Settings::get_defaults(),
			'postTypes'    => $this->get_post_type_elements(),
			'taxonomies'   => $this->get_taxonomy_elements(),
			'screens'      => self::get_screen_elements(),
			'on'           => Settings::ON,
			'off'          => Settings::OFF,
			'capabilities' => [
				'manageSettings' => current_user_can( 'manage_options' ),
			],
		];
	}

	/**
	 * The screens that are not a post type's list, as form rows.
	 *
	 * Three of them, each replacing a wp-admin screen that has no post type behind it. They live in
	 * the same settings record as the lists, and this is the only place their labels and their
	 * classic URLs are written down — the REST schema, the form and the defaults all read it.
	 *
	 * @return array<int, array{key: string, label: string, classicUrl: string}>
	 */
	private static function get_screen_elements(): array {
		$screens = [
			[
				'key'        => Constants::SCREEN_MEDIA,
				'label'      => __( 'Media Library', 'admin-redesign-exploration' ),
				'classicUrl' => MediaScreen::get_classic_url(),
			],
			[
				'key'        => Constants::SCREEN_PLUGINS,
				'label'      => __( 'Plugins', 'admin-redesign-exploration' ),
				'classicUrl' => PluginsScreen::get_classic_url(),
			],
			[
				'key'        => Constants::SCREEN_THEMES,
				'label'      => __( 'Themes', 'admin-redesign-exploration' ),
				'classicUrl' => ThemesScreen::get_classic_url(),
			],
		];

		foreach ( self::IN_PLACE_SCREENS as $key => $file ) {
			$screens[] = [
				'key'        => $key,
				'label'      => self::get_in_place_label( $key ),
				'classicUrl' => admin_url( $file . '?classic=1' ),
			];
		}

		return $screens;
	}

	/**
	 * Label of an in-place screen's switch: where it is in core's menu.
	 *
	 * @param string $key Settings record key.
	 *
	 * @return string
	 */
	private static function get_in_place_label( string $key ): string {
		$labels = [
			Constants::SCREEN_DASHBOARD          => __( 'Dashboard → Home', 'admin-redesign-exploration' ),
			Constants::SCREEN_UPDATES            => __( 'Dashboard → Updates', 'admin-redesign-exploration' ),
			Constants::SCREEN_MEDIA_NEW          => __( 'Media → Add Media File', 'admin-redesign-exploration' ),
			Constants::SCREEN_ATTACHMENT_EDIT    => __( 'Media → Edit Media', 'admin-redesign-exploration' ),
			Constants::SCREEN_PLUGIN_INSTALL     => __( 'Plugins → Add Plugin', 'admin-redesign-exploration' ),
			Constants::SCREEN_THEME_INSTALL      => __( 'Appearance → Add Theme', 'admin-redesign-exploration' ),
			Constants::SCREEN_TERM_EDIT          => __( 'Edit Category, Edit Tag and other terms', 'admin-redesign-exploration' ),
			Constants::SCREEN_COMMENTS           => __( 'Comments', 'admin-redesign-exploration' ),
			Constants::SCREEN_TOOLS              => __( 'Tools → Available Tools', 'admin-redesign-exploration' ),
			Constants::SCREEN_EXPORT             => __( 'Tools → Export', 'admin-redesign-exploration' ),
			Constants::SCREEN_IMPORT             => __( 'Tools → Import', 'admin-redesign-exploration' ),
			Constants::SCREEN_FILE_EDITORS       => __( 'Tools → Theme and Plugin File Editors', 'admin-redesign-exploration' ),
			Constants::SCREEN_SITE_HEALTH        => __( 'Tools → Site Health', 'admin-redesign-exploration' ),
			Constants::SCREEN_PRIVACY_REQUESTS   => __( 'Tools → Export and Erase Personal Data', 'admin-redesign-exploration' ),
			Constants::SCREEN_USERS              => __( 'Users → All Users', 'admin-redesign-exploration' ),
			Constants::SCREEN_USER_NEW           => __( 'Users → Add User', 'admin-redesign-exploration' ),
			Constants::SCREEN_PROFILE            => __( 'Users → Profile and Edit User', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_GENERAL    => __( 'Settings → General', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_WRITING    => __( 'Settings → Writing', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_READING    => __( 'Settings → Reading', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_DISCUSSION => __( 'Settings → Discussion', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_MEDIA      => __( 'Settings → Media', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_PERMALINK  => __( 'Settings → Permalinks', 'admin-redesign-exploration' ),
			Constants::SCREEN_OPTIONS_PRIVACY    => __( 'Settings → Privacy', 'admin-redesign-exploration' ),
			Constants::SCREEN_PRIVACY_POLICY_GUIDE => __( 'Settings → Privacy → Policy Guide', 'admin-redesign-exploration' ),
			Constants::SCREEN_ALL_SETTINGS       => __( 'All Settings (options.php)', 'admin-redesign-exploration' ),
			Constants::SCREEN_ABOUT              => __( 'About WordPress (What’s New, Credits, Freedoms, Privacy, Get Involved)', 'admin-redesign-exploration' ),
			Constants::SCREEN_AUTHORIZE_APPLICATION => __( 'Authorize Application', 'admin-redesign-exploration' ),
		];

		return $labels[ $key ] ?? $key;
	}

	/**
	 * The registered term screens as form rows.
	 *
	 * Keyed by `Settings::taxonomy_key()` rather than by the taxonomy slug, because that is the key
	 * inside the settings record — a taxonomy and a post type may share a slug, and the record has
	 * to be able to tell them apart.
	 *
	 * @return array<int, array{key: string, taxonomy: string, label: string, classicUrl: string}>
	 */
	private function get_taxonomy_elements(): array {
		$elements = [];

		foreach ( TermLists::registry()->all() as $taxonomy => $config ) {
			$taxonomy        = (string) $taxonomy;
			$taxonomy_object = get_taxonomy( $taxonomy );

			$label = $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->labels->name )
				? (string) $taxonomy_object->labels->name
				: (string) ( $config['pageTitle'] ?? $taxonomy );

			$elements[] = [
				'key'        => Settings::taxonomy_key( $taxonomy ),
				'taxonomy'   => $taxonomy,
				'label'      => $label,
				'classicUrl' => TermsScreen::get_classic_url( $taxonomy ),
			];
		}

		return $elements;
	}

	/**
	 * The registered lists as form rows.
	 *
	 * Every registered list, not just the enabled ones: a post type that has been switched
	 * off must still be listed, or there is no way to switch it back on.
	 *
	 * @return array<int, array{postType: string, label: string, classicUrl: string}>
	 */
	private function get_post_type_elements(): array {
		$elements = [];

		foreach ( Lists::registry()->all() as $post_type => $config ) {
			$post_type        = (string) $post_type;
			$post_type_object = get_post_type_object( $post_type );

			$label = $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->labels->name )
				? (string) $post_type_object->labels->name
				: (string) ( $config['pageTitle'] ?? $post_type );

			$elements[] = [
				'postType'   => $post_type,
				'label'      => $label,
				'classicUrl' => ListScreen::get_classic_url( $post_type ),
			];
		}

		return $elements;
	}

	/**
	 * Render the boot mount point.
	 *
	 * @return void
	 */
	public function render_boot_page(): void {
		if ( function_exists( 'admin_redesign_admin_redesign_settings_wp_admin_render_page' ) ) {
			admin_redesign_admin_redesign_settings_wp_admin_render_page();
		}
	}

	/**
	 * Whether the build's page for this screen is loaded.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( 'admin_redesign_admin_redesign_settings_wp_admin_render_page' );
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
		return $is_ours || Constants::SETTINGS_PAGE_SLUG === $requested;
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
	 * Hand the app its configuration as `window.adminRedesignSettings`. Runs on the page's `_init`.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.adminRedesignSettings = ' . wp_json_encode( $this->get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-config' );
	}
}
