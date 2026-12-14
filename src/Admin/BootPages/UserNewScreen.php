<?php
/**
 * Users → Add User as a boot page, rendered in place on `user-new.php`.
 *
 * Drawn by the generic settings page from a schema, and saved like Profile: through core's own
 * `createuser` form and handler, with whatever plugins print on `user_new_form` in the same
 * form, so the fields they add and the `user_register` callbacks that save them keep working.
 * Core answers errors by drawing its form again in the same POST; a save from this page comes
 * back to it instead, with each error under its field and the values kept.
 *
 * Multisite keeps the classic screen: there the page also adds existing people to the site,
 * with an invitation flow of its own.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Error;

/**
 * UserNewScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class UserNewScreen extends AbstractInPlaceScreen {

	/**
	 * POST field that marks a save as coming from this page.
	 *
	 * @var string
	 */
	public const MARKER = 'admin_redesign_user_new';

	/**
	 * Id of the element holding the server-rendered form.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-user-new-form';

	/**
	 * Query arg the page comes back with after a save that had errors.
	 *
	 * @var string
	 */
	private const ERRORS_ARG = 'admin_redesign_errors';

	/**
	 * Fields whose submitted values are kept when a save comes back with errors.
	 *
	 * @var string[]
	 */
	private const KEPT_FIELDS = [ 'user_login', 'email', 'first_name', 'last_name', 'url', 'role', 'locale' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'user-new.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_USER_NEW;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Add User' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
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
		return 'create_users';
	}

	/**
	 * Under Users.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'users.php';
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
	 * Send a save from this page back to it when it has errors.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_action( 'user_profile_update_errors', [ $this, 'return_errors' ], PHP_INT_MAX, 2 );
	}

	/**
	 * A save from this page with errors: keep them and the submitted values, and go back.
	 *
	 * @param WP_Error $errors Errors.
	 * @param bool     $update Whether this updates someone (never, from this page).
	 *
	 * @return void
	 */
	public function return_errors( $errors, $update ): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- core checked the nonce before edit_user().
		if ( $update || empty( $_POST[ self::MARKER ] ) || ! $errors instanceof WP_Error || ! $errors->has_errors() ) {
			return;
		}

		$payload = [
			'errors' => [],
			'values' => [],
		];

		foreach ( $errors->get_error_codes() as $code ) {
			$data  = $errors->get_error_data( $code );
			$field = is_array( $data ) && ! empty( $data['form-field'] ) ? (string) $data['form-field'] : (string) $code;

			foreach ( $errors->get_error_messages( $code ) as $message ) {
				$payload['errors'][] = [
					'field'   => $field,
					'message' => wp_strip_all_tags( preg_replace( '/^<strong>[^<]*<\/strong>\s*/', '', (string) $message ) ),
				];
			}
		}

		// phpcs:disable WordPress.Security.NonceVerification.Missing -- core checked the nonce before edit_user().
		foreach ( self::KEPT_FIELDS as $field ) {
			if ( isset( $_POST[ $field ] ) ) {
				$payload['values'][ $field ] = sanitize_text_field( wp_unslash( (string) $_POST[ $field ] ) );
			}
		}

		$payload['values']['send_user_notification'] = ! empty( $_POST['send_user_notification'] );
		// phpcs:enable WordPress.Security.NonceVerification.Missing

		set_transient( self::errors_key(), $payload, MINUTE_IN_SECONDS );

		wp_safe_redirect( add_query_arg( self::ERRORS_ARG, '1', admin_url( 'user-new.php' ) ) );
		exit;
	}

	/**
	 * Transient key for a save's errors, per editor.
	 *
	 * @return string
	 */
	private static function errors_key(): string {
		return 'admin_redesign_user_new_errors_' . get_current_user_id();
	}

	/**
	 * Core's form, with its hidden fields and whatever plugins print on `user_new_form`.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<form method="post" name="createuser" id="createuser" action="<?php echo esc_url( admin_url( 'user-new.php' ) ); ?>" novalidate="novalidate"
				<?php
				/** This action is documented in wp-admin/user-new.php */
				do_action( 'user_new_form_tag' );
				?>
			>
				<input name="action" type="hidden" value="createuser" />
				<?php wp_nonce_field( 'create-user', '_wpnonce_create-user' ); ?>
				<input type="hidden" name="createuser" value="1" />
				<input type="hidden" name="<?php echo esc_attr( self::MARKER ); ?>" value="1" />
				<?php
				ob_start();
				/** This action is documented in wp-admin/user-new.php */
				do_action( 'user_new_form', 'add-new-user' );
				LegacySection::render_split(
					(string) ob_get_clean(),
					__( 'More settings', 'admin-redesign-exploration' ),
					'<p>' . esc_html__( 'Added to this screen by your plugins.', 'admin-redesign-exploration' ) . '</p>'
				);
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * The schema, and what the page needs around it.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		if ( ! function_exists( 'get_editable_roles' ) ) {
			require_once ABSPATH . 'wp-admin/includes/user.php';
		}

		$roles = [];

		foreach ( get_editable_roles() as $role => $details ) {
			$roles[] = [
				'value' => (string) $role,
				'label' => translate_user_role( $details['name'] ),
			];
		}

		$fields = [
			[
				'id'          => 'user_login',
				'label'       => __( 'Username', 'admin-redesign-exploration' ),
				'description' => __( 'Required. It cannot be changed later.', 'admin-redesign-exploration' ),
				'type'        => 'text',
			],
			[
				'id'          => 'email',
				'label'       => __( 'Email', 'admin-redesign-exploration' ),
				'description' => __( 'Required.', 'admin-redesign-exploration' ),
				'type'        => 'email',
			],
			[
				'id'    => 'first_name',
				'label' => __( 'First name', 'admin-redesign-exploration' ),
				'type'  => 'text',
			],
			[
				'id'    => 'last_name',
				'label' => __( 'Last name', 'admin-redesign-exploration' ),
				'type'  => 'text',
			],
			[
				'id'    => 'url',
				'label' => __( 'Website', 'admin-redesign-exploration' ),
				'type'  => 'url',
			],
			[
				'id'       => 'role',
				'label'    => __( 'Role', 'admin-redesign-exploration' ),
				'type'     => 'select',
				'elements' => $roles,
			],
			[
				'id'          => 'pass1',
				'label'       => __( 'Password', 'admin-redesign-exploration' ),
				'description' => __( 'A strong password is filled in for you. They can change it after signing in.', 'admin-redesign-exploration' ),
				'type'        => 'password',
				'postAs'      => [ 'pass1', 'pass2' ],
			],
			[
				'id'          => 'send_user_notification',
				'label'       => __( 'Send the new user an email about their account', 'admin-redesign-exploration' ),
				'description' => __( 'It includes a link to set a password.', 'admin-redesign-exploration' ),
				'type'        => 'boolean',
				'post'        => [
					'on'  => '1',
					'off' => null,
				],
			],
		];

		$values = [
			'user_login'             => '',
			'email'                  => '',
			'first_name'             => '',
			'last_name'              => '',
			'url'                    => '',
			'role'                   => (string) get_option( 'default_role' ),
			'pass1'                  => wp_generate_password( 24 ),
			'send_user_notification' => true,
		];

		$account_fields = [ 'user_login', 'email', [ 'first_name', 'last_name' ], 'url' ];
		$language       = ProfileScreen::get_language_field( 'site-default' );

		if ( $language ) {
			$fields[]         = $language['field'];
			$values['locale'] = $language['value'];
			$account_fields[] = 'locale';
		}

		$errors = [];

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a flag; the payload is per editor.
		if ( isset( $_GET[ self::ERRORS_ARG ] ) ) {
			$kept = get_transient( self::errors_key() );
			delete_transient( self::errors_key() );

			if ( is_array( $kept ) ) {
				$errors = (array) ( $kept['errors'] ?? [] );
				$values = array_merge( $values, array_intersect_key( (array) ( $kept['values'] ?? [] ), $values ) );
			}
		}

		return [
			'title'             => $this->title(),
			'description'       => __( 'Create an account for someone and choose what they can do on the site.', 'admin-redesign-exploration' ),
			'docs'              => 'https://wordpress.org/documentation/article/users-add-new-screen/',
			'saveMode'          => 'classic',
			'saveLabel'         => __( 'Add user', 'admin-redesign-exploration' ),
			'classicUrl'        => $this->get_classic_url(),
			'isMultisite'       => false,
			'legacyElementId'   => self::LEGACY_ELEMENT_ID,
			'hasLegacySections' => true,
			'settingsErrors'    => [],
			'errors'            => $errors,
			'sections'          => [
				[
					'id'          => 'account',
					'title'       => __( 'Account', 'admin-redesign-exploration' ),
					'description' => __( 'Who the account is for. The username and email are how they sign in.', 'admin-redesign-exploration' ),
					'fields'      => $account_fields,
				],
				[
					'id'          => 'access',
					'title'       => __( 'Access', 'admin-redesign-exploration' ),
					'description' => __( 'What they can do, and how they get in for the first time.', 'admin-redesign-exploration' ),
					'link'        => [
						'text' => __( 'Learn about roles', 'admin-redesign-exploration' ),
						'url'  => 'https://wordpress.org/documentation/article/roles-and-capabilities/',
					],
					'fields'      => [ 'role', 'pass1', 'send_user_notification' ],
				],
			],
			'fields'            => $fields,
			'values'            => $values,
		];
	}
}
