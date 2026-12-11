<?php
/**
 * Admin colour schemes from the admin redesign designs, and the chrome skin's colours.
 *
 * The chrome skin paints the toolbar, the admin menu and the backdrop the content frame sits
 * on in ONE colour, so a colour scheme here is that colour plus the text on it and an
 * accent. These are the schemes on offer while the skin is on, all from the admin redesign
 * designs (Gutenberg #53322):
 *
 * - Default: core's own Modern scheme, which is the designs' dark frame.
 * - Paper: the light frame, white content on a pale grey backdrop.
 * - Stone: the greyer tint of the designs' "Make it yours" blog example.
 * - Night and Slate: fully dark. The designs' dark variants darken the chrome; these darken
 *   the content too, the "Make it yours" concepts' dark site taken into the admin. Night is
 *   neutral, Slate cool. Boot screens get the dark content from the design system itself:
 *   a `ThemeProvider` seeded with the scheme's `surface` (see `admin-shared/color-scheme.jsx`).
 *   Classic screens have no tokens to seed, so `classic-dark.css` repaints core's common
 *   building blocks from the `--admin-redesign-dark-*` properties printed here.
 *
 * On the light schemes the current menu item is a raised white pill with dark text rather
 * than the accent: a saturated pill on a pale menu is the loudest thing on the page.
 *
 * Core's other schemes are taken out of the picker: their menu colours fight the frame. Anyone
 * who had picked one, or a scheme another plugin registers, gets Default, through a filter on
 * the stored option rather than by rewriting it, so switching the skin off brings their own
 * choice back.
 *
 * The added schemes use core's Modern stylesheet on classic screens, which carries the
 * designs' blue accent; the skin repaints the menu and toolbar on top. Core keeps a scheme's
 * menu colours compiled into its stylesheet, which the skin cannot read, so the colours live
 * here and are printed as the skin's custom properties for the current person's scheme:
 *
 *     body { --admin-redesign-skin-bg: …; --admin-redesign-skin-fg: …; --admin-redesign-skin-accent: … }
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * ColorSchemes module.
 *
 * @package AdminRedesign\Admin
 */
class ColorSchemes implements ModuleInterface {

	/**
	 * The surface core's boot screens are seeded with on a light scheme.
	 *
	 * @var string
	 */
	public const LIGHT_SURFACE = '#f8f8f8';


	use Module;

	/**
	 * The scheme everyone falls back to: core's Modern, the designs' dark frame.
	 *
	 * @var string
	 */
	public const DEFAULT = 'modern';

	/**
	 * `admin-post.php` action that switches the person's scheme from the toolbar.
	 *
	 * @var string
	 */
	public const SWITCH_ACTION = 'admin_redesign_color_scheme';

	/**
	 * The schemes on offer, in picker order, keyed by scheme id (the `admin-color-*` body class).
	 *
	 * `bg` is the one colour of the toolbar, menu and backdrop. Every accent is the design
	 * system's blue, as in the designs. `current`, when set, replaces the accent pill of the
	 * current menu item with that surface. `surface`, when set, makes the scheme fully dark:
	 * it is the background the content frame is built from.
	 *
	 * @var array<string, array{bg: string, fg: string, accent: string, current?: string, surface?: string}>
	 */
	private const SCHEMES = [
		'modern'         => [
			'bg'     => '#1e1e1e',
			'fg'     => '#ffffff',
			'accent' => '#3858e9',
		],
		'redesign-paper' => [
			'bg'      => '#ebebeb',
			'fg'      => '#1e1e1e',
			'accent'  => '#3858e9',
			'current' => '#ffffff',
		],
		'redesign-stone' => [
			'bg'      => '#d4d4d2',
			'fg'      => '#1e1e1e',
			'accent'  => '#3858e9',
			'current' => '#f7f7f6',
		],
		'redesign-night' => [
			'bg'      => '#0f0f0f',
			'fg'      => '#f0f0f0',
			'accent'  => '#3858e9',
			'surface' => '#1c1c1c',
		],
		'redesign-slate' => [
			'bg'      => '#12161b',
			'fg'      => '#eef1f4',
			'accent'  => '#3858e9',
			'surface' => '#1d232a',
		],
	];

	/**
	 * Can this module be registered? Only where the skin it feeds is on.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ListScreen::is_boot_supported() && ChromeSkin::is_enabled();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_filter( 'get_user_option_admin_color', [ $this, 'filter_user_scheme' ] );

		// Core registers its schemes on `admin_init` at priority 1.
		add_action( 'admin_init', [ $this, 'register_schemes' ], 2 );

		// After `ChromeSkin` (priority 10) has registered the stylesheet the properties ride on.
		add_action( 'admin_enqueue_scripts', [ $this, 'add_scheme_properties' ], 20 );
		add_action( 'wp_enqueue_scripts', [ $this, 'add_scheme_properties' ], 20 );

		add_filter( 'admin_body_class', [ $this, 'add_body_class' ] );
		add_action( 'admin_head', [ $this, 'print_dark_config' ], 1 );

		// After core's account item, which it adds at 9991.
		add_action( 'admin_bar_menu', [ $this, 'add_toolbar_switcher' ], 9992 );
		add_action( 'admin_post_' . self::SWITCH_ACTION, [ $this, 'handle_switch' ] );
	}

	/**
	 * Read any scheme that is not on offer as Default.
	 *
	 * Covers core's other schemes, another plugin's, and an unset option, everywhere the
	 * option is read: the body class, the classic stylesheet, the profile picker.
	 *
	 * @param mixed $value Stored scheme id.
	 *
	 * @return string
	 */
	public function filter_user_scheme( $value ): string {
		return is_string( $value ) && isset( self::SCHEMES[ $value ] ) ? $value : self::DEFAULT;
	}

	/**
	 * Register the added schemes and leave only the ones on offer in the picker.
	 *
	 * @return void
	 */
	public function register_schemes(): void {
		global $_wp_admin_css_colors;

		$suffix = is_rtl() ? '-rtl' : '';
		$suffix .= SCRIPT_DEBUG ? '' : '.min';
		$url     = admin_url( "css/colors/modern/colors{$suffix}.css" );

		foreach ( self::SCHEMES as $id => $scheme ) {
			if ( self::DEFAULT === $id ) {
				continue;
			}

			wp_admin_css_color(
				$id,
				self::get_label( $id ),
				$url,
				// Profile swatches: the backdrop, a step towards the text, the accent, the text.
				[ $scheme['bg'], self::mix( $scheme['bg'], $scheme['fg'], 0.25 ), $scheme['accent'], $scheme['fg'] ],
				[
					'base'    => self::mix( $scheme['bg'], $scheme['fg'], 0.7 ),
					'focus'   => $scheme['fg'],
					'current' => '#ffffff',
				]
			);
		}

		$_wp_admin_css_colors = array_intersect_key( (array) $_wp_admin_css_colors, self::SCHEMES ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- the picker reads the registry; this is the supported way to narrow it.
	}

	/**
	 * Print the current person's scheme as the skin's custom properties.
	 *
	 * On `body`, where core's `body.admin-color-*` rule sets `--wp-admin-theme-color`: a
	 * property declared on `:root` would resolve that one before the scheme's value applies.
	 * On the frontend `body` has no scheme class, so the accent comes from the map.
	 *
	 * @return void
	 */
	public function add_scheme_properties(): void {
		if ( ! wp_style_is( ChromeSkin::TOOLBAR_HANDLE, 'registered' ) ) {
			return;
		}

		$scheme  = self::get_current();
		$current = isset( $scheme['current'] )
			? sprintf(
				'--admin-redesign-skin-current-bg:%1$s;--admin-redesign-skin-current-fg:%2$s;--admin-redesign-skin-current-shadow:0 1px 2px rgb(0 0 0 / 0.08),0 0 0 1px rgb(0 0 0 / 0.04);',
				$scheme['current'],
				$scheme['fg']
			)
			: '';

		/*
		 * A fully dark scheme's surfaces for `classic-dark.css`, derived from its `surface`:
		 * a raised step for panels, a deeper one for fields, a stroke and two text colours.
		 */
		if ( isset( $scheme['surface'] ) ) {
			$surface  = $scheme['surface'];
			$current .= sprintf(
				'--admin-redesign-dark-surface:%1$s;--admin-redesign-dark-raised:%2$s;--admin-redesign-dark-field:%3$s;--admin-redesign-dark-stroke:%4$s;--admin-redesign-dark-text:%5$s;--admin-redesign-dark-muted:%6$s;color-scheme:dark;',
				$surface,
				self::mix( $surface, '#ffffff', 0.05 ),
				self::mix( $surface, '#000000', 0.3 ),
				self::mix( $surface, '#ffffff', 0.14 ),
				self::mix( $surface, '#ffffff', 0.88 ),
				self::mix( $surface, '#ffffff', 0.6 )
			);

			/*
			 * WordPress darkens the accent on hover (`-darker-10`, `-darker-20`): link and text
			 * buttons, wp-admin links, button hovers. On a dark surface darker reads as gone, so
			 * here those steps go lighter instead.
			 */
			$current .= sprintf(
				'--wp-admin-theme-color-darker-10:%1$s;--wp-admin-theme-color-darker-20:%2$s;',
				self::mix( $scheme['accent'], '#ffffff', 0.25 ),
				self::mix( $scheme['accent'], '#ffffff', 0.4 )
			);
		}

		wp_add_inline_style(
			ChromeSkin::TOOLBAR_HANDLE,
			sprintf(
				'body{--admin-redesign-skin-bg:%1$s;--admin-redesign-skin-fg:%2$s;--admin-redesign-skin-accent:var(--wp-admin-theme-color,%3$s);%4$s}',
				$scheme['bg'],
				$scheme['fg'],
				$scheme['accent'],
				$current
			)
		);
	}

	/**
	 * Mark a fully dark scheme on `body`, for `classic-dark.css` and the boot frame.
	 *
	 * @param string $classes Space-separated body classes.
	 *
	 * @return string
	 */
	public function add_body_class( $classes ): string {
		return isset( self::get_current()['surface'] ) ? $classes . ' admin-redesign-scheme-dark' : (string) $classes;
	}

	/**
	 * Hand the scheme's seeds to the boot screens, as `window.adminRedesignColorScheme`, and make
	 * a fully dark scheme dark before anything renders.
	 *
	 * Every scheme gets seeds, so a boot screen's theme provider is always the same element and a
	 * scheme can change under a mounted screen (Profile applies one as it is picked). A light
	 * scheme's are core's own light seeds, which give the same tokens as core's root provider.
	 * The dark-only head nodes are marked, so a live switch can swap them.
	 *
	 * Printed early in the head: boot screens mount on `DOMContentLoaded` and read it then.
	 *
	 * @return void
	 */
	public function print_dark_config(): void {
		$scheme = self::get_current();
		$dark   = isset( $scheme['surface'] );

		if ( $dark ) {
			/*
			 * Dark from the first paint: the browser's own canvas between page loads, and
			 * `<html>`, which core's stylesheets leave light.
			 */
			echo '<meta name="color-scheme" content="dark" data-admin-redesign-scheme />' . "\n";
			printf( '<style data-admin-redesign-scheme>html{background:%s;}</style>' . "\n", esc_html( $scheme['bg'] ) );
		}

		wp_print_inline_script_tag(
			'window.adminRedesignColorScheme = ' . wp_json_encode(
				[
					'primary'    => $scheme['accent'] ?? '#3858e9',
					'background' => $dark ? $scheme['surface'] : self::LIGHT_SURFACE,
					'dark'       => $dark,
				]
			) . ';'
		);
	}

	/**
	 * "Color scheme" in the toolbar's account menu, every scheme one click away.
	 *
	 * The designs' "Make it yours" concepts put personalising the admin in the chrome itself,
	 * not on the profile screen. Each row links to `admin-post.php`, so switching needs no
	 * script: the scheme is saved and the page comes back in it.
	 *
	 * @param \WP_Admin_Bar $wp_admin_bar Toolbar.
	 *
	 * @return void
	 */
	public function add_toolbar_switcher( $wp_admin_bar ): void {
		if ( ! is_user_logged_in() || ! $wp_admin_bar->get_node( 'user-actions' ) ) {
			return;
		}

		$current = self::get_current_id();
		$return  = isset( $_SERVER['REQUEST_URI'] ) ? esc_url_raw( wp_unslash( $_SERVER['REQUEST_URI'] ) ) : '';

		$wp_admin_bar->add_node(
			[
				'parent' => 'user-actions',
				'id'     => 'admin-redesign-color-scheme',
				'title'  => esc_html__( 'Color scheme', 'admin-redesign-exploration' ),
				'href'   => admin_url( 'profile.php#color-picker' ),
			]
		);

		foreach ( self::SCHEMES as $id => $scheme ) {
			$wp_admin_bar->add_node(
				[
					'parent' => 'admin-redesign-color-scheme',
					'id'     => 'admin-redesign-color-scheme-' . $id,
					'title'  => sprintf(
						'<span class="admin-redesign-scheme-swatch" style="--swatch-bg:%1$s;--swatch-accent:%2$s" aria-hidden="true"></span>%3$s',
						esc_attr( $scheme['bg'] ),
						esc_attr( $scheme['accent'] ),
						esc_html( self::get_label( $id ) )
					),
					'href'   => wp_nonce_url(
						add_query_arg(
							[
								'action'    => self::SWITCH_ACTION,
								'scheme'    => $id,
								'return_to' => rawurlencode( $return ),
							],
							admin_url( 'admin-post.php' )
						),
						self::SWITCH_ACTION
					),
					'meta'   => [
						'class' => $current === $id ? 'admin-redesign-scheme-current' : '',
						'title' => $current === $id ? __( 'Current color scheme', 'admin-redesign-exploration' ) : '',
					],
				]
			);
		}
	}

	/**
	 * Save the scheme picked in the toolbar and go back where the person was.
	 *
	 * @return void
	 */
	public function handle_switch(): void {
		check_admin_referer( self::SWITCH_ACTION );

		$user_id = get_current_user_id();
		$scheme  = isset( $_GET['scheme'] ) ? sanitize_key( wp_unslash( $_GET['scheme'] ) ) : '';

		if ( ! $user_id || ! current_user_can( 'edit_user', $user_id ) || ! isset( self::SCHEMES[ $scheme ] ) ) {
			wp_die( esc_html__( 'That color scheme is not available.', 'admin-redesign-exploration' ), 400 );
		}

		update_user_meta( $user_id, 'admin_color', $scheme );

		$return = isset( $_GET['return_to'] ) ? esc_url_raw( wp_unslash( $_GET['return_to'] ) ) : '';

		wp_safe_redirect( '' !== $return ? $return : admin_url() );
		exit;
	}

	/**
	 * The current person's scheme id, always one on offer.
	 *
	 * @return string
	 */
	public static function get_current_id(): string {
		$id = is_user_logged_in() ? get_user_option( 'admin_color' ) : '';

		return is_string( $id ) && isset( self::SCHEMES[ $id ] ) ? $id : self::DEFAULT;
	}

	/**
	 * The current person's scheme.
	 *
	 * @return array{bg: string, fg: string, accent: string, current?: string, surface?: string}
	 */
	private static function get_current(): array {
		return self::SCHEMES[ self::get_current_id() ];
	}

	/**
	 * Display name of a scheme.
	 *
	 * @param string $id Scheme id.
	 *
	 * @return string
	 */
	private static function get_label( string $id ): string {
		$labels = [
			'modern'         => _x( 'Default', 'admin color scheme', 'admin-redesign-exploration' ),
			'redesign-paper' => _x( 'Paper', 'admin color scheme', 'admin-redesign-exploration' ),
			'redesign-stone' => _x( 'Stone', 'admin color scheme', 'admin-redesign-exploration' ),
			'redesign-night' => _x( 'Night', 'admin color scheme', 'admin-redesign-exploration' ),
			'redesign-slate' => _x( 'Slate', 'admin color scheme', 'admin-redesign-exploration' ),
		];

		return $labels[ $id ] ?? $id;
	}

	/**
	 * Mix two `#rrggbb` colours.
	 *
	 * @param string $from   Colour.
	 * @param string $to     Colour.
	 * @param float  $amount Share of `$to`, 0 to 1.
	 *
	 * @return string `#rrggbb`.
	 */
	private static function mix( string $from, string $to, float $amount ): string {
		$a = sscanf( $from, '#%02x%02x%02x' );
		$b = sscanf( $to, '#%02x%02x%02x' );

		return sprintf(
			'#%02x%02x%02x',
			(int) round( $a[0] + ( $b[0] - $a[0] ) * $amount ),
			(int) round( $a[1] + ( $b[1] - $a[1] ) * $amount ),
			(int) round( $a[2] + ( $b[2] - $a[2] ) * $amount )
		);
	}
}
