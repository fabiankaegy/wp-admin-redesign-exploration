<?php
/**
 * Settings → Writing as a boot page. See `AbstractCoreSettingsScreen`.
 *
 * The Post via email and Update services sections appear on the same conditions as on the
 * classic screen: the `enable_post_by_email_configuration` and
 * `enable_update_services_configuration` filters, and update services only for a public site.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * WritingSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class WritingSettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'writing';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-writing.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_WRITING;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Writing Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Slots core prints inside its own table.
	 *
	 * @return string[]
	 */
	protected function inline_slots(): array {
		return [ 'default', 'remote_publishing', 'post_via_email' ];
	}

	/**
	 * Whether Post via email is offered.
	 *
	 * @return bool
	 */
	private static function has_post_by_email(): bool {
		return (bool) apply_filters( 'enable_post_by_email_configuration', true ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own filter.
	}

	/**
	 * Whether Update services is offered.
	 *
	 * @return bool
	 */
	private static function has_update_services(): bool {
		return '1' === (string) get_option( 'blog_public' )
			&& (bool) apply_filters( 'enable_update_services_configuration', true ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own filter.
	}

	/**
	 * Options the app owns.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return [ 'default_category', 'default_post_format', 'default_email_category', 'mailserver_url', 'mailserver_port', 'mailserver_login', 'mailserver_pass', 'ping_sites' ];
	}

	/**
	 * The Writing options core keeps out of `/wp/v2/settings`.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	protected function get_rest_settings(): array {
		$settings = [];

		if ( self::has_post_by_email() ) {
			$settings['default_email_category'] = self::rest_integer( __( 'Default Mail Category', 'admin-redesign-exploration' ) );
			$settings['mailserver_url']         = self::rest_string( __( 'Mail Server', 'admin-redesign-exploration' ) );
			$settings['mailserver_port']        = self::rest_integer( __( 'Port', 'admin-redesign-exploration' ) );
			$settings['mailserver_login']       = self::rest_string( __( 'Login Name', 'admin-redesign-exploration' ) );
			$settings['mailserver_pass']        = self::rest_string( __( 'Password', 'admin-redesign-exploration' ) );
		}

		if ( self::has_update_services() ) {
			$settings['ping_sites'] = self::rest_string( __( 'Update Services', 'admin-redesign-exploration' ) );
		}

		return $settings;
	}

	/**
	 * Sections and fields.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$categories = [];

		foreach ( get_categories( [ 'hide_empty' => false ] ) as $category ) {
			$categories[] = [
				'value' => (int) $category->term_id,
				'label' => $category->name,
			];
		}

		$formats = [];

		foreach ( get_post_format_strings() as $format => $label ) {
			$formats[] = [
				'value' => 'standard' === $format ? '0' : (string) $format,
				'label' => $label,
			];
		}

		$sections = [
			[
				'id'          => 'defaults',
				'title'       => __( 'New posts', 'admin-redesign-exploration' ),
				'description' => __( 'What a new post starts with until you change it.', 'admin-redesign-exploration' ),
				'fields'      => [ [ 'default_category', 'default_post_format' ] ],
			],
		];

		$fields = [
			[
				'id'        => 'default_category',
				'label'     => __( 'Default category', 'admin-redesign-exploration' ),
				'type'      => 'select',
				'valueType' => 'integer',
				'elements'  => $categories,
			],
			[
				'id'       => 'default_post_format',
				'label'    => __( 'Default post format', 'admin-redesign-exploration' ),
				'type'     => 'select',
				'elements' => $formats,
			],
		];

		if ( self::has_post_by_email() ) {
			$sections[] = [
				'id'          => 'post-via-email',
				'title'       => __( 'Post via email', 'admin-redesign-exploration' ),
				'description' => __( 'Publish by sending an email to a secret address. Anything sent there is posted, so keep the address to yourself.', 'admin-redesign-exploration' ),
				'fields'      => [ [ 'mailserver_url', 'mailserver_port' ], [ 'mailserver_login', 'mailserver_pass' ], 'default_email_category' ],
			];

			$fields = array_merge(
				$fields,
				[
					[
						'id'          => 'mailserver_url',
						'label'       => __( 'Mail server', 'admin-redesign-exploration' ),
						'type'        => 'text',
						'placeholder' => 'mail.example.com',
					],
					[
						'id'    => 'mailserver_port',
						'label' => __( 'Port', 'admin-redesign-exploration' ),
						'type'  => 'integer',
					],
					[
						'id'    => 'mailserver_login',
						'label' => __( 'Login name', 'admin-redesign-exploration' ),
						'type'  => 'text',
					],
					[
						'id'    => 'mailserver_pass',
						'label' => __( 'Password', 'admin-redesign-exploration' ),
						'type'  => 'password',
					],
					[
						'id'        => 'default_email_category',
						'label'     => __( 'Category for emailed posts', 'admin-redesign-exploration' ),
						'type'      => 'select',
						'valueType' => 'integer',
						'elements'  => $categories,
					],
				]
			);
		}

		if ( self::has_update_services() ) {
			$sections[] = [
				'id'          => 'update-services',
				'title'       => __( 'Update services', 'admin-redesign-exploration' ),
				'description' => __( 'Services WordPress tells about every new post, so they can pick it up. One address per line.', 'admin-redesign-exploration' ),
				'link'        => [
					'text' => __( 'Learn about update services', 'admin-redesign-exploration' ),
					'url'  => 'https://developer.wordpress.org/advanced-administration/wordpress/update-services/',
				],
				'fields'      => [ 'ping_sites' ],
			];

			$fields[] = [
				'id'    => 'ping_sites',
				'label' => __( 'Services to notify', 'admin-redesign-exploration' ),
				'type'  => 'textarea',
			];
		}

		return [
			'description' => __( 'Where new posts start out, and the ways to publish without opening the editor.', 'admin-redesign-exploration' ),
			'docs'        => 'https://wordpress.org/documentation/article/settings-writing-screen/',
			'sections'    => $sections,
			'fields'      => $fields,
		];
	}
}
