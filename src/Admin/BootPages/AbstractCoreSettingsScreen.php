<?php
/**
 * A core Settings screen (General, Writing, Reading, …) as a boot page, rendered in place.
 *
 * Exploration. See docs/explorations/core-settings-screens.md for the reasoning; Settings →
 * General was the spike, and this is what every screen shares:
 *
 * - The page takes over its own request on `load-options-{screen}.php`, after every other
 *   callback on that hook, and prints itself between core's admin header and footer. No
 *   redirect: `$pagenow`, the screen id, `admin_enqueue_scripts( 'options-{screen}.php' )`
 *   and `admin_notices` are what a plugin written for the classic screen expects.
 * - Whatever other plugins added through the Settings API is printed by PHP as the classic
 *   screen prints it, one section per Settings API section, inside a form; the app moves that
 *   form into the page so plugin scripts bound to it keep working.
 * - Two ways to save, per screen:
 *   - `rest`: the core fields are a DataForm over the `root/site` entity (`/wp/v2/settings`).
 *     The options core keeps out of REST are registered for it here. The plugin form posts to
 *     `options.php`, narrowed to the options the DataForm does not own.
 *   - `classic`: the screen saves through its own POST (Permalinks flushes rewrite rules,
 *     Privacy creates pages). The DataForm writes its values into core's own field names on
 *     that one form, plugin sections included, and submits it.
 *
 * A screen subclass supplies its option page, its file, its sections and fields, the options
 * it registers for REST and, for `classic`, the hidden fields core's handler checks. Every
 * screen but General is drawn by one generic boot page (`admin-redesign-core-settings`) from
 * the `sections` and `fields` in its config.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;


/**
 * AbstractCoreSettingsScreen.
 *
 * @package AdminRedesign\Admin\BootPages
 */
abstract class AbstractCoreSettingsScreen extends AbstractInPlaceScreen {

	/**
	 * POST field that marks a submission as coming from the plugin-sections form.
	 *
	 * @var string
	 */
	public const LEGACY_MARKER = 'admin_redesign_legacy_sections';

	/**
	 * Id of the element holding the server-rendered form.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-legacy-settings';

	/**
	 * The generic boot page every screen but General is drawn by.
	 *
	 * @var string
	 */
	public const GENERIC_PAGE = 'admin-redesign-core-settings';

	/**
	 * Settings API page and `option_page`, e.g. `reading`.
	 *
	 * @return string
	 */
	abstract protected function option_page(): string;




	/**
	 * What the app draws: `description`, `sections`, `fields`, and for `classic` the current
	 * `values`. See the generic page's content module for the shape.
	 *
	 * @return array<string, mixed>
	 */
	abstract protected function get_screen_config(): array;

	/**
	 * `rest` or `classic`; see the class docblock.
	 *
	 * @return string
	 */
	protected function save_mode(): string {
		return 'rest';
	}

	/**
	 * The boot page this screen is drawn by.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return self::GENERIC_PAGE;
	}

	/**
	 * Window global the config is handed over in.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignCoreSettings';
	}

	/**
	 * Options to register for `/wp/v2/settings`, option name => `register_setting()` args.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	protected function get_rest_settings(): array {
		return [];
	}

	/**
	 * The options the app writes itself, which a plugin-form POST must not touch.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return [];
	}

	/**
	 * Settings API slots core prints inside its own table, e.g. `default`.
	 *
	 * @return string[]
	 */
	protected function inline_slots(): array {
		return [ 'default' ];
	}



	/**
	 * For `classic`: the hidden fields core's handler checks (nonce, action), printed in the form.
	 *
	 * @return void
	 */
	protected function render_classic_fields(): void {}

	/**
	 * Anything else the screen needs in the document, after the form (a second form, say).
	 *
	 * @return void
	 */
	protected function render_after_form(): void {}




	/**
	 * Settings screens sit under Settings.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'options-general.php';
	}

	/**
	 * The settings the app reads and writes, and the narrowing of a plugin-form save. Registered
	 * outside the admin too: REST requests need the settings. A screen adding its own hooks calls
	 * this first.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		add_action( 'init', [ $this, 'register_rest_settings' ] );
		add_filter( 'allowed_options', [ $this, 'filter_allowed_options' ], PHP_INT_MAX );
	}

	/**
	 * The form plugins print into, then anything else the screen needs.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		$this->render_form();
		$this->render_after_form();
	}

	/**
	 * Register the options core keeps out of `/wp/v2/settings`, in the screen's own group.
	 *
	 * @return void
	 */
	public function register_rest_settings(): void {
		foreach ( $this->get_rest_settings() as $option => $args ) {
			register_setting( $this->option_page(), $option, $args );
		}
	}

	/**
	 * Keep a plugin-form submission away from the options the app owns.
	 *
	 * Runs last, so options other plugins add to the group by `register_setting()` or this same
	 * filter are still allowed. Only a POST carrying the marker is narrowed; the classic
	 * screen's own form keeps the full list. `options.php` sets every allowed option missing
	 * from the POST to null, which is why this matters.
	 *
	 * @param array<string, string[]> $allowed_options Options allowed per option page.
	 *
	 * @return array<string, string[]>
	 */
	public function filter_allowed_options( $allowed_options ) {
		$page = $this->option_page();

		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- options.php verifies the nonce itself; this only narrows what it may write.
		if ( ! isset( $_POST[ self::LEGACY_MARKER ], $_POST['option_page'] ) || $page !== $_POST['option_page'] ) {
			return $allowed_options;
		}

		$allowed_options[ $page ] = array_values(
			array_diff( (array) ( $allowed_options[ $page ] ?? [] ), $this->core_options() )
		);

		return $allowed_options;
	}



	/**
	 * Print the form the app adopts: plugin sections, and for `classic` the save target too.
	 *
	 * A Settings API section already is what the admin-redesign settings pattern calls a
	 * section: a title, an introduction (its callback), and fields. So each one is printed as a
	 * two-column section like the app's own. Fields in the slots core prints inside its own
	 * table get a "More settings" section first. Otherwise the output is what
	 * `do_settings_sections()` prints, `before_section` / `after_section` included. Hidden until
	 * the app moves it in.
	 *
	 * @return void
	 */
	protected function render_form(): void {
		$classic = 'classic' === $this->save_mode();

		if ( ! $classic && ! $this->has_legacy_sections() ) {
			return;
		}

		global $wp_settings_sections, $wp_settings_fields;

		$page   = $this->option_page();
		$action = $classic ? admin_url( $this->screen_file() ) : admin_url( 'options.php' );
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<form method="post" action="<?php echo esc_url( $action ); ?>" novalidate="novalidate">
				<?php
				if ( $classic ) {
					$this->render_classic_fields();
				} else {
					settings_fields( $page );
					printf( '<input type="hidden" name="%s" value="1" />', esc_attr( self::LEGACY_MARKER ) );
				}

				ob_start();
				foreach ( $this->inline_slots() as $slot ) {
					if ( ! empty( $wp_settings_fields[ $page ][ $slot ] ) ) {
						?>
						<table class="form-table" role="presentation">
							<?php do_settings_fields( $page, $slot ); ?>
						</table>
						<?php
					}
				}
				$inline = (string) ob_get_clean();

				if ( '' !== trim( $inline ) ) {
					$this->render_legacy_section(
						__( 'More settings', 'admin-redesign-exploration' ),
						'<p>' . esc_html__( 'Added to this screen by your plugins.', 'admin-redesign-exploration' ) . '</p>',
						$inline
					);
				}

				foreach ( (array) ( $wp_settings_sections[ $page ] ?? [] ) as $section ) {
					if ( ! empty( $section['before_section'] ) ) {
						if ( ! empty( $section['section_class'] ) ) {
							echo wp_kses_post( sprintf( $section['before_section'], esc_attr( $section['section_class'] ) ) );
						} else {
							echo wp_kses_post( $section['before_section'] );
						}
					}

					ob_start();
					if ( $section['callback'] ) {
						call_user_func( $section['callback'], $section );
					}
					$intro = (string) ob_get_clean();

					ob_start();
					if ( isset( $wp_settings_fields[ $page ][ $section['id'] ] ) ) {
						?>
						<table class="form-table" role="presentation">
							<?php do_settings_fields( $page, $section['id'] ); ?>
						</table>
						<?php
					}
					$fields = (string) ob_get_clean();

					/*
					 * A section callback is meant to print an introduction, but some print
					 * controls too (a whole table of radios is common on Permalinks). Those
					 * belong with the fields, not in the description column.
					 */
					if ( preg_match( '/<(input|select|textarea|table|button)\b/i', $intro ) ) {
						$fields = $intro . $fields;
						$intro  = '';
					}

					$this->render_legacy_section( (string) $section['title'], $intro, $fields );

					if ( ! empty( $section['after_section'] ) ) {
						echo wp_kses_post( $section['after_section'] );
					}
				}
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * One plugin section: title and introduction on the left, fields on the right.
	 *
	 * Both are the plugin's own output, printed as the classic screen prints it: the Settings
	 * API echoes section titles and callback output unescaped, and so does this.
	 *
	 * @param string $title  Section title, as the plugin registered it (may contain markup).
	 * @param string $intro  Printed output of the section callback, when it is only text.
	 * @param string $fields Printed fields.
	 *
	 * @return void
	 */
	protected function render_legacy_section( string $title, string $intro, string $fields ): void {
		?>
		<section class="admin-redesign-settings-section admin-redesign-legacy-section">
			<div class="admin-redesign-settings-section__intro">
				<?php if ( '' !== $title ) : ?>
					<h2 class="admin-redesign-settings-section__title"><?php echo $title; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the Settings API prints titles as registered. ?></h2>
				<?php endif; ?>
				<?php if ( '' !== trim( $intro ) ) : ?>
					<div class="admin-redesign-settings-section__description"><?php echo $intro; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own callback output. ?></div>
				<?php endif; ?>
			</div>
			<div class="admin-redesign-settings-section__fields">
				<?php echo $fields; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own field callbacks' output. ?>
			</div>
		</section>
		<?php
	}

	/**
	 * Whether any plugin added a section or field to this screen.
	 *
	 * @return bool
	 */
	protected function has_legacy_sections(): bool {
		global $wp_settings_sections, $wp_settings_fields;

		$page = $this->option_page();

		return ! empty( $wp_settings_sections[ $page ] ) || ! empty( $wp_settings_fields[ $page ] );
	}








	/**
	 * The whole payload: what every screen shares, then the screen's own.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		return array_merge(
			[
				'title'             => $this->title(),
				'saveMode'          => $this->save_mode(),
				'classicUrl'        => $this->get_classic_url(),
				'isMultisite'       => is_multisite(),
				'legacyElementId'   => self::LEGACY_ELEMENT_ID,
				'hasLegacySections' => 'classic' === $this->save_mode() || $this->has_legacy_sections(),
				'settingsErrors'    => self::get_settings_error_payload(),
			],
			$this->get_screen_config()
		);
	}

	/**
	 * The errors the last classic save collected, so the app can put each one under the field
	 * it is about.
	 *
	 * `get_settings_errors()` also merges them into the global list, so core's own
	 * `settings_errors()` call later in the page still prints them as notices; the app removes
	 * the ones it shows inline.
	 *
	 * @return array<int, array{setting: string, code: string, message: string, type: string}>
	 */
	protected static function get_settings_error_payload(): array {
		$errors = [];

		foreach ( get_settings_errors() as $error ) {
			$errors[] = [
				'setting' => (string) ( $error['setting'] ?? '' ),
				'code'    => (string) ( $error['code'] ?? '' ),
				'message' => wp_strip_all_tags( (string) ( $error['message'] ?? '' ) ),
				'type'    => (string) ( $error['type'] ?? 'error' ),
			];
		}

		return $errors;
	}

	/**
	 * A boolean option for REST: stored `'1'` / `''`, read and written as a boolean.
	 *
	 * @param string $label Label.
	 *
	 * @return array<string, mixed>
	 */
	protected static function rest_boolean( string $label ): array {
		return [
			'type'         => 'boolean',
			'label'        => $label,
			'show_in_rest' => true,
		];
	}

	/**
	 * An integer option for REST.
	 *
	 * @param string $label Label.
	 *
	 * @return array<string, mixed>
	 */
	protected static function rest_integer( string $label ): array {
		return [
			'type'         => 'integer',
			'label'        => $label,
			'show_in_rest' => true,
		];
	}

	/**
	 * A string option for REST, optionally limited to some values.
	 *
	 * @param string        $label Label.
	 * @param string[]|null $enum  Allowed values.
	 *
	 * @return array<string, mixed>
	 */
	protected static function rest_string( string $label, ?array $enum = null ): array {
		return [
			'type'         => 'string',
			'label'        => $label,
			'show_in_rest' => null === $enum ? true : [ 'schema' => [ 'enum' => $enum ] ],
		];
	}

	/**
	 * Pages as select elements, "— Select —" first.
	 *
	 * @param string $statuses Comma-separated post statuses to list.
	 *
	 * @return array<int, array{value: int, label: string}>
	 */
	protected static function get_page_elements( string $statuses = 'publish' ): array {
		$elements = [
			[
				'value' => 0,
				'label' => __( '— Select —' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
		];

		foreach ( get_pages( [ 'post_status' => $statuses ] ) as $page ) {
			$elements[] = [
				'value' => (int) $page->ID,
				'label' => '' !== $page->post_title ? $page->post_title : sprintf( '#%d', $page->ID ),
			];
		}

		return $elements;
	}
}
