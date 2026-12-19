<?php
/**
 * The front end as the Site structure screen previews it.
 *
 * The screen shows the selected page in a frame beside the list. A request carrying the preview
 * flag from someone who can manage the site menu drops the admin bar, so the frame shows the
 * page as a visitor sees it.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * PreviewFrame.
 *
 * @package AdminRedesign\SiteMenu
 */
class PreviewFrame implements ModuleInterface {

	use Module;

	/**
	 * Query argument the screen adds to every URL it previews.
	 *
	 * @var string
	 */
	public const QUERY_ARG = 'site-structure-preview';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ! is_admin();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_filter( 'show_admin_bar', [ $this, 'hide_admin_bar' ] );
	}

	/**
	 * No admin bar in the screen's preview frame.
	 *
	 * @param bool $show Whether the admin bar shows.
	 *
	 * @return bool
	 */
	public function hide_admin_bar( bool $show ): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- a display flag, nothing is changed.
		if ( isset( $_GET[ self::QUERY_ARG ] ) && current_user_can( 'edit_theme_options' ) ) {
			return false;
		}

		return $show;
	}
}
