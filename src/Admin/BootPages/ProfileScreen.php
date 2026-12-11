<?php
/**
 * Profile as a boot page, rendered in place on `profile.php`. `EditUserScreen` is the same page
 * on `user-edit.php`.
 *
 * It saves the classic way, through core's own form and handler, because that is where plugins
 * extend it: they print their fields on `show_user_profile` / `edit_user_profile` and
 * `personal_options`, add attributes on `user_edit_form_tag`, and save on
 * `personal_options_update` / `edit_user_profile_update` from the raw POST. So the page prints
 * core's form with core's hidden fields and every plugin's output in it, split into sections at
 * the plugins' headings. The app writes its own fields into that form under core's names and
 * submits it to the same file the classic screen does.
 *
 * Core answers a save with errors by drawing the classic form again in the same POST request.
 * For a save from this page the errors and the submitted values are kept for a minute and the
 * request goes back to the page instead, which puts each error under its field. Core has
 * stopped the save at that point either way.
 *
 * What the classic screen does with JavaScript has its own sections here: logging out other
 * sessions (core's `destroy-sessions` AJAX action) and application passwords (core's REST
 * routes).
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Error;
use WP_Session_Tokens;
use WP_User;

/**
 * ProfileScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ProfileScreen extends AbstractInPlaceScreen {

	/**
	 * POST field that marks a save as coming from this page.
	 *
	 * @var string
	 */
	public const MARKER = 'admin_redesign_profile';

	/**
	 * Id of the element holding the server-rendered form.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-profile-form';

	/**
	 * Query arg the page comes back with after a save that had errors.
	 *
	 * @var string
	 */
	private const ERRORS_ARG = 'admin_redesign_errors';

	/**
	 * Core fields whose submitted values are kept when a save comes back with errors.
	 *
	 * @var string[]
	 */
	private const KEPT_FIELDS = [ 'first_name', 'last_name', 'nickname', 'display_name', 'email', 'url', 'description', 'role', 'locale', 'admin_color' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'profile.php';
	}

	/**
	 * Settings record key, shared with Edit User.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_PROFILE;
	}

	/**
	 * The person being edited.
	 *
	 * @return int
	 */
	protected function user_id(): int {
		return get_current_user_id();
	}

	/**
	 * Whether this is the person's own profile.
	 *
	 * @return bool
	 */
	protected function is_profile(): bool {
		return $this->user_id() === get_current_user_id();
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		if ( $this->is_profile() ) {
			return __( 'Profile' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		$user = get_userdata( $this->user_id() );

		/* translators: %s: User's display name. */
		return sprintf( __( 'Edit User %s' ), $user instanceof WP_User ? $user->display_name : '' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-profile';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignProfile';
	}

	/**
	 * Everyone has a profile.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'read';
	}

	/**
	 * Users, for people who can see the list; Profile otherwise.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return current_user_can( 'list_users' ) ? 'users.php' : 'profile.php';
	}

	/**
	 * Profile.
	 *
	 * @return string
	 */
	protected function submenu_file(): string {
		return 'profile.php';
	}

	/**
	 * Not the email confirmation links, which core handles and redirects.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		foreach ( [ 'action', 'newuseremail', 'dismiss' ] as $arg ) {
			if ( ! empty( $_GET[ $arg ] ) ) {
				return false;
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return current_user_can( 'edit_user', $this->user_id() );
	}

	/**
	 * Send a save from this page back to it when it has errors.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_action( 'user_profile_update_errors', [ $this, 'return_errors' ], PHP_INT_MAX, 3 );
		add_action( 'rest_api_init', [ UsersScreen::class, 'register_password_reset_route' ] );
	}

	/**
	 * A save from this page with errors: keep them and the submitted values, and go back.
	 *
	 * @param WP_Error $errors Errors.
	 * @param bool     $update Whether this is an update (always, from this page).
	 * @param object   $user   The user being saved.
	 *
	 * @return void
	 */
	public function return_errors( $errors, $update, $user ): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- core checked the nonce before edit_user().
		if ( ! $update || empty( $_POST[ self::MARKER ] ) || ! $errors instanceof WP_Error || ! $errors->has_errors() ) {
			return;
		}

		$user_id = (int) ( $user->ID ?? 0 );
		$payload = [
			'errors' => [],
			'values' => [],
		];

		foreach ( $errors->get_error_codes() as $code ) {
			$data  = $errors->get_error_data( $code );
			$field = is_array( $data ) && ! empty( $data['form-field'] ) ? (string) $data['form-field'] : (string) $code;

			foreach ( $errors->get_error_messages( $code ) as $message ) {
				$payload['errors'][] = [
					'field'   => 'pass1' === $field ? 'pass1' : $field,
					'message' => wp_strip_all_tags( preg_replace( '/^<strong>[^<]*<\/strong>\s*/', '', (string) $message ) ),
				];
			}
		}

		// phpcs:disable WordPress.Security.NonceVerification.Missing -- core checked the nonce before edit_user().
		foreach ( self::KEPT_FIELDS as $field ) {
			if ( isset( $_POST[ $field ] ) ) {
				$payload['values'][ $field ] = sanitize_textarea_field( wp_unslash( (string) $_POST[ $field ] ) );
			}
		}

		foreach ( array_keys( wp_get_user_contact_methods( $user ) ) as $method ) {
			if ( isset( $_POST[ $method ] ) ) {
				$payload['values'][ $method ] = sanitize_text_field( wp_unslash( (string) $_POST[ $method ] ) );
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Missing

		set_transient( self::errors_key( $user_id ), $payload, MINUTE_IN_SECONDS );

		$url = get_current_user_id() === $user_id ? admin_url( 'profile.php' ) : admin_url( 'user-edit.php?user_id=' . $user_id );

		wp_safe_redirect( add_query_arg( self::ERRORS_ARG, '1', $url ) );
		exit;
	}

	/**
	 * Transient key for a save's errors: per editor and per person edited.
	 *
	 * @param int $user_id Person edited.
	 *
	 * @return string
	 */
	private static function errors_key( int $user_id ): string {
		return 'admin_redesign_profile_errors_' . get_current_user_id() . '_' . $user_id;
	}

	/**
	 * Core's form, with core's hidden fields and every plugin's output, in sections.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		$user = get_user_to_edit( $this->user_id() );

		if ( ! $user instanceof WP_User ) {
			return;
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading where to send people back to.
		$referer = ! empty( $_GET['wp_http_referer'] ) ? sanitize_url( wp_unslash( $_GET['wp_http_referer'] ) ) : '';
		$action  = admin_url( $this->is_profile() ? 'profile.php' : 'user-edit.php' );
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<form id="your-profile" action="<?php echo esc_url( $action ); ?>" method="post" novalidate="novalidate"
				<?php
				/** This action is documented in wp-admin/user-edit.php */
				do_action( 'user_edit_form_tag' );
				?>
			>
				<?php wp_nonce_field( 'update-user_' . $user->ID ); ?>
				<?php if ( $referer ) : ?>
					<input type="hidden" name="wp_http_referer" value="<?php echo esc_url( $referer ); ?>" />
				<?php endif; ?>
				<input type="hidden" name="from" value="profile" />
				<input type="hidden" name="checkuser_id" value="<?php echo esc_attr( (string) get_current_user_id() ); ?>" />
				<input type="hidden" name="action" value="update" />
				<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) $user->ID ); ?>" />
				<input type="hidden" name="<?php echo esc_attr( self::MARKER ); ?>" value="1" />
				<?php
				ob_start();
				/** This action is documented in wp-admin/user-edit.php */
				do_action( 'personal_options', $user );
				$rows     = (string) ob_get_clean();
				$personal = '' !== trim( $rows ) ? '<table class="form-table" role="presentation">' . $rows . '</table>' : '';

				ob_start();
				if ( $this->is_profile() ) {
					/** This action is documented in wp-admin/user-edit.php */
					do_action( 'profile_personal_options', $user );
				}
				$personal .= (string) ob_get_clean();

				if ( '' !== trim( $personal ) ) {
					LegacySection::render(
						esc_html__( 'More options', 'admin-redesign-exploration' ),
						'<p>' . esc_html__( 'Added to this screen by your plugins.', 'admin-redesign-exploration' ) . '</p>',
						$personal
					);
				}

				ob_start();
				if ( $this->is_profile() ) {
					/** This action is documented in wp-admin/user-edit.php */
					do_action( 'show_user_profile', $user );
				} else {
					/** This action is documented in wp-admin/user-edit.php */
					do_action( 'edit_user_profile', $user );
				}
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
	 * Whether a person can edit content, which is when core offers the editing preferences.
	 *
	 * @param WP_User $user Person.
	 *
	 * @return bool
	 */
	private static function can_edit_content( WP_User $user ): bool {
		return user_can( $user, 'edit_posts' ) || user_can( $user, 'edit_pages' );
	}

	/**
	 * The language select core offers when other languages are installed, with the value for a
	 * stored locale. Null when only English is.
	 *
	 * @param string $locale Stored locale.
	 *
	 * @return array{field: array<string, mixed>, value: string}|null
	 */
	public static function get_language_field( string $locale ): ?array {
		$languages = get_available_languages();

		if ( ! $languages ) {
			return null;
		}

		require_once ABSPATH . 'wp-admin/includes/translation-install.php';

		$translations = wp_get_available_translations();
		$elements     = [
			[
				'value' => 'site-default',
				'label' => _x( 'Site Default', 'default site language' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
			[
				'value' => '',
				'label' => 'English (United States)',
			],
		];

		foreach ( $languages as $available ) {
			$elements[] = [
				'value' => $available,
				'label' => (string) ( $translations[ $available ]['native_name'] ?? $available ),
			];
		}

		if ( 'en_US' === $locale ) {
			$locale = '';
		} elseif ( '' === $locale || ! in_array( $locale, $languages, true ) ) {
			$locale = 'site-default';
		}

		return [
			'field' => [
				'id'       => 'locale',
				'label'    => __( 'Language', 'admin-redesign-exploration' ),
				'type'     => 'select',
				'elements' => $elements,
			],
			'value' => $locale,
		];
	}

	/**
	 * Sections and fields, as core's form has them.
	 *
	 * @param WP_User $user Person.
	 *
	 * @return array{sections: array<int, array<string, mixed>>, fields: array<int, array<string, mixed>>, values: array<string, mixed>}
	 */
	private function get_schema( WP_User $user ): array {
		$is_profile = $this->is_profile();
		$fields     = [];
		$values     = [];

		// ── Name.
		$fields[]               = [
			'id'          => 'user_login',
			'label'       => __( 'Username', 'admin-redesign-exploration' ),
			'description' => __( 'Usernames cannot be changed.', 'admin-redesign-exploration' ),
			'type'        => 'text',
			'readOnly'    => true,
		];
		$values['user_login']   = $user->user_login;
		$name_fields            = [ 'user_login' ];

		if ( ! $is_profile && ! is_network_admin() && current_user_can( 'promote_user', $user->ID ) ) {
			if ( ! function_exists( 'get_editable_roles' ) ) {
				require_once ABSPATH . 'wp-admin/includes/user.php';
			}

			$roles = [
				[
					'value' => '',
					'label' => __( '— No role for this site —' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				],
			];

			foreach ( get_editable_roles() as $role => $details ) {
				$roles[] = [
					'value' => (string) $role,
					'label' => translate_user_role( $details['name'] ),
				];
			}

			$fields[]       = [
				'id'       => 'role',
				'label'    => __( 'Role', 'admin-redesign-exploration' ),
				'type'     => 'select',
				'elements' => $roles,
			];
			$values['role'] = (string) ( $user->roles[0] ?? '' );
			$name_fields[]  = 'role';
		}

		$fields[]                = [
			'id'    => 'first_name',
			'label' => __( 'First name', 'admin-redesign-exploration' ),
			'type'  => 'text',
		];
		$fields[]                = [
			'id'    => 'last_name',
			'label' => __( 'Last name', 'admin-redesign-exploration' ),
			'type'  => 'text',
		];
		$fields[]                = [
			'id'          => 'nickname',
			'label'       => __( 'Nickname', 'admin-redesign-exploration' ),
			'description' => __( 'Required.', 'admin-redesign-exploration' ),
			'type'        => 'text',
		];
		$fields[]                = [
			'id'    => 'display_name',
			'label' => __( 'Display name publicly as', 'admin-redesign-exploration' ),
			'type'  => 'select',
		];
		$values['first_name']   = $user->first_name;
		$values['last_name']    = $user->last_name;
		$values['nickname']     = $user->nickname;
		$values['display_name'] = $user->display_name;
		$name_fields[]          = [ 'first_name', 'last_name' ];
		$name_fields[]          = [ 'nickname', 'display_name' ];

		// ── Contact.
		$fields[]        = [
			'id'          => 'email',
			'label'       => __( 'Email', 'admin-redesign-exploration' ),
			'description' => $is_profile
				? __( 'If you change this, an email will be sent at your new address to confirm it. The new address will not become active until confirmed.', 'admin-redesign-exploration' )
				: '',
			'type'        => 'email',
		];
		$fields[]        = [
			'id'    => 'url',
			'label' => __( 'Website', 'admin-redesign-exploration' ),
			'type'  => 'url',
		];
		$values['email'] = $user->user_email;
		$values['url']   = $user->user_url;
		$contact_fields  = [ 'email', 'url' ];

		foreach ( wp_get_user_contact_methods( $user ) as $method => $label ) {
			$fields[]          = [
				'id'    => (string) $method,
				/** This filter is documented in wp-admin/user-edit.php */
				'label' => wp_strip_all_tags( (string) apply_filters( "user_{$method}_label", $label ) ),
				'type'  => 'text',
			];
			$values[ $method ] = (string) $user->$method;
			$contact_fields[]  = (string) $method;
		}

		// ── About.
		$fields[]              = [
			'id'          => 'description',
			'label'       => __( 'Biographical info', 'admin-redesign-exploration' ),
			'description' => __( 'A little biographical information to fill out the profile. This may be shown publicly.', 'admin-redesign-exploration' ),
			'type'        => 'textarea',
		];
		$values['description'] = $user->description;

		// ── Preferences.
		$preferences = [];

		if ( 'false' === $user->rich_editing && ( ! $is_profile || self::can_edit_content( $user ) ) ) {
			$fields[]               = [
				'id'    => 'rich_editing',
				'label' => __( 'Use the visual editor when writing', 'admin-redesign-exploration' ),
				'type'  => 'boolean',
				'post'  => [
					'on'  => null,
					'off' => 'false',
				],
			];
			$values['rich_editing'] = false;
			$preferences[]          = 'rich_editing';
		}

		if ( self::can_edit_content( $user ) || user_can( $user, 'edit_theme_options' ) || user_can( $user, 'edit_plugins' ) || user_can( $user, 'edit_themes' ) ) {
			$fields[]                      = [
				'id'    => 'syntax_highlighting',
				'label' => __( 'Highlight syntax when editing code', 'admin-redesign-exploration' ),
				'type'  => 'boolean',
				'post'  => [
					'on'  => null,
					'off' => 'false',
				],
			];
			$values['syntax_highlighting'] = 'false' !== $user->syntax_highlighting;
			$preferences[]                 = 'syntax_highlighting';
		}

		if ( ! $is_profile || self::can_edit_content( $user ) ) {
			$fields[]                    = [
				'id'          => 'comment_shortcuts',
				'label'       => __( 'Keyboard shortcuts for comment moderation', 'admin-redesign-exploration' ),
				'type'        => 'boolean',
				'post'        => [
					'on'  => 'true',
					'off' => null,
				],
			];
			$values['comment_shortcuts'] = 'true' === $user->comment_shortcuts;
			$preferences[]               = 'comment_shortcuts';
		}

		$fields[]                  = [
			'id'    => 'admin_bar_front',
			'label' => __( 'Show the toolbar when viewing the site', 'admin-redesign-exploration' ),
			'type'  => 'boolean',
			'post'  => [
				'on'  => '1',
				'off' => null,
			],
		];
		$values['admin_bar_front'] = (bool) _get_admin_bar_pref( 'front', $user->ID );
		$preferences[]             = 'admin_bar_front';

		if ( user_can( $user, 'upload_files' ) ) {
			$fields[]                     = [
				'id'    => 'infinite_scrolling',
				'label' => __( 'Infinite scrolling in the media library grid', 'admin-redesign-exploration' ),
				'type'  => 'boolean',
				'post'  => [
					'on'  => null,
					'off' => 'false',
				],
			];
			$values['infinite_scrolling'] = 'false' !== $user->infinite_scrolling;
			$preferences[]                = 'infinite_scrolling';
		}

		$language = self::get_language_field( (string) $user->locale );

		if ( $language ) {
			$fields[]         = $language['field'];
			$values['locale'] = $language['value'];
			array_unshift( $preferences, 'locale' );
		}

		global $_wp_admin_css_colors;

		if ( is_array( $_wp_admin_css_colors ) && count( $_wp_admin_css_colors ) > 1 && has_action( 'admin_color_scheme_picker' ) ) {
			$schemes = [];

			foreach ( $_wp_admin_css_colors as $key => $scheme ) {
				$schemes[] = [
					'value'    => (string) $key,
					'label'    => (string) ( $scheme->name ?? $key ),
					'swatches' => array_values( array_map( 'sanitize_hex_color', (array) ( $scheme->colors ?? [] ) ) ),
				];
			}

			$fields[]              = [
				'id'       => 'admin_color',
				'label'    => __( 'Color scheme', 'admin-redesign-exploration' ),
				'type'     => 'swatches',
				'elements' => $schemes,
			];
			$values['admin_color'] = (string) ( get_user_option( 'admin_color', $user->ID ) ?: 'modern' );
			array_unshift( $preferences, 'admin_color' );
		}

		// ── Password.
		$password_fields = [];

		/** This filter is documented in wp-admin/user-edit.php */
		if ( apply_filters( 'show_password_fields', true, $user ) ) {
			$fields[]        = [
				'id'          => 'pass1',
				'label'       => __( 'New password', 'admin-redesign-exploration' ),
				'description' => __( 'Leave this empty to keep the current password.', 'admin-redesign-exploration' ),
				'type'        => 'password',
				'postAs'      => [ 'pass1', 'pass2' ],
			];
			$values['pass1'] = '';
			$password_fields = [ 'pass1' ];
		}

		$sections = [
			[
				'id'          => 'name',
				'title'       => __( 'Name', 'admin-redesign-exploration' ),
				'description' => $is_profile
					? __( 'How you are named on the site, and the name your posts and comments show.', 'admin-redesign-exploration' )
					: __( 'How this person is named on the site, and what they can do.', 'admin-redesign-exploration' ),
				'fields'      => $name_fields,
			],
			[
				'id'          => 'contact',
				'title'       => __( 'Contact info', 'admin-redesign-exploration' ),
				'description' => __( 'Where the site reaches you. The email address is also how you sign in and reset your password.', 'admin-redesign-exploration' ),
				'fields'      => $contact_fields,
			],
			[
				'id'          => 'about',
				'title'       => $is_profile ? __( 'About yourself', 'admin-redesign-exploration' ) : __( 'About the user', 'admin-redesign-exploration' ),
				'description' => __( 'The profile picture comes from Gravatar, using the email address above.', 'admin-redesign-exploration' ),
				'link'        => [
					'text' => __( 'Change it on Gravatar', 'admin-redesign-exploration' ),
					'url'  => 'https://gravatar.com/',
				],
				'fields'      => [ 'description' ],
			],
			[
				'id'          => 'preferences',
				'title'       => __( 'Personal options', 'admin-redesign-exploration' ),
				'description' => __( 'How the admin looks and behaves for this account.', 'admin-redesign-exploration' ),
				'fields'      => $preferences,
			],
			[
				'id'          => 'account',
				'title'       => __( 'Account management', 'admin-redesign-exploration' ),
				'description' => $is_profile
					? __( 'Your password, and the places you are signed in.', 'admin-redesign-exploration' )
					: __( 'Their password, and the places they are signed in.', 'admin-redesign-exploration' ),
				'fields'      => $password_fields,
			],
		];

		return [
			'sections' => $sections,
			'fields'   => $fields,
			'values'   => $values,
		];
	}

	/**
	 * The result of a save or a classic action this request comes back from.
	 *
	 * @return array{type: string, text: string}|null
	 */
	private function get_message(): ?array {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended, WordPress.WP.I18n.MissingArgDomain -- reading a result; core's own strings.
		if ( isset( $_GET['updated'] ) ) {
			return [
				'type' => 'success',
				'text' => $this->is_profile() ? __( 'Profile updated.' ) : __( 'User updated.' ),
			];
		}

		if ( isset( $_GET['error'] ) && 'new-email' === $_GET['error'] ) {
			return [
				'type' => 'error',
				'text' => __( 'Error while saving the new email address. Please try again.' ),
			];
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended, WordPress.WP.I18n.MissingArgDomain

		return null;
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$user = get_user_to_edit( $this->user_id() );

		if ( ! $user instanceof WP_User ) {
			return [];
		}

		$schema = $this->get_schema( $user );
		$errors = [];

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a flag; the payload is per editor and person.
		if ( isset( $_GET[ self::ERRORS_ARG ] ) ) {
			$kept = get_transient( self::errors_key( $user->ID ) );
			delete_transient( self::errors_key( $user->ID ) );

			if ( is_array( $kept ) ) {
				$errors           = (array) ( $kept['errors'] ?? [] );
				$schema['values'] = array_merge( $schema['values'], array_intersect_key( (array) ( $kept['values'] ?? [] ), $schema['values'] ) );
			}
		}

		$sessions   = WP_Session_Tokens::get_instance( $user->ID );
		$new_email  = $this->is_profile() ? get_user_meta( $user->ID, '_new_email', true ) : '';
		$is_profile = $this->is_profile();

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading where to send people back to.
		$referer = ! empty( $_GET['wp_http_referer'] ) ? wp_validate_redirect( sanitize_url( wp_unslash( $_GET['wp_http_referer'] ) ), '' ) : '';

		return array_merge(
			$schema,
			[
				'title'           => $this->title(),
				'isProfile'       => $is_profile,
				'userId'          => $user->ID,
				'displayName'     => $user->display_name,
				'userLogin'       => $user->user_login,
				'avatar'          => get_avatar_url( $user->ID, [ 'size' => 192 ] ),
				'classicUrl'      => $this->get_classic_url(),
				'backUrl'         => $is_profile ? '' : ( $referer && ! str_contains( $referer, 'user-new.php' ) ? $referer : admin_url( 'users.php' ) ),
				'legacyElementId' => self::LEGACY_ELEMENT_ID,
				'errors'          => $errors,
				'message'         => $this->get_message(),
				'pendingEmail'    => is_array( $new_email ) && ! empty( $new_email['newemail'] ) && $new_email['newemail'] !== $user->user_email
					? [
						'email'     => (string) $new_email['newemail'],
						'cancelUrl' => wp_nonce_url( admin_url( 'profile.php?dismiss=' . $user->ID . '_new_email' ), 'dismiss-' . $user->ID . '_new_email' ),
					]
					: null,
				'colorScheme'     => $is_profile
					? [
						'ajax'  => admin_url( 'admin-ajax.php' ),
						'nonce' => wp_create_nonce( 'save-color-scheme' ),
					]
					: null,
				'sessions'        => [
					'count'  => count( $sessions->get_all() ),
					'ajax'   => admin_url( 'admin-ajax.php' ),
					'nonce'  => wp_create_nonce( 'update-user_' . $user->ID ),
				],
				'passwordReset'   => ! $is_profile && true === wp_is_password_reset_allowed_for_user( $user )
					? '/' . Constants::REST_NAMESPACE . '/users/' . $user->ID . '/password-reset'
					: '',
				'appPasswords'    => wp_is_application_passwords_available_for_user( $user )
					? '/wp/v2/users/' . $user->ID . '/application-passwords'
					: '',
			]
		);
	}
}
