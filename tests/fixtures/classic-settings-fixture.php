<?php
/**
 * Plugin Name: Classic Settings Fixture
 * Description: Test fixture for the Settings → General boot page. Extends the General screen the classic way, with nothing specific to the boot page.
 * Version: 1.0.0
 *
 * What it exercises:
 * - add_settings_section() + add_settings_field() on the `general` page, with PHP render callbacks.
 * - A field in core's own `default` section.
 * - register_setting( 'general', … ) without show_in_rest, with a sanitize callback that
 *   rejects bad input through add_settings_error().
 * - An admin notice and a script, both gated on the classic screen's $pagenow / hook suffix.
 *
 * @package ClassicSettingsFixture
 */

add_action(
	'admin_init',
	static function (): void {
		register_setting(
			'general',
			'fixture_sender_name',
			[
				'type'              => 'string',
				'default'           => '',
				'sanitize_callback' => static function ( $value ) {
					$value = sanitize_text_field( (string) $value );

					if ( strlen( $value ) < 3 ) {
						add_settings_error(
							'fixture_sender_name',
							'fixture_sender_name_short',
							'Sender name must be at least 3 characters. The previous value was kept.'
						);

						return get_option( 'fixture_sender_name', '' );
					}

					return $value;
				},
			]
		);

		register_setting(
			'general',
			'fixture_show_reading_time',
			[
				'type'              => 'string',
				'default'           => '0',
				'sanitize_callback' => static fn ( $value ) => $value ? '1' : '0',
			]
		);

		add_settings_section(
			'fixture_newsletter',
			'Newsletter',
			static function (): void {
				echo '<p>Settings for the outgoing newsletter.</p>';
			},
			'general'
		);

		add_settings_field(
			'fixture_sender_name',
			'Sender name',
			static function (): void {
				printf(
					'<input name="fixture_sender_name" id="fixture_sender_name" type="text" class="regular-text" value="%s" /> <span id="fixture-sender-count" class="description"></span><p class="description">At least 3 characters.</p>',
					esc_attr( (string) get_option( 'fixture_sender_name', '' ) )
				);
			},
			'general',
			'fixture_newsletter',
			[ 'label_for' => 'fixture_sender_name' ]
		);

		add_settings_field(
			'fixture_show_reading_time',
			'Reading time',
			static function (): void {
				printf(
					'<label><input name="fixture_show_reading_time" type="checkbox" value="1" %s /> Show an estimated reading time on posts</label>',
					checked( '1', get_option( 'fixture_show_reading_time', '0' ), false )
				);
			},
			'general'
		);
	}
);

add_action(
	'admin_notices',
	static function (): void {
		if ( 'options-general.php' !== ( $GLOBALS['pagenow'] ?? '' ) ) {
			return;
		}

		echo '<div class="notice notice-info is-dismissible"><p>Classic Settings Fixture is active on this screen.</p></div>';
	}
);

add_action(
	'admin_enqueue_scripts',
	static function ( string $hook_suffix ): void {
		if ( 'options-general.php' !== $hook_suffix ) {
			return;
		}

		wp_register_script( 'classic-settings-fixture', false, [], '1.0.0', true );
		wp_add_inline_script(
			'classic-settings-fixture',
			"document.addEventListener( 'DOMContentLoaded', function () {
				var input = document.getElementById( 'fixture_sender_name' );
				var count = document.getElementById( 'fixture-sender-count' );
				if ( ! input || ! count ) { return; }
				var update = function () { count.textContent = input.value.length + ' characters'; };
				input.addEventListener( 'input', update );
				update();
			} );"
		);
		wp_enqueue_script( 'classic-settings-fixture' );
	}
);
