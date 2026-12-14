<?php
/**
 * The theme directory, for the Add Themes screen.
 *
 * Core has no REST route that searches or browses the directory, and none that installs a theme:
 * `theme-install.php` does both through `admin-ajax.php` (`query-themes`, `install-theme`). These
 * routes answer from the same function, `themes_api()`, so everything hooked to it keeps working
 * (`themes_api`, `themes_api_args`, `themes_api_result`, and the classic screen's own
 * `install_themes_table_api_args_{$browse}`).
 *
 * Installing is `wp_ajax_install_theme()` as a REST route: the same capability, the same upgrader
 * and the same checks on what it returns. Activating is `ThemesController`'s route, which the
 * Themes screen already uses.
 *
 * What these add to the directory's answer is what only this site knows: whether a theme is
 * installed or active, and whether it can run here.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Constants;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use Theme_Upgrader;
use WP_Ajax_Upgrader_Skin;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;

/**
 * ThemeDirectoryController module.
 *
 * @package AdminRedesign\REST
 */
class ThemeDirectoryController implements ModuleInterface {

	use Module;

	/**
	 * Themes per page. Core's screen asks for 20; 24 fills two, three and four columns evenly.
	 *
	 * @var int
	 */
	public const PER_PAGE = 24;

	/**
	 * The lists the screen offers. `block-themes` is a tag to the directory, the rest are `browse`
	 * values.
	 *
	 * @var string[]
	 */
	public const LISTS = [ 'popular', 'new', 'block-themes', 'favorites' ];

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return true;
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'rest_api_init', [ $this, 'register_routes' ] );
	}

	/**
	 * Register the routes.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_THEME_DIRECTORY,
			[
				'methods'             => 'GET',
				'callback'            => [ $this, 'get_items' ],
				'permission_callback' => [ $this, 'check_permission' ],
				'args'                => [
					'tab'      => [
						'type'    => 'string',
						'enum'    => [ ...self::LISTS, 'search' ],
						'default' => 'popular',
					],
					'search'   => [
						'type'    => 'string',
						'default' => '',
					],
					'type'     => [
						'type'    => 'string',
						'enum'    => [ 'term', 'author', 'tag' ],
						'default' => 'term',
					],
					'features' => [
						'type'        => 'array',
						'items'       => [ 'type' => 'string' ],
						'default'     => [],
						'description' => __( 'Feature tags every theme in the answer has, as the classic screen’s Feature Filter names them.', 'admin-redesign-exploration' ),
					],
					'page'     => [
						'type'    => 'integer',
						'minimum' => 1,
						'default' => 1,
					],
					'user'     => [
						'type'        => 'string',
						'description' => __( 'A WordPress.org username, for the favorites list. Remembered for the current user.', 'admin-redesign-exploration' ),
					],
				],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_THEME_DIRECTORY . '/(?P<slug>[a-z0-9_-]+)',
			[
				'methods'             => 'GET',
				'callback'            => [ $this, 'get_item' ],
				'permission_callback' => [ $this, 'check_permission' ],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_THEME_DIRECTORY . '/(?P<slug>[a-z0-9_-]+)/install',
			[
				'methods'             => 'POST',
				'callback'            => [ $this, 'install_item' ],
				'permission_callback' => [ $this, 'check_permission' ],
			]
		);
	}

	/**
	 * Whoever may install themes may read the directory, as on the classic screen.
	 *
	 * @return true|WP_Error
	 */
	public function check_permission() {
		if ( ! current_user_can( 'install_themes' ) ) {
			return new WP_Error(
				'admin_redesign_cannot_install_themes',
				__( 'Sorry, you are not allowed to install themes on this site.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				[ 'status' => rest_authorization_required_code() ]
			);
		}

		return true;
	}

	/**
	 * One page of a directory list or a search.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_items( WP_REST_Request $request ) {
		self::load_core();

		global $theme_field_defaults;

		$tab  = (string) $request['tab'];
		$user = '';
		// Only tags the Feature Filter knows: the list is core's own, not the directory's.
		$tags = array_values( array_intersect( array_map( 'strval', (array) $request['features'] ), self::feature_slugs() ) );
		$args = [
			'page'     => (int) $request['page'],
			'per_page' => self::PER_PAGE,
			'locale'   => get_user_locale(),
			'fields'   => array_merge( (array) $theme_field_defaults, [ 'reviews_url' => true ] ),
		];

		if ( 'search' === $tab ) {
			$term = trim( (string) $request['search'] );

			if ( '' === $term ) {
				return self::list_response( [], 0, 0 );
			}

			switch ( $request['type'] ) {
				case 'tag':
					$tags[] = sanitize_title_with_dashes( $term );
					break;
				case 'author':
					$args['author'] = $term;
					break;
				default:
					$args['search'] = $term;
			}
		} elseif ( 'favorites' === $tab ) {
			// A username that arrives is remembered, as the classic form does.
			if ( null !== $request['user'] ) {
				update_user_meta( get_current_user_id(), 'wporg_favorites', sanitize_user( (string) $request['user'] ) );
			}

			$user = (string) get_user_option( 'wporg_favorites' );

			if ( '' === $user ) {
				return self::list_response( [], 0, 0, [ 'user' => '' ] );
			}

			$args['browse'] = 'favorites';
			$args['user']   = $user;
		} elseif ( 'block-themes' === $tab ) {
			// As the classic screen asks for them.
			$tags[] = 'full-site-editing';
		} else {
			$args['browse'] = $tab;
		}

		if ( ! empty( $tags ) ) {
			$args['tag'] = array_values( array_unique( $tags ) );
		}

		/** This filter is documented in wp-admin/includes/class-wp-theme-install-list-table.php */
		$args = apply_filters( 'install_themes_table_api_args_' . ( $args['browse'] ?? 'search' ), $args ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.

		if ( ! $args ) {
			return self::list_response( [], 0, 0, [ 'user' => $user ] );
		}

		$api = themes_api( 'query_themes', $args );

		if ( is_wp_error( $api ) ) {
			return self::api_error( $api );
		}

		$items = [];

		foreach ( (array) ( $api->themes ?? [] ) as $theme ) {
			$items[] = self::prepare_theme( (array) $theme );
		}

		return self::list_response( $items, (int) ( $api->info['results'] ?? 0 ), (int) ( $api->info['pages'] ?? 0 ), [ 'user' => $user ] );
	}

	/**
	 * Everything the directory says about one theme.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_item( WP_REST_Request $request ) {
		self::load_core();

		$api = themes_api(
			'theme_information',
			[
				'slug'   => (string) $request['slug'],
				'locale' => get_user_locale(),
				'fields' => [
					'sections'        => true,
					'tags'            => true,
					'last_updated'    => true,
					'active_installs' => true,
					'parent'          => true,
					'reviews_url'     => true,
				],
			]
		);

		if ( is_wp_error( $api ) ) {
			return self::api_error( $api, 404 );
		}

		$theme    = (array) $api;
		$sections = (array) ( $theme['sections'] ?? [] );
		$parent   = (array) ( $theme['parent'] ?? [] );
		$updated  = strtotime( (string) ( $theme['last_updated'] ?? '' ) );
		$installs = (int) ( $theme['active_installs'] ?? 0 );

		return new WP_REST_Response(
			[
				...self::prepare_theme( $theme ),
				'description'    => self::plain_text( (string) ( $sections['description'] ?? $theme['description'] ?? '' ) ),
				// Slug => label, in the directory's order.
				'tags'           => array_map( 'strval', (array) ( $theme['tags'] ?? [] ) ),
				'lastUpdated'    => $updated ? gmdate( 'c', $updated ) : '',
				// The directory rounds installs down, so the number is a floor.
				'activeInstalls' => $installs > 0 ? number_format_i18n( $installs ) . '+' : '',
				'parent'         => self::plain_text( (string) ( $parent['name'] ?? '' ) ),
			]
		);
	}

	/**
	 * Install a theme from the directory.
	 *
	 * `wp_ajax_install_theme()`, step for step: ask the directory for the package, hand it to
	 * `Theme_Upgrader`, and read the failure from wherever the upgrader left it. A child theme's
	 * parent is installed along with it, by the upgrader itself.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function install_item( WP_REST_Request $request ) {
		self::load_core();

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

		$slug = (string) $request['slug'];

		if ( wp_get_theme( $slug )->exists() ) {
			return self::install_error( __( 'That theme is already installed.', 'admin-redesign-exploration' ), 400 );
		}

		$api = themes_api(
			'theme_information',
			[
				'slug'   => $slug,
				'fields' => [ 'sections' => false ],
			]
		);

		if ( is_wp_error( $api ) ) {
			return self::api_error( $api, 404 );
		}

		$skin     = new WP_Ajax_Upgrader_Skin();
		$upgrader = new Theme_Upgrader( $skin );
		$result   = $upgrader->install( (string) $api->download_link );

		if ( is_wp_error( $result ) ) {
			return self::install_error( $result->get_error_message() );
		}

		if ( is_wp_error( $skin->result ) ) {
			return self::install_error( $skin->result->get_error_message() );
		}

		if ( $skin->get_errors()->has_errors() ) {
			return self::install_error( $skin->get_error_messages() );
		}

		if ( null === $result ) {
			// phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			return self::install_error( __( 'Unable to connect to the filesystem. Please confirm your credentials.' ) );
		}

		// The directory read before this one listed what was installed then.
		wp_clean_themes_cache();

		$theme = wp_get_theme( $slug );

		return new WP_REST_Response(
			[
				'slug'    => $slug,
				'name'    => self::plain_text( (string) $theme->get( 'Name' ) ),
				'version' => (string) $theme->get( 'Version' ),
				...self::local_state( $slug, true, '' ),
			]
		);
	}

	/**
	 * A theme as a card shows it, with what this site knows about it.
	 *
	 * @param array<string, mixed> $theme The directory's record.
	 *
	 * @return array<string, mixed>
	 */
	private static function prepare_theme( array $theme ): array {
		$slug         = (string) ( $theme['slug'] ?? '' );
		$version      = wp_strip_all_tags( (string) ( $theme['version'] ?? '' ) );
		$author       = $theme['author'] ?? '';
		$author       = is_object( $author ) ? (array) $author : $author;
		$requires_wp  = (string) ( $theme['requires'] ?? '' );
		$requires_php = (string) ( $theme['requires_php'] ?? '' );
		$screenshot   = (string) ( $theme['screenshot_url'] ?? '' );

		$compatible_wp  = is_wp_version_compatible( $requires_wp );
		$compatible_php = is_php_version_compatible( $requires_php );

		return [
			'slug'        => $slug,
			'name'        => self::plain_text( (string) ( $theme['name'] ?? $slug ) ),
			'description' => self::plain_text( (string) ( $theme['description'] ?? '' ) ),
			'author'      => self::plain_text( (string) ( is_array( $author ) ? ( $author['display_name'] ?? '' ) : $author ) ),
			// The directory's address has no scheme; core adds the version so an update shows.
			'screenshot'  => '' !== $screenshot ? esc_url_raw( add_query_arg( 'ver', rawurlencode( $version ), set_url_scheme( $screenshot, 'https' ) ) ) : '',
			'version'     => $version,
			'rating'      => (int) ( $theme['rating'] ?? 0 ),
			'numRatings'  => (int) ( $theme['num_ratings'] ?? 0 ),
			'requiresWp'  => $requires_wp,
			'requiresPhp' => $requires_php,
			// The theme running on the directory's own demo site.
			'previewUrl'  => esc_url_raw( set_url_scheme( (string) ( $theme['preview_url'] ?? '' ), 'https' ) ),
			'url'         => esc_url_raw( (string) ( $theme['homepage'] ?? 'https://wordpress.org/themes/' . rawurlencode( $slug ) . '/' ) ),
			...self::local_state( $slug, $compatible_wp && $compatible_php, self::incompatible_message( $compatible_wp, $compatible_php ) ),
		];
	}

	/**
	 * Where a theme stands on this site, and the one thing that can be done about it.
	 *
	 * A directory slug is a theme's directory name, so `wp_get_theme()` answers for it. A theme
	 * that is not installed can be installed when this site can run it; one that is installed can
	 * be activated, and tried first in the Site Editor or the Customizer, as on `themes.php`.
	 *
	 * @param string $slug          Directory slug.
	 * @param bool   $is_compatible Whether this site's WordPress and PHP can run it.
	 * @param string $incompatible  Why not, when it cannot.
	 *
	 * @return array<string, mixed> `state`, `canAct`, `blocked`, `isBlockTheme`, `livePreviewUrl`.
	 */
	private static function local_state( string $slug, bool $is_compatible, string $incompatible ): array {
		$theme     = wp_get_theme( $slug );
		$installed = $theme->exists();
		$active    = $installed && get_stylesheet() === $slug;
		$preview   = '';

		if ( ! $installed ) {
			$state   = 'install';
			$can_act = $is_compatible && current_user_can( 'install_themes' );
		} else {
			$state   = $active ? 'active' : 'installed';
			$can_act = ! $active && $is_compatible && current_user_can( 'switch_themes' ) && $theme->is_allowed();
		}

		// As `wp_prepare_themes_for_js()` builds the Live Preview link.
		if ( 'installed' === $state && $can_act && current_user_can( 'edit_theme_options' ) ) {
			if ( $theme->is_block_theme() ) {
				$preview = add_query_arg( 'wp_theme_preview', rawurlencode( $slug ), admin_url( 'site-editor.php' ) );
			} elseif ( current_user_can( 'customize' ) ) {
				$preview = add_query_arg( 'return', rawurlencode( admin_url( 'theme-install.php', 'relative' ) ), wp_customize_url( $slug ) );
			}
		}

		return [
			'state'          => $state,
			'canAct'         => $can_act,
			'blocked'        => 'active' === $state ? '' : $incompatible,
			'isBlockTheme'   => $installed && $theme->is_block_theme(),
			'livePreviewUrl' => esc_url_raw( $preview ),
		];
	}

	/**
	 * Why this site cannot run a theme, in core's words. Empty when it can.
	 *
	 * @param bool $compatible_wp  Whether this WordPress is new enough.
	 * @param bool $compatible_php Whether this PHP is new enough.
	 *
	 * @return string
	 */
	private static function incompatible_message( bool $compatible_wp, bool $compatible_php ): string {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		if ( ! $compatible_wp && ! $compatible_php ) {
			return __( 'This theme does not work with your versions of WordPress and PHP.' );
		}

		if ( ! $compatible_wp ) {
			return __( 'This theme does not work with your version of WordPress.' );
		}

		if ( ! $compatible_php ) {
			return __( 'This theme does not work with your version of PHP.' );
		}
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		return '';
	}

	/**
	 * The Feature Filter's groups, for the screen's own filter.
	 *
	 * Core's built-in list, not the one the directory serves: the same choice the classic screen
	 * makes, so opening the screen costs no request.
	 *
	 * @return array<int, array{label: string, features: array<int, array{id: string, label: string}>}>
	 */
	public static function feature_groups(): array {
		self::load_core();

		$groups = [];

		foreach ( get_theme_feature_list( false ) as $label => $features ) {
			$list = [];

			foreach ( (array) $features as $id => $name ) {
				$list[] = [
					'id'    => (string) $id,
					'label' => (string) $name,
				];
			}

			$groups[] = [
				'label'    => (string) $label,
				'features' => $list,
			];
		}

		return $groups;
	}

	/**
	 * Every tag the Feature Filter offers.
	 *
	 * @return string[]
	 */
	private static function feature_slugs(): array {
		$slugs = [];

		foreach ( self::feature_groups() as $group ) {
			array_push( $slugs, ...array_column( $group['features'], 'id' ) );
		}

		return $slugs;
	}

	/**
	 * The directory's text, without its markup or its entities.
	 *
	 * @param string $text Text from the directory or from a theme's header.
	 *
	 * @return string
	 */
	private static function plain_text( string $text ): string {
		return trim( html_entity_decode( wp_strip_all_tags( $text ), ENT_QUOTES, 'UTF-8' ) );
	}

	/**
	 * A list response.
	 *
	 * @param array<int, array<string, mixed>> $items       Themes.
	 * @param int                              $total       Themes in the whole list.
	 * @param int                              $total_pages Pages in the whole list.
	 * @param array<string, mixed>             $extra       Anything else the list says.
	 *
	 * @return WP_REST_Response
	 */
	private static function list_response( array $items, int $total, int $total_pages, array $extra = [] ): WP_REST_Response {
		return new WP_REST_Response(
			[
				'items'      => $items,
				'total'      => $total,
				'totalPages' => $total_pages,
				...$extra,
			]
		);
	}

	/**
	 * The directory's failure, as text. Core's message is markup for its own screen.
	 *
	 * @param WP_Error $error  What `themes_api()` returned.
	 * @param int      $status HTTP status.
	 *
	 * @return WP_Error
	 */
	private static function api_error( WP_Error $error, int $status = 502 ): WP_Error {
		return new WP_Error( 'admin_redesign_theme_directory', wp_strip_all_tags( $error->get_error_message() ), [ 'status' => $status ] );
	}

	/**
	 * A failed install.
	 *
	 * @param string $message Why, from the upgrader.
	 * @param int    $status  HTTP status.
	 *
	 * @return WP_Error
	 */
	private static function install_error( string $message, int $status = 500 ): WP_Error {
		return new WP_Error( 'admin_redesign_theme_install_failed', wp_strip_all_tags( $message ), [ 'status' => $status ] );
	}

	/**
	 * Core's theme administration API, which a REST request has not loaded.
	 *
	 * @return void
	 */
	private static function load_core(): void {
		require_once ABSPATH . 'wp-admin/includes/theme.php';
		require_once ABSPATH . 'wp-admin/includes/theme-install.php';
	}
}
