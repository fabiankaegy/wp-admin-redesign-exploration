<?php
/**
 * Settings → Media as a boot page. See `AbstractCoreSettingsScreen`.
 *
 * None of the screen's options is in `/wp/v2/settings`; all are registered here. The upload
 * path fields core shows only on sites that already changed them stay on the classic screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * MediaSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class MediaSettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Image size options, in pixels.
	 *
	 * @var string[]
	 */
	private const SIZES = [ 'thumbnail_size_w', 'thumbnail_size_h', 'medium_size_w', 'medium_size_h', 'large_size_w', 'large_size_h' ];

	/**
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'media';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-media.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_MEDIA;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Media Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Slots core prints inside its own table.
	 *
	 * @return string[]
	 */
	protected function inline_slots(): array {
		return [ 'default', 'embeds', 'uploads' ];
	}

	/**
	 * Options the app owns.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return array_merge( self::SIZES, [ 'thumbnail_crop', 'uploads_use_yearmonth_folders' ] );
	}

	/**
	 * Every option on the screen, for `/wp/v2/settings`.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	protected function get_rest_settings(): array {
		$settings = [];

		foreach ( self::SIZES as $option ) {
			$settings[ $option ] = self::rest_integer( $option );
		}

		$settings['thumbnail_crop']                = self::rest_boolean( 'thumbnail_crop' );
		$settings['uploads_use_yearmonth_folders'] = self::rest_boolean( 'uploads_use_yearmonth_folders' );

		return $settings;
	}

	/**
	 * Sections and fields.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$size = static function ( string $id, string $label ): array {
			return [
				'id'          => $id,
				'label'       => $label,
				'description' => __( 'Pixels.', 'admin-redesign-exploration' ),
				'type'        => 'integer',
			];
		};

		return [
			'description' => __( 'The sizes WordPress makes of every image you upload, and how uploads are filed.', 'admin-redesign-exploration' ),
			'docs'        => 'https://wordpress.org/documentation/article/settings-media-screen/',
			'sections'    => [
				[
					'id'          => 'sizes',
					'title'       => __( 'Image sizes', 'admin-redesign-exploration' ),
					'description' => __( 'The largest each copy may be. Changes apply to images uploaded from now on.', 'admin-redesign-exploration' ),
					'fields'      => [
						[ 'thumbnail_size_w', 'thumbnail_size_h' ],
						'thumbnail_crop',
						[ 'medium_size_w', 'medium_size_h' ],
						[ 'large_size_w', 'large_size_h' ],
					],
				],
				[
					'id'          => 'uploads',
					'title'       => __( 'Uploading files', 'admin-redesign-exploration' ),
					'description' => __( 'Where uploads are kept in your site’s files.', 'admin-redesign-exploration' ),
					'fields'      => [ 'uploads_use_yearmonth_folders' ],
				],
			],
			'fields'      => [
				$size( 'thumbnail_size_w', __( 'Thumbnail width', 'admin-redesign-exploration' ) ),
				$size( 'thumbnail_size_h', __( 'Thumbnail height', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'thumbnail_crop',
					'label'       => __( 'Crop thumbnails to exactly these dimensions', 'admin-redesign-exploration' ),
					'description' => __( 'Otherwise thumbnails keep the image’s proportions.', 'admin-redesign-exploration' ),
					'type'        => 'boolean',
				],
				$size( 'medium_size_w', __( 'Medium width', 'admin-redesign-exploration' ) ),
				$size( 'medium_size_h', __( 'Medium height', 'admin-redesign-exploration' ) ),
				$size( 'large_size_w', __( 'Large width', 'admin-redesign-exploration' ) ),
				$size( 'large_size_h', __( 'Large height', 'admin-redesign-exploration' ) ),
				[
					'id'          => 'uploads_use_yearmonth_folders',
					'label'       => __( 'Organize uploads into month- and year-based folders', 'admin-redesign-exploration' ),
					'type'        => 'boolean',
				],
			],
		];
	}
}
