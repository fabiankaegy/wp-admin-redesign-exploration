<?php
/**
 * The About pages (What's New, Credits, Freedoms, Privacy, Get Involved) as one boot page.
 *
 * Their content is core's, and it changes with every release: the strings, the images, the
 * links, and the credits `wp_credits()` reads from WordPress.org. So none of it is copied here.
 * Core's file renders as usual (see AbstractAdoptedScreen) and the app takes what it prints: the
 * page's heading and tagline for the header, the tabs for the header's views row, and the
 * sections, which `admin.css` sets in the design system's type, spacing and colours. Each tab
 * keeps its own file and URL, and moving between them goes through the app shell.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * AboutScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class AboutScreen extends AbstractAdoptedScreen {

	/**
	 * The files, in core's tab order.
	 *
	 * @var string[]
	 */
	public const FILES = [ 'about.php', 'credits.php', 'freedoms.php', 'privacy.php', 'contribute.php' ];

	/**
	 * The file of this request when it is one of the About pages, else the first.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		$file = (string) ( $GLOBALS['pagenow'] ?? '' );

		return in_array( $file, self::FILES, true ) ? $file : self::FILES[0];
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_ABOUT;
	}

	/**
	 * Title: core's, for the page's own document title. The header reads the page's heading.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'About WordPress' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Every logged-in user can open them.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'read';
	}

	/**
	 * Which screen of the page.
	 *
	 * @return string
	 */
	protected function screen_id(): string {
		return 'about';
	}

	/**
	 * Every About page joins the shell, not only the one this request is for.
	 *
	 * @return void
	 */
	public function register(): void {
		parent::register();

		if ( is_admin() && $this->is_boot_supported() && \AdminRedesign\Settings::is_enabled( $this->screen_key() ) ) {
			add_filter( 'admin_redesign_shell_files', fn ( array $files ): array => array_values( array_unique( [ ...$files, ...self::FILES ] ) ) );
		}
	}

	/**
	 * The page's own: nothing yet, everything else is core's markup.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		return [
			'file' => $this->screen_file(),
		];
	}
}
