<?php
/**
 * The way back from the classic list.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Admin\BootPages\TermsScreen;
use AdminRedesign\Lists;
use AdminRedesign\Settings;
use AdminRedesign\TermLists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * ClassicListNotice module.
 *
 * `?classic=1` is a one-way door without this. The DataViews screen offers a "Classic view"
 * link; the classic table it lands on had no way back short of editing the URL, which is a
 * poor answer for an editor who took the escape hatch to do one thing the classic table
 * still does better.
 *
 * Serves both classic tables — `edit.php` for a post type and `edit-tags.php` for a taxonomy —
 * because the problem and the answer are identical on each, and the only thing that differs is
 * which registry knows where to send them.
 *
 * Only shown where there is somewhere to go: a registered, enabled post type or taxonomy on a
 * build with boot support. On a site with the DataViews screen switched off, the classic table is
 * not an escape hatch — it is the list — and saying otherwise would be noise.
 *
 * @package AdminRedesign\Admin
 */
class ClassicListNotice implements ModuleInterface {

	use Module;

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && ListScreen::is_boot_supported();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_notices', [ $this, 'render' ] );
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ] );
	}

	/**
	 * Print the switch bar on a classic list that has a DataViews counterpart.
	 *
	 * @return void
	 */
	public function render(): void {
		$url = $this->target_for_current_screen();

		if ( '' === $url ) {
			return;
		}

		?>
		<div class="admin-redesign-classic-switch">
			<p>
				<a href="<?php echo esc_url( $url ); ?>">
					<?php esc_html_e( 'Switch to the DataViews list', 'admin-redesign-exploration' ); ?>
				</a>
			</p>
			<p class="admin-redesign-classic-switch__hint">
				<?php esc_html_e( 'You are viewing the classic table.', 'admin-redesign-exploration' ); ?>
			</p>
		</div>
		<?php
	}

	/**
	 * Enqueue the classic-list stylesheet, only where the bar renders.
	 *
	 * @return void
	 */
	public function enqueue_styles(): void {
		if ( '' === $this->target_for_current_screen() ) {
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
	 * The DataViews page this request's classic table has a counterpart at, or an empty string.
	 *
	 * A URL rather than a config, because the two screen bases resolve through different registries
	 * to differently shaped configs and the only thing the caller wants out of either is where to
	 * send the actor.
	 *
	 * @return string
	 */
	private function target_for_current_screen(): string {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;

		if ( null === $screen ) {
			return '';
		}

		if ( 'edit' === $screen->base ) {
			$post_type = (string) $screen->post_type;

			if ( '' === $post_type || ! Settings::is_enabled( $post_type ) ) {
				return '';
			}

			$config = Lists::registry()->get( $post_type );

			return null === $config ? '' : ListScreen::get_page_url( $config );
		}

		if ( 'edit-tags' === $screen->base ) {
			$taxonomy = (string) $screen->taxonomy;

			if ( '' === $taxonomy || ! Settings::is_enabled( Settings::taxonomy_key( $taxonomy ) ) ) {
				return '';
			}

			$config = TermLists::registry()->get( $taxonomy );

			return null === $config ? '' : TermsScreen::get_page_url( $config );
		}

		return '';
	}
}
