<?php
/**
 * Users → All Users as a boot page, rendered in place on `users.php`.
 *
 * A DataViews table over core's `/wp/v2/users` (the `root/user` entity): paged, searched,
 * sorted and filtered by role on the server, since a site can have any number of people. What
 * that endpoint leaves out is added here:
 *
 * - The views above the table (All, then one per role, with counts) come from `count_users()`,
 *   which is what the classic screen's links count.
 * - How many posts each person has written, as a REST field, so it is paged with the rows.
 * - Plugin columns and row actions. Their filters (`manage_users_columns`,
 *   `manage_users_custom_column`, `user_row_actions`) are added by plugins for the admin, often
 *   only when `is_admin()` is true, which a REST request is not. So the column headers are read
 *   while this screen renders, and the cells and row links for the rows on screen come from an
 *   admin-ajax request, which is admin context.
 * - Sending a password reset, which has no REST route in core: this screen's own, calling
 *   `retrieve_password()` like the classic bulk action does.
 *
 * Multisite keeps the classic screen: there a site's list removes people from the site rather
 * than deleting them, which is a different operation.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_User;

/**
 * UsersScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class UsersScreen extends AbstractInPlaceScreen {

	/**
	 * Admin-ajax action that returns plugin cells and row links for some users.
	 *
	 * @var string
	 */
	public const EXTRAS_ACTION = 'admin_redesign_user_extras';

	/**
	 * REST field with a person's post count.
	 *
	 * @var string
	 */
	public const POST_COUNT_FIELD = 'admin_redesign_post_count';

	/**
	 * Core's own columns, which the app draws itself.
	 *
	 * @var string[]
	 */
	private const CORE_COLUMNS = [ 'cb', 'username', 'name', 'email', 'role', 'posts' ];

	/**
	 * Results of a classic action the app can confirm; any other `update` is left to the classic
	 * screen, which knows how to explain it.
	 *
	 * @var string[]
	 */
	private const KNOWN_UPDATES = [ 'add', 'del', 'del_many', 'promote', 'resetpassword' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'users.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_USERS;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Users' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-users';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignUsers';
	}

	/**
	 * Same as the classic menu item.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'list_users';
	}

	/**
	 * Not on multisite (see the class docblock).
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return parent::can_register() && ! is_multisite();
	}

	/**
	 * Only the plain list, or one coming back from an action the app can confirm.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		foreach ( [ 'action', 'action2', 'users', 'user', 'new_role', 'changeit' ] as $arg ) {
			if ( isset( $_GET[ $arg ] ) && '' !== $_GET[ $arg ] && '-1' !== $_GET[ $arg ] ) {
				return false;
			}
		}

		if ( isset( $_GET['update'] ) && ! in_array( sanitize_key( wp_unslash( $_GET['update'] ) ), self::KNOWN_UPDATES, true ) ) {
			return false;
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return true;
	}

	/**
	 * REST field, ajax handler and the password reset route.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_action( 'rest_api_init', [ $this, 'register_rest' ] );
		add_action( 'wp_ajax_' . self::EXTRAS_ACTION, [ $this, 'ajax_extras' ] );
	}

	/**
	 * The post count field and the password reset route.
	 *
	 * @return void
	 */
	public function register_rest(): void {
		register_rest_field(
			'user',
			self::POST_COUNT_FIELD,
			[
				'get_callback' => static function ( array $user ): ?int {
					return current_user_can( 'list_users' ) ? (int) count_user_posts( (int) $user['id'], 'post', false ) : null;
				},
				'schema'       => [
					'type'     => [ 'integer', 'null' ],
					'context'  => [ 'edit' ],
					'readonly' => true,
				],
			]
		);

		self::register_password_reset_route();
	}

	/**
	 * The password reset route, which Edit User uses too. Registered once.
	 *
	 * @return void
	 */
	public static function register_password_reset_route(): void {
		static $registered = false;

		if ( $registered ) {
			return;
		}

		$registered = true;

		register_rest_route(
			Constants::REST_NAMESPACE,
			'/users/(?P<id>\d+)/password-reset',
			[
				'methods'             => 'POST',
				'callback'            => [ self::class, 'rest_password_reset' ],
				'permission_callback' => static function ( WP_REST_Request $request ): bool {
					return current_user_can( 'edit_user', (int) $request['id'] );
				},
			]
		);
	}

	/**
	 * Send a password reset link, as the classic bulk action does.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_password_reset( WP_REST_Request $request ) {
		$user = get_userdata( (int) $request['id'] );

		if ( ! $user instanceof WP_User ) {
			return new WP_Error( 'rest_user_invalid_id', __( 'Invalid user ID.' ), [ 'status' => 404 ] ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		$result = retrieve_password( $user->user_login );

		if ( is_wp_error( $result ) ) {
			// Core's message is markup for its own login screen; a snackbar shows text.
			return new WP_Error( $result->get_error_code(), wp_strip_all_tags( $result->get_error_message() ), [ 'status' => 500 ] );
		}

		return new WP_REST_Response( [ 'sent' => true ] );
	}

	/**
	 * Plugin cells and row links for the users on screen.
	 *
	 * @return void
	 */
	public function ajax_extras(): void {
		check_ajax_referer( self::EXTRAS_ACTION );

		if ( ! current_user_can( 'list_users' ) ) {
			wp_send_json_error( null, 403 );
		}

		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- cast to integers.
		$ids     = array_filter( array_map( 'intval', (array) wp_unslash( $_POST['ids'] ?? [] ) ) );
		$columns = array_keys( self::get_plugin_columns() );
		$extras  = [];

		foreach ( array_slice( $ids, 0, 200 ) as $id ) {
			$user = get_userdata( $id );

			if ( ! $user instanceof WP_User ) {
				continue;
			}

			$cells = [];

			foreach ( $columns as $column ) {
				/** This filter is documented in wp-admin/includes/class-wp-users-list-table.php */
				$cells[ $column ] = (string) apply_filters( 'manage_users_custom_column', '', $column, $id );
			}

			$extras[ $id ] = [
				'columns' => $cells,
				/** This filter is documented in wp-admin/includes/class-wp-users-list-table.php */
				'actions' => self::parse_links( (array) apply_filters( 'user_row_actions', [], $user ) ),
			];
		}

		wp_send_json_success( $extras );
	}

	/**
	 * Columns plugins add to the classic list, id => label.
	 *
	 * @return array<string, string>
	 */
	private static function get_plugin_columns(): array {
		/** This filter is documented in wp-admin/includes/class-wp-users-list-table.php */
		$columns = (array) apply_filters( 'manage_users_columns', array_fill_keys( self::CORE_COLUMNS, '' ) );
		$plugin  = [];

		foreach ( $columns as $id => $label ) {
			if ( ! in_array( $id, self::CORE_COLUMNS, true ) ) {
				$plugin[ (string) $id ] = wp_strip_all_tags( (string) $label );
			}
		}

		return $plugin;
	}

	/**
	 * Row links as label and URL. A link that is not a plain anchor (a form, a script) is left out.
	 *
	 * @param array<string, string> $links Row action HTML, keyed by action.
	 *
	 * @return array<int, array{id: string, label: string, url: string}>
	 */
	private static function parse_links( array $links ): array {
		$parsed = [];

		foreach ( $links as $id => $html ) {
			if ( ! preg_match( '/<a\s[^>]*href=(["\'])(.*?)\1[^>]*>(.*?)<\/a>/is', (string) $html, $match ) ) {
				continue;
			}

			$url   = html_entity_decode( $match[2], ENT_QUOTES );
			$label = trim( wp_strip_all_tags( $match[3] ) );

			if ( '' === $label || '' === $url || 0 === stripos( $url, 'javascript:' ) || '#' === $url[0] ) {
				continue;
			}

			$parsed[] = [
				'id'    => (string) $id,
				'label' => $label,
				'url'   => esc_url_raw( $url ),
			];
		}

		return $parsed;
	}

	/**
	 * Roles as elements, in the order core lists them, with how many people have each.
	 *
	 * @return array<int, array{value: string, label: string, count: int}>
	 */
	private static function get_role_elements(): array {
		$counts   = count_users();
		$elements = [];

		foreach ( wp_roles()->get_names() as $role => $name ) {
			$elements[] = [
				'value' => (string) $role,
				'label' => translate_user_role( $name ),
				'count' => (int) ( $counts['avail_roles'][ $role ] ?? 0 ),
			];
		}

		return $elements;
	}

	/**
	 * Roles the current person may give, for the change-role action.
	 *
	 * @return string[]
	 */
	private static function get_editable_roles(): array {
		if ( ! function_exists( 'get_editable_roles' ) ) {
			require_once ABSPATH . 'wp-admin/includes/user.php';
		}

		return array_keys( get_editable_roles() );
	}

	/**
	 * The message for a classic action this request comes back from.
	 *
	 * @return array{text: string, editUrl?: string}|null
	 */
	private static function get_update_message(): ?array {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading a result, not acting on it.
		$update = isset( $_GET['update'] ) ? sanitize_key( wp_unslash( $_GET['update'] ) ) : '';
		$count  = isset( $_GET['delete_count'] ) ? (int) $_GET['delete_count'] : 0;
		$id     = isset( $_GET['id'] ) ? (int) $_GET['id'] : 0;
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		switch ( $update ) {
			case 'add':
				$message = [ 'text' => __( 'New user created.' ) ];

				if ( $id && current_user_can( 'edit_user', $id ) ) {
					$message['editUrl'] = admin_url( 'user-edit.php?user_id=' . $id );
				}

				return $message;
			case 'del':
			case 'del_many':
				/* translators: %s: Number of users. */
				return [ 'text' => 1 === $count ? __( 'User deleted.' ) : sprintf( _n( '%s user deleted.', '%s users deleted.', $count ), number_format_i18n( $count ) ) ];
			case 'promote':
				return [ 'text' => __( 'Changed roles.' ) ];
			case 'resetpassword':
				return [ 'text' => __( 'Password reset link sent.' ) ];
		}
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		return null;
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		return [
			'title'           => $this->title(),
			'classicUrl'      => $this->get_classic_url(),
			'newUrl'          => current_user_can( 'create_users' ) ? admin_url( 'user-new.php' ) : '',
			'currentUserId'   => get_current_user_id(),
			'roles'           => self::get_role_elements(),
			'noRoleCount'     => (int) ( count_users()['avail_roles']['none'] ?? 0 ),
			'editableRoles'   => current_user_can( 'promote_users' ) ? self::get_editable_roles() : [],
			'pluginColumns'   => self::get_plugin_columns(),
			'extras'          => [
				'url'    => admin_url( 'admin-ajax.php' ),
				'action' => self::EXTRAS_ACTION,
				'nonce'  => wp_create_nonce( self::EXTRAS_ACTION ),
			],
			'postCountField'  => self::POST_COUNT_FIELD,
			'resetPath'       => '/' . Constants::REST_NAMESPACE . '/users/%d/password-reset',
			'postsUrl'        => admin_url( 'edit.php?author=%d' ),
			'capabilities'    => [
				'delete'  => current_user_can( 'delete_users' ),
				'promote' => current_user_can( 'promote_users' ),
			],
			'message'         => self::get_update_message(),
		];
	}
}
