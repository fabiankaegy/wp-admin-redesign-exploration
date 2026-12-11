<?php
/**
 * Tools → Available Tools as a boot page, rendered in place on `tools.php`.
 *
 * One section per tool, read from the Tools menu itself, so a tool a plugin adds to that menu
 * is listed like core's own. What plugins print on `tool_box` (cards, mostly) is adopted below,
 * split into sections at its headings.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * ToolsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ToolsScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding the server-rendered plugin output.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-tool-box';

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'tools.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_TOOLS;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Tools' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * The generic settings page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return AbstractCoreSettingsScreen::GENERIC_PAGE;
	}

	/**
	 * The generic page's config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignCoreSettings';
	}

	/**
	 * Same as the classic menu item.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'edit_posts';
	}

	/**
	 * Not the personal data screens core also serves from this file (`?page=`).
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		return empty( $_GET['page'] );
	}

	/**
	 * What plugins print on `tool_box`.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		ob_start();
		/** This action is documented in wp-admin/tools.php */
		do_action( 'tool_box' );
		$output = (string) ob_get_clean();

		if ( '' === trim( $output ) ) {
			return;
		}
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<?php LegacySection::render_split( $output, __( 'More tools', 'admin-redesign-exploration' ) ); ?>
		</div>
		<?php
	}

	/**
	 * What each of core's tools is for.
	 *
	 * @return array<string, string>
	 */
	private static function descriptions(): array {
		return [
			'import.php'               => __( 'Bring in posts, pages and comments from another WordPress site or another platform. Also converts categories to tags, and back.', 'admin-redesign-exploration' ),
			'export.php'               => __( 'Download your content as a file, to move it to another site or keep a copy.', 'admin-redesign-exploration' ),
			'site-health.php'          => __( 'Check how your site is set up and what could be faster or safer, and see the details a support request asks for.', 'admin-redesign-exploration' ),
			'export-personal-data.php' => __( 'Send someone the personal data your site holds about them, when they ask for it.', 'admin-redesign-exploration' ),
			'erase-personal-data.php'  => __( 'Remove the personal data your site holds about someone, when they ask for it.', 'admin-redesign-exploration' ),
			'theme-editor.php'         => __( 'Edit the files of your themes in the browser. Changes take effect at once, so a mistake can break the site.', 'admin-redesign-exploration' ),
			'plugin-editor.php'        => __( 'Edit the files of your plugins in the browser. Changes take effect at once, so a mistake can break the site.', 'admin-redesign-exploration' ),
		];
	}

	/**
	 * The tools in the Tools menu the person can open, as sections.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_tool_sections(): array {
		global $submenu;

		$descriptions = self::descriptions();
		$sections     = [];

		foreach ( (array) ( $submenu['tools.php'] ?? [] ) as $index => $item ) {
			$slug = (string) ( $item[2] ?? '' );

			if ( '' === $slug || 'tools.php' === $slug || ! current_user_can( (string) ( $item[1] ?? 'manage_options' ) ) ) {
				continue;
			}

			$url   = str_contains( $slug, '.php' ) ? admin_url( $slug ) : admin_url( 'tools.php?page=' . $slug );
			$label = trim( wp_strip_all_tags( (string) preg_replace( '/<span\b[^>]*>.*?<\/span>/is', '', (string) $item[0] ) ) );

			$sections[] = [
				'id'          => 'tool-' . $index,
				'title'       => $label,
				'description' => $descriptions[ $slug ] ?? '',
				'fields'      => [],
				'actions'     => [
					[
						/* translators: %s: tool name. */
						'label' => sprintf( __( 'Open %s', 'admin-redesign-exploration' ), $label ),
						'href'  => $url,
					],
				],
			];
		}

		return $sections;
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		return [
			'title'             => $this->title(),
			'description'       => __( 'Everything for moving content in and out, checking how the site is doing, and handling personal data requests.', 'admin-redesign-exploration' ),
			'docs'              => 'https://wordpress.org/documentation/article/tools-screen/',
			'saveMode'          => 'none',
			'classicUrl'        => $this->get_classic_url(),
			'isMultisite'       => is_multisite(),
			'legacyElementId'   => self::LEGACY_ELEMENT_ID,
			'hasLegacySections' => (bool) has_action( 'tool_box' ),
			'settingsErrors'    => [],
			'sections'          => self::get_tool_sections(),
			'fields'            => [],
			'values'            => [],
		];
	}
}
