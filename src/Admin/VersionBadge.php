<?php
/**
 * The version readout the footer used to give us.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Framework\GetAssetInfo;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * VersionBadge module.
 *
 * `ClassicChrome` hides `#wpfooter` on every classic screen it frames (see that stylesheet's
 * header comment) so the classic frame matches boot pages, which never render a footer at
 * all. Either way, the WordPress version readout that used to live in `#wpfooter` is gone
 * from wp-admin entirely. This module puts it back as a small floating "i" badge, fixed in
 * the corner of every admin screen — classic and boot alike — that reveals a tooltip with
 * version info on hover or keyboard focus, in plain CSS.
 *
 * Gated on boot support for the same reason as `ClassicChrome`: the badge exists to replace
 * information the boot look's footerless frame takes away, so on a build with no boot
 * support at all — where nothing in wp-admin has lost its footer — there is nothing to
 * replace.
 *
 * @package AdminRedesign\Admin
 */
class VersionBadge implements ModuleInterface {

	use Module;
	use GetAssetInfo;

	/**
	 * Build entry name (`dist/css/version-badge.css`).
	 *
	 * @var string
	 */
	public const ASSET_SLUG = 'version-badge';

	/**
	 * Style handle.
	 *
	 * @var string
	 */
	public const STYLE_HANDLE = 'admin-redesign-version-badge';

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && ListScreen::is_boot_supported() && self::is_enabled();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		$this->setup_asset_vars(
			dist_path: ADMIN_REDESIGN_DIST_PATH,
			fallback_version: ADMIN_REDESIGN_VERSION
		);

		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_styles' ] );
		add_action( 'admin_footer', [ $this, 'render_badge' ] );
	}

	/**
	 * Whether the version badge is switched on.
	 *
	 * Default true. Return false to drop the badge entirely — for a site that has its own
	 * way of surfacing version info, or that would rather wp-admin carried nothing in the
	 * corner at all.
	 *
	 * @return bool
	 */
	public static function is_enabled(): bool {
		/**
		 * Filters whether the floating version-info badge renders on admin screens.
		 *
		 * @param bool $enabled Whether the badge renders. Default true.
		 */
		return (bool) apply_filters( 'admin_redesign_version_badge', true );
	}

	/**
	 * Enqueue the badge's stylesheet on every admin screen. Cheap enough (a handful of
	 * rules, and a few lines of inline JS for touch) that gating it further than the module-level checks isn't worth the
	 * complexity — `render_badge()` is what actually decides whether markup prints.
	 *
	 * @return void
	 */
	public function enqueue_styles(): void {
		wp_enqueue_style(
			self::STYLE_HANDLE,
			ADMIN_REDESIGN_DIST_URL . 'css/' . self::ASSET_SLUG . '.css',
			[],
			$this->get_asset_info( self::ASSET_SLUG, 'version' )
		);
	}

	/**
	 * Echo the badge markup, unless the current screen is an editor screen.
	 *
	 * Hooked to `admin_footer`, which fires for every admin screen rendered through
	 * `wp-admin/admin.php` — including this plugin's own `@wordpress/boot` pages, since
	 * `ScreenManager` registers them with `add_menu_page()`/`add_submenu_page()` like any
	 * other admin page (see `ScreenManager::register()`). Boot pages replace the PAGE
	 * content but not the surrounding admin template, so `admin-footer.php` and its
	 * `admin_footer` action still run after a boot page's own markup, same as on a classic
	 * screen.
	 *
	 * Excludes the block editor and the Site Editor via `ClassicChrome::is_editor_screen()`
	 * — unlike `ClassicChrome` itself, this method does NOT exclude this plugin's own boot
	 * pages; the badge is meant to appear there too.
	 *
	 * @return void
	 */
	public function render_badge(): void {
		if ( ClassicChrome::is_editor_screen() ) {
			return;
		}

		$items = self::get_items();

		?>
		<div class="admin-redesign-version-badge">
			<button
				type="button"
				class="admin-redesign-version-badge__button"
				aria-label="<?php esc_attr_e( 'Version information', 'admin-redesign-exploration' ); ?>"
				aria-describedby="admin-redesign-version-badge-tooltip"
				aria-expanded="false"
			>
				<svg
					class="admin-redesign-version-badge__icon"
					width="16"
					height="16"
					viewBox="0 0 16 16"
					fill="none"
					aria-hidden="true"
					focusable="false"
				>
					<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.4" />
					<circle cx="8" cy="4.8" r="0.9" fill="currentColor" />
					<path d="M8 7.2V11.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				</svg>
			</button>
			<div
				id="admin-redesign-version-badge-tooltip"
				class="admin-redesign-version-badge__tooltip"
				role="tooltip"
			>
				<?php foreach ( $items as $item ) : ?>
					<span class="admin-redesign-version-badge__item"><?php echo esc_html( $item ); ?></span>
				<?php endforeach; ?>
			</div>
		</div>
		<?php
		/*
		 * A tap has no hover and, on iOS, focuses nothing — so without this the version info is
		 * unreachable on a touch screen. A click toggles it; Escape or a press elsewhere closes it.
		 */
		wp_print_inline_script_tag(
			<<<'JS'
			( function () {
				var button = document.querySelector( '.admin-redesign-version-badge__button' );
				if ( ! button ) {
					return;
				}
				function setOpen( open ) {
					button.setAttribute( 'aria-expanded', open ? 'true' : 'false' );
				}
				button.addEventListener( 'click', function () {
					setOpen( button.getAttribute( 'aria-expanded' ) !== 'true' );
				} );
				document.addEventListener( 'keydown', function ( event ) {
					if ( event.key === 'Escape' ) {
						setOpen( false );
					}
				} );
				document.addEventListener( 'pointerdown', function ( event ) {
					if ( ! button.parentNode.contains( event.target ) ) {
						setOpen( false );
					}
				} );
			} )();
			JS
		);
	}

	/**
	 * The plain-text lines the tooltip lists, one per line.
	 *
	 * @return string[]
	 */
	public static function get_items(): array {
		$items = [
			sprintf(
				/* translators: %s: WordPress version number. */
				__( 'WordPress %s', 'admin-redesign-exploration' ),
				get_bloginfo( 'version' )
			),
		];

		/**
		 * Filters the plain-text lines the version badge's tooltip lists.
		 *
		 * Each item is escaped with `esc_html()` at render time, so a filter is free to
		 * hand back raw strings — markup will print literally, not render.
		 *
		 * @param string[] $items Tooltip lines. Defaults to a single WordPress version line.
		 */
		return (array) apply_filters( 'admin_redesign_version_badge_items', $items );
	}
}
