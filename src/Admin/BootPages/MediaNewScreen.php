<?php
/**
 * Media → Add Media File as a boot page, rendered in place on `media-new.php`.
 *
 * An upload screen and nothing else: one large drop area, and below it each file as it uploads,
 * which turns into a link to the file once it has. Files go through the Media Library's own queue
 * (`@wordpress/upload-media`), so the maximum size, the allowed types and client-side image
 * processing are the library's too, and core already isolates this screen for that.
 *
 * What plugins print around core's uploader (`pre-upload-ui`, `pre-plupload-upload-ui`,
 * `post-plupload-upload-ui`, `post-upload-ui`) is printed here too and shown under the drop area.
 * Core's own "try the browser uploader" line is left out: the page has its own link to it.
 *
 * The classic screen keeps everything that is not a plain upload: a POST (the browser uploader
 * posts here), `?browser-uploader`, and `?post_id`, which attaches the uploads to a post. So does
 * a site out of upload space, where core shows its own message in place of the uploader.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\Settings;

/**
 * MediaNewScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class MediaNewScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding what plugins print around the uploader.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-media-new-extras';

	/**
	 * The actions core fires around its uploader, in the order it fires them.
	 *
	 * @var string[]
	 */
	private const UPLOAD_UI_ACTIONS = [ 'pre-upload-ui', 'pre-plupload-upload-ui', 'post-plupload-upload-ui', 'post-upload-ui' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'media-new.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_MEDIA_NEW;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Upload Media' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * The page that draws it.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-media-new';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignMediaNew';
	}

	/**
	 * Same as the classic menu item.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'upload_files';
	}

	/**
	 * Under Media.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'upload.php';
	}

	/**
	 * A plain upload, and not one of the classic screen's other jobs (see the class docblock).
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		if ( isset( $_GET['browser-uploader'] ) || isset( $_REQUEST['post_id'] ) ) {
			return false;
		}

		return ! function_exists( 'is_upload_space_available' ) || is_upload_space_available();
	}

	/**
	 * What plugins print around the uploader.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		$extras = $this->capture_upload_ui();

		if ( '' !== trim( $extras ) ) {
			printf(
				'<div id="%s" class="admin-redesign-legacy-settings admin-redesign-media-new__extras" hidden>%s</div>',
				esc_attr( self::LEGACY_ELEMENT_ID ),
				$extras // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- plugin output, printed as core prints it.
			);
		}

	}

	/**
	 * The output of the actions core fires around its uploader, without core's own callback.
	 *
	 * @return string
	 */
	private function capture_upload_ui(): string {
		$removed = remove_action( 'post-plupload-upload-ui', 'media_upload_flash_bypass' );

		ob_start();

		foreach ( self::UPLOAD_UI_ACTIONS as $action ) {
			/** This action is documented in wp-admin/includes/media.php */
			do_action( $action ); // phpcs:ignore WordPress.NamingConventions.ValidHookName.UseUnderscores -- core's hook names.
		}

		$html = (string) ob_get_clean();

		if ( $removed ) {
			add_action( 'post-plupload-upload-ui', 'media_upload_flash_bypass' );
		}

		return $html;
	}

	/**
	 * Hand the app its config, and the Media Library's beside it: the upload queue reads that one.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		parent::enqueue_config();

		if ( $this->is_taking_over ) {
			MediaScreen::add_config_to( $this->handle() . '-config' );
		}
	}

	/**
	 * What the page needs.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$max = (int) wp_max_upload_size();

		return [
			'title'            => $this->title(),
			'description'      => __( 'Files you upload here go straight to the Media Library, ready to use in any post or page.', 'admin-redesign-exploration' ),
			'docs'             => 'https://wordpress.org/documentation/article/media-add-new-screen/',
			'classicUrl'       => $this->get_classic_url(),
			'browserUploadUrl' => add_query_arg( [ 'browser-uploader' => '' ], admin_url( 'media-new.php' ) ),
			'libraryUrl'       => MediaScreen::is_boot_supported() && Settings::is_enabled( Constants::SCREEN_MEDIA )
				? MediaScreen::get_page_url()
				: admin_url( 'upload.php' ),
			'editUrl'          => admin_url( 'post.php?action=edit&post=' ),
			/* translators: %s: Maximum allowed file size. */
			'maxSize'          => $max > 0 ? sprintf( __( 'Maximum upload file size: %s.' ), esc_html( size_format( $max ) ) ) : '', // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			'legacyElementId'  => self::LEGACY_ELEMENT_ID,
		];
	}
}
