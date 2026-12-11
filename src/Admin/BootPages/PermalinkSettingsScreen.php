<?php
/**
 * Settings → Permalinks as a boot page. See `AbstractCoreSettingsScreen`.
 *
 * Saves the classic way. Permalinks is not an options form: `options-permalink.php` handles its
 * own POST, sets the structure through `$wp_rewrite`, flushes the rewrite rules and redirects
 * back with a notice. Plugins that extend it (product and post type bases) read the raw POST in
 * that same request and expect core's fields beside their own. So the app writes its values into
 * core's field names (`selection`, `permalink_structure`, `category_base`, `tag_base`) on the
 * one form that also holds the plugins' sections, and submits it with core's nonce.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * PermalinkSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class PermalinkSettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'permalink';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-permalink.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_PERMALINK;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Permalink Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Saves through core's own POST handler.
	 *
	 * @return string
	 */
	protected function save_mode(): string {
		return 'classic';
	}

	/**
	 * Core's permalink screen prints plugin fields in its `optional` slot.
	 *
	 * @return string[]
	 */
	protected function inline_slots(): array {
		return [ 'optional' ];
	}

	/**
	 * Core's nonce, which its handler checks.
	 *
	 * @return void
	 */
	protected function render_classic_fields(): void {
		wp_nonce_field( 'update-permalink' );
	}

	/**
	 * The prefix core puts in front of every structure: `/index.php` without URL rewriting, and
	 * `/blog` on the main site of a subdirectory network.
	 *
	 * @return string
	 */
	private static function get_prefix(): string {
		$prefix = '';

		if ( is_multisite() && ! is_subdomain_install() && is_main_site() && 0 === strpos( (string) get_option( 'permalink_structure' ), '/blog/' ) ) {
			$prefix = '/blog';
		}

		if ( ! got_url_rewrite() ) {
			$prefix = '/index.php';
		}

		return $prefix;
	}

	/**
	 * Sections, fields and the current values.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$prefix    = self::get_prefix();
		$structure = (string) get_option( 'permalink_structure' );
		$home      = untrailingslashit( home_url() );
		$sample    = __( 'sample-post' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.

		$presets = [
			[
				'value'       => '',
				'label'       => __( 'Plain', 'admin-redesign-exploration' ),
				'description' => $home . '/?p=123',
			],
			[
				'value'       => $prefix . '/%year%/%monthnum%/%day%/%postname%/',
				'label'       => __( 'Day and name', 'admin-redesign-exploration' ),
				'description' => $home . $prefix . '/' . gmdate( 'Y/m/d' ) . '/' . $sample . '/',
			],
			[
				'value'       => $prefix . '/%year%/%monthnum%/%postname%/',
				'label'       => __( 'Month and name', 'admin-redesign-exploration' ),
				'description' => $home . $prefix . '/' . gmdate( 'Y/m' ) . '/' . $sample . '/',
			],
			[
				'value'       => $prefix . '/archives/%post_id%',
				'label'       => __( 'Numeric', 'admin-redesign-exploration' ),
				'description' => $home . $prefix . '/archives/123',
			],
			[
				'value'       => $prefix . '/%postname%/',
				'label'       => __( 'Post name', 'admin-redesign-exploration' ),
				'description' => $home . $prefix . '/' . $sample . '/',
			],
			[
				'value'       => 'custom',
				'label'       => __( 'Custom structure', 'admin-redesign-exploration' ),
				'description' => __( 'Your own, from the tags below.', 'admin-redesign-exploration' ),
			],
		];

		$selection = in_array( $structure, array_column( $presets, 'value' ), true ) ? $structure : 'custom';

		return [
			'description' => __( 'The shape of your post and archive addresses. Changing them on a live site can break links others have made to it.', 'admin-redesign-exploration' ),
			'docs'        => 'https://wordpress.org/documentation/article/settings-permalinks-screen/',
			'sections'    => [
				[
					'id'          => 'structure',
					'title'       => __( 'Post addresses', 'admin-redesign-exploration' ),
					'description' => __( 'How a post’s address is built.', 'admin-redesign-exploration' ),
					'link'        => [
						'text' => __( 'Learn about permalinks', 'admin-redesign-exploration' ),
						'url'  => 'https://wordpress.org/documentation/article/customize-permalinks/',
					],
					'fields'      => [ 'selection', 'permalink_structure' ],
				],
				[
					'id'          => 'bases',
					'title'       => __( 'Category and tag addresses', 'admin-redesign-exploration' ),
					'description' => __( 'The word in front of a category’s or tag’s name in its address. Empty uses the default.', 'admin-redesign-exploration' ),
					'fields'      => [ [ 'category_base', 'tag_base' ] ],
				],
			],
			'fields'      => [
				[
					'id'       => 'selection',
					'label'    => __( 'Structure', 'admin-redesign-exploration' ),
					'type'     => 'radio',
					'elements' => $presets,
				],
				[
					'id'          => 'permalink_structure',
					'label'       => __( 'Custom structure', 'admin-redesign-exploration' ),
					'description' => __( 'Tags: %year% %monthnum% %day% %hour% %minute% %second% %post_id% %postname% %category% %author%', 'admin-redesign-exploration' ),
					'type'        => 'text',
					'placeholder' => '/%year%/%postname%/',
					'visibleWhen' => [
						'field'  => 'selection',
						'equals' => 'custom',
					],
				],
				[
					'id'          => 'category_base',
					'label'       => __( 'Category base', 'admin-redesign-exploration' ),
					'type'        => 'text',
					'placeholder' => 'category',
				],
				[
					'id'          => 'tag_base',
					'label'       => __( 'Tag base', 'admin-redesign-exploration' ),
					'type'        => 'text',
					'placeholder' => 'tag',
				],
			],
			'values'      => [
				'selection'           => $selection,
				'permalink_structure' => $structure,
				'category_base'       => (string) get_option( 'category_base' ),
				'tag_base'            => (string) get_option( 'tag_base' ),
			],
		];
	}
}
