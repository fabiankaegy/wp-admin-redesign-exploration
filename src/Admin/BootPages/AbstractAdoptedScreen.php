<?php
/**
 * A core admin screen that keeps rendering itself, with a boot page drawn over it.
 *
 * The in-place screens print their boot page and exit before core's file runs. The screens
 * here can't: their content is core's own and changes with every release (the About pages),
 * or the file handles a request before it draws anything (Authorize Application creates the
 * password, `options.php` saves), or plugins print into it. So core's file runs as it always
 * does, POST handling, nonces, `wp_die()` checks and hooks included, and the boot page is
 * printed inside it: on `all_admin_notices`, the last thing `admin-header.php` does before core
 * prints its own markup. The generated page hides every other `div` in `#wpbody-content`, so
 * core's markup stays in the document, out of sight, for the app to read and adopt. Without
 * JavaScript the boot page never starts and core's own screen is what shows.
 *
 * Every screen here is drawn by one boot page, `admin-redesign-core-pages`, which picks what
 * to draw from the config's `screen`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * AbstractAdoptedScreen.
 *
 * @package AdminRedesign\Admin\BootPages
 */
abstract class AbstractAdoptedScreen extends AbstractInPlaceScreen {

	/**
	 * The boot page every adopted screen is drawn by.
	 *
	 * @var string
	 */
	public const PAGE = 'admin-redesign-core-pages';

	/**
	 * Which of the page's screens draws this one, e.g. `about`.
	 *
	 * @return string
	 */
	abstract protected function screen_id(): string;

	/**
	 * The screen's own part of the payload.
	 *
	 * @return array<string, mixed>
	 */
	abstract protected function get_screen_config(): array;

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return self::PAGE;
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignCorePage';
	}

	/**
	 * Mark the request as the page's, and print the page inside core's own screen.
	 *
	 * Runs on `load-{file}`, after every other callback. Nothing is printed and nothing exits
	 * here: core's file goes on as usual, and its header prints the page on `all_admin_notices`.
	 *
	 * @return void
	 */
	public function take_over(): void {
		if ( ! $this->should_take_over() ) {
			return;
		}

		$this->is_taking_over = true;

		add_action( 'all_admin_notices', [ $this, 'print_page' ], PHP_INT_MAX );
	}

	/**
	 * Print the boot page's mount, ahead of core's own markup.
	 *
	 * @return void
	 */
	public function print_page(): void {
		// See AbstractInPlaceScreen::take_over(): common.js moves notices after this marker.
		echo '<hr class="wp-header-end" hidden />';

		call_user_func( $this->render_function() );

		// As AbstractInPlaceScreen::take_over(): keep the no-JavaScript notice in its wrapper.
		echo '<script>document.querySelectorAll(".hide-if-js .notice").forEach(function(n){n.classList.add("inline");});</script>';
	}

	/**
	 * The whole payload: what every adopted screen shares, then the screen's own.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		return array_merge(
			[
				'screen'     => $this->screen_id(),
				'title'      => $this->title(),
				'classicUrl' => $this->get_classic_url(),
			],
			$this->get_screen_config()
		);
	}
}
