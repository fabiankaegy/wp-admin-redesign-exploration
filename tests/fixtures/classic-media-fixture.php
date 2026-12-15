<?php
/**
 * Plugin Name: Classic Media Fixture
 * Description: Test fixture for Add Media File and the attachment edit screen. Extends both the classic way, with nothing specific to the boot pages.
 * Version: 1.0.0
 *
 * What it exercises:
 * - A field on every attachment (`attachment_fields_to_edit`), saved through
 *   `attachment_fields_to_save`.
 * - A meta box on attachments (`add_meta_boxes_attachment`) with its own nonce, saved on
 *   `edit_attachment`, and a stylesheet for it enqueued on `admin_enqueue_scripts` for `post.php`.
 * - A line under the uploader on Add Media File (`post-upload-ui`).
 *
 * @package ClassicMediaFixture
 */

if ( ! is_admin() ) {
	return;
}

add_filter(
	'attachment_fields_to_edit',
	static function ( array $fields, WP_Post $post ): array {
		$fields['fixture_credit'] = [
			'label' => 'Photo credit',
			'input' => 'text',
			'value' => (string) get_post_meta( $post->ID, '_fixture_credit', true ),
			'helps' => 'Who made this file, as it should be printed with it.',
		];

		return $fields;
	},
	10,
	2
);

add_filter(
	'attachment_fields_to_save',
	static function ( array $post, array $attachment ): array {
		if ( isset( $attachment['fixture_credit'] ) ) {
			update_post_meta( (int) $post['ID'], '_fixture_credit', sanitize_text_field( $attachment['fixture_credit'] ) );
		}

		return $post;
	},
	10,
	2
);

add_action(
	'add_meta_boxes_attachment',
	static function (): void {
		add_meta_box(
			'fixture-license',
			'License',
			static function ( WP_Post $post ): void {
				$license = (string) get_post_meta( $post->ID, '_fixture_license', true );
				wp_nonce_field( 'fixture-license', 'fixture_license_nonce' );
				?>
				<p>
					<label for="fixture-license-select">License</label><br />
					<select id="fixture-license-select" name="fixture_license">
						<?php foreach ( [ '' => 'All rights reserved', 'cc-by' => 'CC BY 4.0', 'cc0' => 'CC0 (public domain)' ] as $value => $label ) : ?>
							<option value="<?php echo esc_attr( $value ); ?>" <?php selected( $license, $value ); ?>><?php echo esc_html( $label ); ?></option>
						<?php endforeach; ?>
					</select>
				</p>
				<p>
					<label>
						<input type="checkbox" name="fixture_license_print" value="1" <?php checked( get_post_meta( $post->ID, '_fixture_license_print', true ), '1' ); ?> />
						Print the license under the file
					</label>
				</p>
				<?php
			},
			'attachment',
			'side'
		);
	}
);

add_action(
	'edit_attachment',
	static function ( int $post_id ): void {
		if ( ! isset( $_POST['fixture_license_nonce'] ) || ! wp_verify_nonce( sanitize_key( $_POST['fixture_license_nonce'] ), 'fixture-license' ) ) {
			return;
		}

		update_post_meta( $post_id, '_fixture_license', sanitize_key( wp_unslash( $_POST['fixture_license'] ?? '' ) ) );
		update_post_meta( $post_id, '_fixture_license_print', empty( $_POST['fixture_license_print'] ) ? '0' : '1' );
	}
);

add_action(
	'admin_enqueue_scripts',
	static function ( string $hook ): void {
		if ( 'post.php' !== $hook ) {
			return;
		}

		wp_register_style( 'fixture-license', false, [], '1.0.0' );
		wp_add_inline_style( 'fixture-license', '#fixture-license select { min-width: 12em; }' );
		wp_enqueue_style( 'fixture-license' );
	}
);

add_action(
	'post-upload-ui',
	static function (): void {
		echo '<p class="fixture-upload-note">Uploads are checked for personal data by the Fixture Shield plugin. <a href="https://example.com">How it works</a></p>';
	}
);
