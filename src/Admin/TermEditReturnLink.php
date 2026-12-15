<?php
/**
 * The way back from a single term to the list it came from.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Admin\BootPages\TermEditScreen;
use AdminRedesign\Admin\BootPages\TermsScreen;
use AdminRedesign\Settings;
use AdminRedesign\TermLists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Taxonomy;

/**
 * TermEditReturnLink module.
 *
 * `term.php` is a dead end. Core only prints its "Go to Categories" link INSIDE the notice that
 * appears after a save, and only when it can find a referer — so an editor who clicked a term name
 * to read its description, changed nothing, and wanted to get back to the list has no link at all
 * and has to reach for the browser's back button or the menu.
 *
 * That was survivable when `edit-tags.php` was one page of everything. It is not survivable once
 * the list is a DataViews screen: the actor was on page 4 of a filtered, sorted list, and every
 * route back that is not the link they arrived by loses all of it.
 *
 * So two halves. The client puts the list's own URL on the edit link as `admin_redesign_return`, and this
 * module prints it back as a link above the edit form — on arrival, not only after a save. The arg
 * survives a save without any help: `edit-tags.php`'s `editedtag` branch redirects to
 * `wp_get_referer()`, which is the `term.php` URL the arg is already on.
 *
 * A missing or untrustworthy arg is not an error. It falls back to the term screen's own URL, which
 * is still a better answer than nothing — the actor loses their page and their filters, not their
 * way.
 *
 * @package AdminRedesign\Admin
 */
class TermEditReturnLink implements ModuleInterface {

	use Module;

	/**
	 * Query arg carrying the list URL to return to.
	 *
	 * Prefixed and explicit rather than reusing core's `_wp_http_referer`: that arg is nonce
	 * machinery with its own lifecycle, and core strips it from redirect locations
	 * (`edit-tags.php` does exactly that on line one of its redirect handling).
	 *
	 * @var string
	 */
	public const RETURN_ARG = 'admin_redesign_return';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && ListScreen::is_boot_supported();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_notices', [ $this, 'render' ] );
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ] );
	}

	/**
	 * Print the back link above the term edit form.
	 *
	 * @return void
	 */
	public function render(): void {
		$config = $this->config_for_current_screen();

		if ( null === $config ) {
			return;
		}

		$taxonomy = (string) $config['taxonomy'];

		?>
		<div class="admin-redesign-term-return">
			<a href="<?php echo esc_url( self::resolve_return_url( $config ) ); ?>">
				<?php echo esc_html( self::get_back_label( $taxonomy ) ); ?>
			</a>
		</div>
		<?php
	}

	/**
	 * Enqueue the classic-screen stylesheet, only where the link renders.
	 *
	 * The same sheet `ClassicListNotice` uses: both are small blocks of chrome this plugin adds to
	 * a screen it did not replace, and a second stylesheet for one flex row would be a second
	 * request for nothing.
	 *
	 * @return void
	 */
	public function enqueue_styles(): void {
		if ( null === $this->config_for_current_screen() ) {
			return;
		}

		wp_enqueue_style(
			'admin-redesign-admin',
			ADMIN_REDESIGN_DIST_URL . 'css/admin-styles.css',
			[],
			ADMIN_REDESIGN_VERSION
		);
	}

	/**
	 * Where the link goes: the list the actor arrived from, or the screen's own URL.
	 *
	 * @param array<string, mixed> $config Term-list config.
	 *
	 * @return string
	 */
	public static function resolve_return_url( array $config ): string {
		$requested = self::read_return_arg( $config );

		return '' !== $requested ? $requested : TermsScreen::get_page_url( $config );
	}

	/**
	 * The validated `admin_redesign_return` arg, or an empty string.
	 *
	 * Two checks, and both are load-bearing. `wp_validate_redirect()` keeps the arg from pointing at
	 * another site — this value ends up in an `href`, so an unvalidated one is an open redirector
	 * dressed as a back link. And the URL's own `page` arg has to be THIS taxonomy's term screen,
	 * which is what stops the arg being used to plant a link to any admin page at all on a screen an
	 * editor trusts.
	 *
	 * @param array<string, mixed> $config Term-list config.
	 *
	 * @return string
	 */
	private static function read_return_arg( array $config ): string {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading a link destination off a GET; sanitized on the next line and validated against one allowed page slug below.
		$raw = isset( $_GET[ self::RETURN_ARG ] ) ? esc_url_raw( wp_unslash( $_GET[ self::RETURN_ARG ] ) ) : '';

		if ( '' === $raw ) {
			return '';
		}

		$url = wp_validate_redirect( $raw, '' );

		if ( '' === $url ) {
			return '';
		}

		$query = (string) wp_parse_url( $url, PHP_URL_QUERY );

		if ( '' === $query ) {
			return '';
		}

		$args = [];
		wp_parse_str( $query, $args );

		$page = isset( $args['page'] ) ? sanitize_key( (string) $args['page'] ) : '';

		return (string) ( $config['pageSlug'] ?? '' ) === $page ? $url : '';
	}

	/**
	 * The link's wording: the taxonomy's own `back_to_items` label.
	 *
	 * Core's string, not ours — it is already translated, already says "← Go to Categories" for
	 * categories and "← Go to Topics" for a taxonomy that named itself, and an editor has read it
	 * before on the screen this link is replacing the absence of.
	 *
	 * Printed bare, with no arrow of our own, because core's default labels already carry one:
	 * `back_to_items` is literally "← Go to Categories", and `edit-tag-form.php` prints it exactly
	 * this way. A taxonomy that registered a label without an arrow gets none, which is the label
	 * it asked for.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	private static function get_back_label( string $taxonomy ): string {
		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->labels->back_to_items ) ) {
			return (string) $taxonomy_object->labels->back_to_items;
		}

		return __( 'Back to the list', 'admin-redesign-exploration' );
	}

	/**
	 * The enabled term-list config whose term this request is editing, or null.
	 *
	 * @return array<string, mixed>|null
	 */
	private function config_for_current_screen(): ?array {
		// The boot editor draws its own way back, in its header.
		if ( TermEditScreen::is_rendering() ) {
			return null;
		}

		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;

		// `term.php`'s screen base, which is the single-term editor and nothing else.
		if ( null === $screen || 'term' !== $screen->base ) {
			return null;
		}

		$taxonomy = (string) $screen->taxonomy;

		if ( '' === $taxonomy || ! Settings::is_enabled( Settings::taxonomy_key( $taxonomy ) ) ) {
			return null;
		}

		return TermLists::registry()->get( $taxonomy );
	}
}
