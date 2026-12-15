<?php
/**
 * The importer screens, framed as part of Tools → Import.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Constants;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * ImporterFrame module.
 *
 * An importer's screen (`admin.php?import=<id>`) is the importer plugin's own: core prints the
 * admin header, then calls whatever the plugin registered with `register_importer()`. This
 * plugin does not draw it. It already gets the classic frame (`ClassicChrome`), and it is under
 * Tools → Import in the menu, but nothing on the page leads back to the list of importers, so
 * this module prints a link above it, the way `TermEditReturnLink` does for a single term.
 *
 * It also marks the page with a body class, which `admin.css` uses for a light pass over what
 * importers commonly print (a title in an `h2`, a `.narrow` column, an upload form, the WordPress
 * Importer's author mapping). Only CSS, and only on core's classic building blocks: an importer
 * that prints something else is left as it is.
 *
 * On when the Import screen is: switching that off leaves the importers exactly as core shows
 * them.
 *
 * @package AdminRedesign\Admin
 */
class ImporterFrame implements ModuleInterface {

	use Module;

	/**
	 * Body class on an importer's screen.
	 *
	 * @var string
	 */
	public const BODY_CLASS = 'admin-redesign-importer';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && ListScreen::is_boot_supported() && Settings::is_enabled( Constants::SCREEN_IMPORT );
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_notices', [ $this, 'render' ] );
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ] );
		add_filter( 'admin_body_class', [ $this, 'add_body_class' ] );
	}

	/**
	 * Whether this request is an importer's screen.
	 *
	 * @return bool
	 */
	public static function is_importer_screen(): bool {
		global $pagenow;

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		return 'admin.php' === $pagenow && ! empty( $_GET['import'] ) && empty( $_GET['page'] ) && current_user_can( 'import' );
	}

	/**
	 * The link back to the importers, above the importer's own screen.
	 *
	 * @return void
	 */
	public function render(): void {
		if ( ! self::is_importer_screen() ) {
			return;
		}
		?>
		<div class="admin-redesign-term-return admin-redesign-importer-return">
			<a href="<?php echo esc_url( admin_url( 'import.php' ) ); ?>">
				<?php esc_html_e( '← All importers', 'admin-redesign-exploration' ); ?>
			</a>
		</div>
		<?php
	}

	/**
	 * The classic-screen stylesheet, which carries the link's style and the importer pass.
	 *
	 * @return void
	 */
	public function enqueue_styles(): void {
		if ( ! self::is_importer_screen() ) {
			return;
		}

		wp_enqueue_style(
			'admin-redesign-admin',
			ADMIN_REDESIGN_DIST_URL . 'css/admin-styles.css',
			[],
			ADMIN_REDESIGN_VERSION
		);
	}

	/**
	 * Mark an importer's screen.
	 *
	 * @param string $classes Space-separated body classes.
	 *
	 * @return string
	 */
	public function add_body_class( $classes ): string {
		return self::is_importer_screen() ? $classes . ' ' . self::BODY_CLASS : (string) $classes;
	}
}
