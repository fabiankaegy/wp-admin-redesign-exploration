<?php
/**
 * Plugin Name: Classic Term Fixture
 * Description: Test fixture for the term editor boot page (`term.php`). Extends the classic Edit Category / Edit Tag screen the way term plugins do, with nothing specific to the boot page.
 * Version: 1.0.0
 *
 * What it exercises:
 * - Two custom taxonomies on posts: `fixture_genre` (hierarchical, with registered term meta)
 *   and `fixture_mood` (flat).
 * - `{$taxonomy}_edit_form_fields`: a table row with a text field, saved on `edited_{$taxonomy}`
 *   from the classic POST, behind the fixture's own nonce.
 * - `{$taxonomy}_edit_form`: a titled box with an introduction and a checkbox, saved the same way.
 * - `{$taxonomy}_term_edit_form_top` (a hidden field) and `{$taxonomy}_term_edit_form_tag` (a
 *   data attribute on the form).
 * - A script and an admin notice, both gated on the classic screen's `term.php` hook suffix.
 *
 * @package ClassicTermFixture
 */

const CLASSIC_TERM_FIXTURE_TAXONOMIES = [ 'category', 'post_tag', 'fixture_genre', 'fixture_mood' ];

add_action(
	'init',
	static function (): void {
		register_taxonomy(
			'fixture_genre',
			'post',
			[
				'label'        => 'Genres',
				'labels'       => [
					'singular_name' => 'Genre',
					'edit_item'     => 'Edit Genre',
					'all_items'     => 'All Genres',
					'back_to_items' => '&larr; Go to Genres',
				],
				'hierarchical' => true,
				'show_ui'      => true,
				'show_in_rest' => true,
			]
		);

		register_taxonomy(
			'fixture_mood',
			'post',
			[
				'label'        => 'Moods',
				'labels'       => [
					'singular_name' => 'Mood',
					'edit_item'     => 'Edit Mood',
					'all_items'     => 'All Moods',
				],
				'hierarchical' => false,
				'show_ui'      => true,
				'show_in_rest' => true,
			]
		);

		register_term_meta(
			'fixture_genre',
			'fixture_accent',
			[
				'type'         => 'string',
				'single'       => true,
				'label'        => 'Accent color',
				'description'  => 'Used on the genre archive.',
				'show_in_rest' => true,
			]
		);

		register_term_meta(
			'fixture_genre',
			'fixture_featured',
			[
				'type'         => 'boolean',
				'single'       => true,
				'label'        => 'Featured on the home page',
				'show_in_rest' => true,
			]
		);
	}
);

foreach ( CLASSIC_TERM_FIXTURE_TAXONOMIES as $classic_term_fixture_taxonomy ) {
	add_action( "{$classic_term_fixture_taxonomy}_term_edit_form_tag", static fn () => print ' data-fixture-form="1"' );

	add_action(
		"{$classic_term_fixture_taxonomy}_term_edit_form_top",
		static function ( WP_Term $term ): void {
			printf( '<input type="hidden" name="fixture_top_seen" value="%d" />', (int) $term->term_id );
		}
	);

	add_action(
		"{$classic_term_fixture_taxonomy}_edit_form_fields",
		static function ( WP_Term $term ): void {
			wp_nonce_field( 'fixture_term_save', 'fixture_term_nonce' );
			?>
			<tr class="form-field term-fixture-subtitle-wrap">
				<th scope="row"><label for="fixture_subtitle">Subtitle</label></th>
				<td>
					<input name="fixture_subtitle" id="fixture_subtitle" type="text" maxlength="60" value="<?php echo esc_attr( (string) get_term_meta( $term->term_id, 'fixture_subtitle', true ) ); ?>" />
					<p class="description">Shown under the title on the archive. <span id="fixture_subtitle_count"></span></p>
				</td>
			</tr>
			<?php
		}
	);

	add_action(
		"{$classic_term_fixture_taxonomy}_edit_form",
		static function ( WP_Term $term ): void {
			?>
			<h2>Fixture newsletter</h2>
			<p>Choose whether new posts in this term go out in the weekly newsletter.</p>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row">Newsletter</th>
					<td>
						<label>
							<input type="checkbox" name="fixture_newsletter" value="1" <?php checked( '1', get_term_meta( $term->term_id, 'fixture_newsletter', true ) ); ?> />
							Include in the weekly newsletter
						</label>
					</td>
				</tr>
			</table>
			<?php
		}
	);

	add_action(
		"edited_{$classic_term_fixture_taxonomy}",
		static function ( int $term_id ): void {
			if ( ! isset( $_POST['fixture_term_nonce'] ) || ! wp_verify_nonce( sanitize_key( $_POST['fixture_term_nonce'] ), 'fixture_term_save' ) ) {
				return;
			}

			update_term_meta( $term_id, 'fixture_subtitle', sanitize_text_field( wp_unslash( $_POST['fixture_subtitle'] ?? '' ) ) );
			update_term_meta( $term_id, 'fixture_newsletter', empty( $_POST['fixture_newsletter'] ) ? '0' : '1' );
			update_term_meta( $term_id, 'fixture_top_seen', absint( $_POST['fixture_top_seen'] ?? 0 ) );
		}
	);
}

add_action(
	'admin_enqueue_scripts',
	static function ( string $hook_suffix ): void {
		if ( 'term.php' !== $hook_suffix ) {
			return;
		}

		wp_register_script( 'classic-term-fixture', false, [ 'jquery' ], '1.0.0', true );
		wp_enqueue_script( 'classic-term-fixture' );
		wp_add_inline_script(
			'classic-term-fixture',
			'jQuery(function($){var f=$("#fixture_subtitle"),c=$("#fixture_subtitle_count");function u(){c.text((60-f.val().length)+" characters left.");}f.on("input",u);u();});'
		);
	}
);

add_action(
	'admin_notices',
	static function (): void {
		global $pagenow;

		if ( 'term.php' !== $pagenow ) {
			return;
		}

		echo '<div class="notice notice-info"><p>Classic Term Fixture is active on this screen.</p></div>';
	}
);
