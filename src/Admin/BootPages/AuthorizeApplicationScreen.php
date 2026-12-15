<?php
/**
 * Authorize Application (`authorize-application.php`) as a boot page.
 *
 * An app sends someone here to ask for an application password. Everything that decides
 * whether the request may go ahead stays core's, because core's file still runs (see
 * AbstractAdoptedScreen): the request is validated (`wp_is_authorize_application_password_request_valid()`),
 * Basic Auth and availability are checked, and any failure ends in core's `wp_die()` before
 * the page is printed. The page then draws the request from the values core settled on, and
 * approving or rejecting does what core's `auth-app.js` does, through the same REST route and
 * the same `wp.hooks` filters and actions, so a plugin listening to them keeps working.
 *
 * A POST is core's no-JavaScript path, and core answers it (the password, or a redirect).
 * What plugins print on `wp_authorize_application_password_form` is moved into the page.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * AuthorizeApplicationScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class AuthorizeApplicationScreen extends AbstractAdoptedScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'authorize-application.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_AUTHORIZE_APPLICATION;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Authorize Application' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Any account can be asked for a password; core checks whether this one may have one.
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
		return 'authorize';
	}

	/**
	 * A request carries its parameters in the URL: always a page load.
	 *
	 * @return bool
	 */
	protected function joins_shell(): bool {
		return false;
	}

	/**
	 * The classic screen for this same request.
	 *
	 * @return string
	 */
	public function get_classic_url(): string {
		$uri = isset( $_SERVER['REQUEST_URI'] ) ? esc_url_raw( wp_unslash( $_SERVER['REQUEST_URI'] ) ) : admin_url( $this->screen_file() );

		return add_query_arg( 'classic', '1', $uri );
	}

	/**
	 * The request as core settled it. Read on the page's `_init`, inside core's admin header:
	 * core's file has validated the request by then, and its values are globals because the
	 * file is the request's entry script.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		$app_name    = (string) ( $GLOBALS['app_name'] ?? '' );
		$app_id      = (string) ( $GLOBALS['app_id'] ?? '' );
		$success_url = $GLOBALS['success_url'] ?? null;
		$reject_url  = $GLOBALS['reject_url'] ?? null;
		$user        = wp_get_current_user();

		return [
			'appName'      => $app_name,
			'appId'        => $app_id,
			'siteUrl'      => site_url(),
			'userLogin'    => $user->user_login,
			'successUrl'   => $success_url ? (string) $success_url : null,
			'rejectUrl'    => $reject_url ? (string) $reject_url : null,
			// Where each button goes, written out as core's screen writes it.
			'approveShown' => $success_url
				? add_query_arg(
					[
						'site_url'   => site_url(),
						'user_login' => $user->user_login,
						'password'   => '[------]',
					],
					$success_url
				)
				: null,
			'dashboardUrl' => admin_url(),
			'profileUrl'   => admin_url( 'profile.php#application-passwords-section' ),
		];
	}
}
