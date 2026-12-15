<?php
/**
 * Plugin Name: Classic Dashboard Fixture
 * Description: Test fixture for the Dashboard boot page. Extends the dashboard the classic way, with nothing specific to the boot page.
 * Version: 1.0.0
 *
 * What it exercises:
 * - wp_add_dashboard_widget() with a control callback (Configure), whose saved option the
 *   widget shows, and a script bound to the widget's markup on DOM ready.
 * - A widget in the `side` context at `high` priority.
 * - A `dashboard_glance_items` entry with a dashicon scoped to `#dashboard_right_now`.
 * - A `comment_row_actions` link.
 *
 * @package ClassicDashboardFixture
 */

add_action(
	'wp_dashboard_setup',
	static function (): void {
		wp_add_dashboard_widget(
			'fixture_greeting',
			'Fixture: Greeting',
			static function (): void {
				$name = get_option( 'fixture_greeting_name', 'world' );
				printf( '<p class="fixture-greeting">Hello, <strong>%s</strong>.</p>', esc_html( $name ) );
				echo '<p><button type="button" class="button" id="fixture-greeting-count">Clicked 0 times</button></p>';
			},
			static function (): void {
				// phpcs:ignore WordPress.Security.NonceVerification.Missing -- core checks the widget nonce before calling this.
				if ( isset( $_POST['fixture_greeting_name'] ) ) {
					update_option( 'fixture_greeting_name', sanitize_text_field( wp_unslash( $_POST['fixture_greeting_name'] ) ) );
				}
				printf(
					'<p><label for="fixture_greeting_name">Name to greet</label><br /><input type="text" class="regular-text" id="fixture_greeting_name" name="fixture_greeting_name" value="%s" /></p>',
					esc_attr( get_option( 'fixture_greeting_name', 'world' ) )
				);
			}
		);

		wp_add_dashboard_widget(
			'fixture_side_notes',
			'Fixture: Side notes',
			static function (): void {
				echo '<p>A widget registered in the side column, at high priority.</p>';
			},
			null,
			null,
			'side',
			'high'
		);
	}
);

add_action(
	'admin_footer-index.php',
	static function (): void {
		?>
		<script>
		jQuery( function ( $ ) {
			var clicks = 0;
			$( '#fixture-greeting-count' ).on( 'click', function () {
				clicks++;
				$( this ).text( 'Clicked ' + clicks + ' times' );
			} );
		} );
		</script>
		<?php
	}
);

add_filter(
	'dashboard_glance_items',
	static function ( array $items ): array {
		$items[] = '<a class="fixture-count" href="' . esc_url( admin_url( 'edit.php' ) ) . '">3 Fixtures</a>';
		return $items;
	}
);

add_action(
	'admin_head-index.php',
	static function (): void {
		echo '<style>#dashboard_right_now .fixture-count::before { content: "\f313"; }</style>';
	}
);

add_filter(
	'comment_row_actions',
	static function ( array $actions, WP_Comment $comment ): array {
		$actions['fixture_history'] = '<a href="' . esc_url( admin_url( 'comment.php?action=editcomment&c=' . $comment->comment_ID ) ) . '">History</a>';
		return $actions;
	},
	10,
	2
);
