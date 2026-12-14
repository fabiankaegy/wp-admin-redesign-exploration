<?php
/**
 * Plugin Name: Classic Users Fixture
 * Description: Test fixture for the Users boot pages. Extends the user screens the classic way, with nothing specific to the boot pages.
 * Version: 1.0.0
 *
 * What it exercises:
 * - A column on the users list (`manage_users_columns` + `manage_users_custom_column`) and a
 *   row link (`user_row_actions`), all added only in the admin, as plugins commonly do.
 * - A section on Profile and Edit User (`show_user_profile`, `edit_user_profile`), saved on
 *   `personal_options_update` / `edit_user_profile_update`, with an error from
 *   `user_profile_update_errors`.
 * - A row in core's Personal Options table (`personal_options`).
 * - A contact method (`user_contactmethods`).
 * - A field on Add User (`user_new_form`), saved on `user_register`.
 *
 * @package ClassicUsersFixture
 */

add_filter(
	'user_contactmethods',
	static function ( array $methods ): array {
		$methods['fixture_mastodon'] = 'Mastodon';
		return $methods;
	}
);

if ( ! is_admin() ) {
	return;
}

add_filter(
	'manage_users_columns',
	static function ( array $columns ): array {
		$columns['fixture_team'] = 'Team';
		return $columns;
	}
);

add_filter(
	'manage_users_custom_column',
	static function ( $output, string $column, int $user_id ) {
		if ( 'fixture_team' !== $column ) {
			return $output;
		}

		$team = (string) get_user_meta( $user_id, 'fixture_team', true );

		return '' !== $team ? '<strong>' . esc_html( $team ) . '</strong>' : '<em>None</em>';
	},
	10,
	3
);

add_filter(
	'user_row_actions',
	static function ( array $actions, WP_User $user ): array {
		$actions['fixture_audit'] = sprintf( '<a href="%s">Audit log</a>', esc_url( admin_url( 'tools.php?fixture_audit=' . $user->ID ) ) );
		return $actions;
	},
	10,
	2
);

$fixture_profile_section = static function ( WP_User $user ): void {
	?>
	<h2>Team</h2>
	<table class="form-table" role="presentation">
		<tr>
			<th><label for="fixture_team">Team name</label></th>
			<td>
				<input type="text" name="fixture_team" id="fixture_team" class="regular-text" value="<?php echo esc_attr( (string) get_user_meta( $user->ID, 'fixture_team', true ) ); ?>" />
				<p class="description">At least 2 characters.</p>
			</td>
		</tr>
	</table>
	<?php
};
add_action( 'show_user_profile', $fixture_profile_section );
add_action( 'edit_user_profile', $fixture_profile_section );

add_action(
	'personal_options',
	static function ( WP_User $user ): void {
		?>
		<tr>
			<th scope="row">Weekly digest</th>
			<td>
				<label for="fixture_digest">
					<input type="checkbox" name="fixture_digest" id="fixture_digest" value="1" <?php checked( '1', get_user_meta( $user->ID, 'fixture_digest', true ) ); ?> />
					Email me a weekly digest
				</label>
			</td>
		</tr>
		<?php
	}
);

add_action(
	'user_profile_update_errors',
	static function ( WP_Error $errors ): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- core checked the nonce.
		$team = isset( $_POST['fixture_team'] ) ? sanitize_text_field( wp_unslash( $_POST['fixture_team'] ) ) : '';

		if ( '' !== $team && strlen( $team ) < 2 ) {
			$errors->add( 'fixture_team', '<strong>Error:</strong> The team name needs at least 2 characters.' );
		}
	}
);

$fixture_profile_save = static function ( int $user_id ): void {
	// phpcs:disable WordPress.Security.NonceVerification.Missing -- core checked the nonce.
	if ( isset( $_POST['fixture_team'] ) ) {
		$team = sanitize_text_field( wp_unslash( $_POST['fixture_team'] ) );

		if ( '' === $team || strlen( $team ) >= 2 ) {
			update_user_meta( $user_id, 'fixture_team', $team );
		}
	}

	update_user_meta( $user_id, 'fixture_digest', isset( $_POST['fixture_digest'] ) ? '1' : '' );
	// phpcs:enable WordPress.Security.NonceVerification.Missing
};
add_action( 'personal_options_update', $fixture_profile_save );
add_action( 'edit_user_profile_update', $fixture_profile_save );

add_action(
	'user_new_form',
	static function (): void {
		?>
		<table class="form-table" role="presentation">
			<tr>
				<th><label for="fixture_team_new">Team name</label></th>
				<td><input type="text" name="fixture_team" id="fixture_team_new" class="regular-text" /></td>
			</tr>
		</table>
		<?php
	}
);

add_action(
	'user_register',
	static function ( int $user_id ): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- core checked the nonce on user-new.php.
		if ( ! empty( $_POST['fixture_team'] ) ) {
			update_user_meta( $user_id, 'fixture_team', sanitize_text_field( wp_unslash( $_POST['fixture_team'] ) ) );
		}
	}
);
