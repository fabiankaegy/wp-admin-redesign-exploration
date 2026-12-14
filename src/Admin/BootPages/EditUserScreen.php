<?php
/**
 * Edit User: the Profile boot page on `user-edit.php`, for someone else's account. See
 * `ProfileScreen`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * EditUserScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class EditUserScreen extends ProfileScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'user-edit.php';
	}

	/**
	 * The person named in the request.
	 *
	 * @return int
	 */
	protected function user_id(): int {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading which account to show.
		return isset( $_GET['user_id'] ) ? absint( $_GET['user_id'] ) : 0;
	}

	/**
	 * All Users, for people who can edit others.
	 *
	 * @return string
	 */
	protected function submenu_file(): string {
		return current_user_can( 'edit_users' ) && ! $this->is_profile() ? 'users.php' : 'profile.php';
	}

	/**
	 * Only for an account that exists.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		return $this->user_id() > 0 && false !== get_userdata( $this->user_id() ) && parent::is_main_view();
	}

	/**
	 * Profile registers the shared hooks.
	 *
	 * @return void
	 */
	protected function register_extra(): void {}

	/**
	 * The classic screen for the same person.
	 *
	 * @return string
	 */
	public function get_classic_url(): string {
		return add_query_arg(
			[
				'user_id' => $this->user_id(),
				'classic' => '1',
			],
			admin_url( 'user-edit.php' )
		);
	}
}
