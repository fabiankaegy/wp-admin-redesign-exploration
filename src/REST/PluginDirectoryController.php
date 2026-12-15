<?php
/**
 * The plugin directory, for the Add Plugins screen.
 *
 * Core has no REST route that searches or browses the directory: `plugin-install.php` calls
 * `plugins_api()` while it renders. These two routes answer from the same function, so everything
 * hooked to it keeps working (`plugins_api`, `plugins_api_args`, `plugins_api_result`, and the
 * classic screen's own `install_plugins_table_api_args_{$tab}`), and a plugin that serves its own
 * directory entries through those filters shows up here too.
 *
 * Read-only. Installing and activating are core's `/wp/v2/plugins`, and updating is
 * `PluginsController`. What these add to the directory's answer is what only this site knows:
 * whether a plugin is installed, active or behind, and whether it can run here.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\PluginsScreen;
use AdminRedesign\Constants;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_Plugin_Dependencies;
use WP_REST_Request;
use WP_REST_Response;

/**
 * PluginDirectoryController module.
 *
 * @package AdminRedesign\REST
 */
class PluginDirectoryController implements ModuleInterface {

	use Module;

	/**
	 * Plugins per page. Core's screen asks for 36; 24 fills two, three and four columns evenly.
	 *
	 * @var int
	 */
	public const PER_PAGE = 24;

	/**
	 * The directory's own lists, as `browse` values.
	 *
	 * @var string[]
	 */
	public const BROWSE_TABS = [ 'featured', 'popular', 'recommended', 'new', 'beta' ];

	/**
	 * Site transient holding the names of plugins other plugins require, by slug.
	 *
	 * @var string
	 */
	private const DEPENDENCY_NAMES_TRANSIENT = 'admin_redesign_plugin_dependency_names';

	/**
	 * Tags the directory's HTML may keep, as core's plugin information dialog allows them.
	 *
	 * @var array<string, array<string, mixed>>
	 */
	private const SECTION_TAGS = [
		'a'          => [
			'href'   => [],
			'title'  => [],
			'target' => [],
		],
		'abbr'       => [ 'title' => [] ],
		'acronym'    => [ 'title' => [] ],
		'code'       => [],
		'pre'        => [],
		'em'         => [],
		'strong'     => [],
		'div'        => [ 'class' => [] ],
		'span'       => [ 'class' => [] ],
		'p'          => [],
		'br'         => [],
		'ul'         => [],
		'ol'         => [],
		'li'         => [],
		'h1'         => [],
		'h2'         => [],
		'h3'         => [],
		'h4'         => [],
		'h5'         => [],
		'h6'         => [],
		'img'        => [
			'src'   => [],
			'class' => [],
			'alt'   => [],
		],
		'blockquote' => [ 'cite' => true ],
	];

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
			Constants::REST_ROUTE_PLUGIN_DIRECTORY,
			[
				'methods'             => 'GET',
				'callback'            => [ $this, 'get_items' ],
				'permission_callback' => [ $this, 'check_permission' ],
				'args'                => [
					'tab'    => [
						'type'    => 'string',
						'enum'    => [ ...self::BROWSE_TABS, 'favorites', 'search' ],
						'default' => 'featured',
					],
					'search' => [
						'type'    => 'string',
						'default' => '',
					],
					'type'   => [
						'type'    => 'string',
						'enum'    => [ 'term', 'author', 'tag' ],
						'default' => 'term',
					],
					'page'   => [
						'type'    => 'integer',
						'minimum' => 1,
						'default' => 1,
					],
					'user'   => [
						'type'        => 'string',
						'description' => __( 'A WordPress.org username, for the favorites list. Remembered for the current user.', 'admin-redesign-exploration' ),
					],
				],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_PLUGIN_DIRECTORY . '/(?P<slug>[a-z0-9_-]+)',
			[
				'methods'             => 'GET',
				'callback'            => [ $this, 'get_item' ],
				'permission_callback' => [ $this, 'check_permission' ],
			]
		);
	}

	/**
	 * Whoever may install plugins may read the directory, as on the classic screen.
	 *
	 * @return true|WP_Error
	 */
	public function check_permission() {
		if ( ! current_user_can( 'install_plugins' ) ) {
			return new WP_Error(
				'admin_redesign_cannot_install_plugins',
				__( 'Sorry, you are not allowed to install plugins on this site.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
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

		$tab  = (string) $request['tab'];
		$user = '';
		$args = [
			'page'     => (int) $request['page'],
			'per_page' => self::PER_PAGE,
			'locale'   => get_user_locale(),
		];

		if ( 'search' === $tab ) {
			$term = trim( (string) $request['search'] );

			if ( '' === $term ) {
				return self::list_response( [], 0, 0 );
			}

			switch ( $request['type'] ) {
				case 'tag':
					$args['tag'] = sanitize_title_with_dashes( $term );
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

			$args['user'] = $user;
		} else {
			$args['browse'] = $tab;

			if ( 'recommended' === $tab ) {
				$args['installed_plugins'] = array_map( 'dirname', array_filter( array_keys( get_plugins() ), static fn ( string $file ): bool => str_contains( $file, '/' ) ) );
			}
		}

		/** This filter is documented in wp-admin/includes/class-wp-plugin-install-list-table.php */
		$args = apply_filters( "install_plugins_table_api_args_{$tab}", $args ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.

		if ( ! $args ) {
			return self::list_response( [], 0, 0, [ 'user' => $user ] );
		}

		$api = plugins_api( 'query_plugins', $args );

		if ( is_wp_error( $api ) ) {
			return self::api_error( $api );
		}

		$total = (int) ( $api->info['results'] ?? 0 );
		$items = [];

		foreach ( (array) ( $api->plugins ?? [] ) as $plugin ) {
			$items[] = self::prepare_plugin( (array) $plugin );
		}

		return self::list_response( $items, $total, (int) ( $api->info['pages'] ?? 0 ), [ 'user' => $user ] );
	}

	/**
	 * Everything the directory says about one plugin.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_item( WP_REST_Request $request ) {
		self::load_core();

		$api = plugins_api(
			'plugin_information',
			[
				'slug'   => (string) $request['slug'],
				'locale' => get_user_locale(),
				// The dialog core draws needs neither; the drawer's header shows both.
				'fields' => [
					'icons'             => true,
					'short_description' => true,
				],
			]
		);

		if ( is_wp_error( $api ) ) {
			return self::api_error( $api, 404 );
		}

		$plugin  = (array) $api;
		$ratings = array_map( 'intval', (array) ( $plugin['ratings'] ?? [] ) );
		$banners = (array) ( $plugin['banners'] ?? [] );

		return new WP_REST_Response(
			[
				...self::prepare_plugin( $plugin ),
				'sections' => self::prepare_sections( (array) ( $plugin['sections'] ?? [] ), array_sum( $ratings ) > 0 ),
				'ratings'  => $ratings,
				'banner'   => esc_url_raw( (string) ( $banners['high'] ?? $banners['low'] ?? '' ) ),
				'homepage' => esc_url_raw( (string) ( $plugin['homepage'] ?? '' ) ),
				'tags'     => array_map( 'strval', (array) ( $plugin['tags'] ?? [] ) ),
			]
		);
	}

	/**
	 * A plugin as a card shows it, with what this site knows about it.
	 *
	 * @param array<string, mixed> $plugin The directory's record.
	 *
	 * @return array<string, mixed>
	 */
	private static function prepare_plugin( array $plugin ): array {
		$slug         = (string) ( $plugin['slug'] ?? '' );
		$name         = html_entity_decode( wp_strip_all_tags( (string) ( $plugin['name'] ?? $slug ) ), ENT_QUOTES, 'UTF-8' );
		$requires_wp  = (string) ( $plugin['requires'] ?? '' );
		$requires_php = (string) ( $plugin['requires_php'] ?? '' );
		$tested       = (string) ( $plugin['tested'] ?? '' );
		$icons        = (array) ( $plugin['icons'] ?? [] );
		$updated      = strtotime( (string) ( $plugin['last_updated'] ?? '' ) );
		$description  = wp_strip_all_tags( (string) ( $plugin['short_description'] ?? '' ) );

		$compatible_wp  = is_wp_version_compatible( $requires_wp );
		$compatible_php = is_php_version_compatible( $requires_php );

		/** This filter is documented in wp-admin/includes/class-wp-plugin-install-list-table.php */
		$description = (string) apply_filters( 'plugin_install_description', $description, $plugin ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.

		return [
			'slug'           => $slug,
			'name'           => $name,
			'description'    => html_entity_decode( $description, ENT_QUOTES, 'UTF-8' ),
			'author'         => html_entity_decode( wp_strip_all_tags( (string) ( $plugin['author'] ?? '' ) ), ENT_QUOTES, 'UTF-8' ),
			'authorUrl'      => esc_url_raw( (string) ( $plugin['author_profile'] ?? '' ) ),
			'icon'           => esc_url_raw( (string) ( $icons['svg'] ?? $icons['2x'] ?? $icons['1x'] ?? '' ) ),
			'version'        => wp_strip_all_tags( (string) ( $plugin['version'] ?? '' ) ),
			'rating'         => (int) ( $plugin['rating'] ?? 0 ),
			'numRatings'     => (int) ( $plugin['num_ratings'] ?? 0 ),
			'activeInstalls' => self::active_installs_label( (int) ( $plugin['active_installs'] ?? 0 ) ),
			'lastUpdated'    => $updated ? gmdate( 'c', $updated ) : '',
			'requiresWp'     => $requires_wp,
			'requiresPhp'    => $requires_php,
			'tested'         => $tested,
			// Core's own test: an empty value says nothing, so it is not a warning.
			'isTested'       => '' === $tested || version_compare( get_bloginfo( 'version' ), $tested, '<=' ),
			'isCompatible'   => $compatible_wp && $compatible_php,
			'url'            => 'https://wordpress.org/plugins/' . rawurlencode( $slug ) . '/',
			...self::local_state( $plugin, $compatible_wp && $compatible_php, self::incompatible_message( $compatible_wp, $compatible_php ) ),
		];
	}

	/**
	 * Where a plugin stands on this site, and the one thing that can be done about it.
	 *
	 * The rules are `wp_get_plugin_action_button()`'s: a plugin installs when this site can run it,
	 * its package is on offer and the plugins it requires are installed; it activates when they
	 * are active.
	 *
	 * @param array<string, mixed> $plugin         The directory's record.
	 * @param bool                 $is_compatible  Whether this site's WordPress and PHP can run it.
	 * @param string               $incompatible   Why not, when it cannot.
	 *
	 * @return array<string, mixed> `state`, `plugin`, `isActive`, `newVersion`, `canAct`, `blocked`, `requires`.
	 */
	private static function local_state( array $plugin, bool $is_compatible, string $incompatible ): array {
		$status   = install_plugin_install_status( $plugin );
		$file     = (string) ( $status['file'] ?: '' );
		$requires = self::dependencies( array_map( 'strval', (array) ( $plugin['requires_plugins'] ?? [] ) ) );
		$missing  = array_column( array_filter( $requires, static fn ( array $dependency ): bool => ! $dependency['isInstalled'] ), 'name' );
		$inactive = array_column( array_filter( $requires, static fn ( array $dependency ): bool => ! $dependency['isActive'] ), 'name' );
		$active   = '' !== $file && is_plugin_active( $file );
		$blocked  = $incompatible;

		switch ( $status['status'] ) {
			case 'update_available':
				$state   = 'update';
				$can_act = current_user_can( 'update_plugins' ) && $is_compatible;
				break;

			case 'latest_installed':
			case 'newer_installed':
				$state   = $active ? 'active' : 'installed';
				$can_act = ! $active && current_user_can( 'activate_plugin', $file ) && $is_compatible && empty( $inactive );

				if ( ! $active && $is_compatible && ! empty( $inactive ) ) {
					/* translators: %s: list of plugin names. */
					$blocked = sprintf( __( 'Activate %s first.', 'admin-redesign-exploration' ), wp_sprintf( '%l', $inactive ) );
				}
				break;

			default:
				$state   = 'install';
				$can_act = current_user_can( 'install_plugins' ) && $is_compatible && empty( $missing ) && ! empty( $plugin['download_link'] );

				if ( $is_compatible && ! empty( $missing ) ) {
					/* translators: %s: list of plugin names. */
					$blocked = sprintf( __( 'Install %s first.', 'admin-redesign-exploration' ), wp_sprintf( '%l', $missing ) );
				}
		}

		return [
			'state'      => $state,
			// As `/wp/v2/plugins` names it, for the activate and update requests.
			'plugin'     => '' !== $file ? PluginsScreen::plugin_key( $file ) : '',
			'isActive'   => $active,
			'newVersion' => 'update' === $state ? (string) $status['version'] : '',
			'canAct'     => $can_act,
			'blocked'    => 'active' === $state ? '' : $blocked,
			'requires'   => $requires,
		];
	}

	/**
	 * The plugins a plugin requires, by name, and whether each is here.
	 *
	 * @param string[] $slugs Directory slugs.
	 *
	 * @return array<int, array{slug: string, name: string, isInstalled: bool, isActive: bool}>
	 */
	private static function dependencies( array $slugs ): array {
		if ( empty( $slugs ) ) {
			return [];
		}

		WP_Plugin_Dependencies::initialize();

		$installed = array_keys( get_plugins() );
		$active    = (array) get_option( 'active_plugins', [] );
		$in        = static fn ( array $files, string $slug ): bool => (bool) array_filter( $files, static fn ( $file ): bool => str_starts_with( (string) $file, $slug . '/' ) );
		$list      = [];

		foreach ( $slugs as $slug ) {
			$list[] = [
				'slug'        => $slug,
				'name'        => self::dependency_name( $slug ),
				'isInstalled' => $in( $installed, $slug ),
				'isActive'    => $in( $active, $slug ),
			];
		}

		return $list;
	}

	/**
	 * A required plugin's name.
	 *
	 * Core knows the plugins that installed plugins depend on. For any other, the classic screen
	 * asks the directory once per card that names it, on every load: a search for "woocommerce"
	 * asks about WooCommerce twenty times. The answers are kept for a day instead.
	 *
	 * @param string $slug Directory slug.
	 *
	 * @return string The name, or the slug when the directory does not know it.
	 */
	private static function dependency_name( string $slug ): string {
		static $names = null;

		$names ??= (array) get_site_transient( self::DEPENDENCY_NAMES_TRANSIENT );

		if ( ! isset( $names[ $slug ] ) ) {
			$data = WP_Plugin_Dependencies::get_dependency_data( $slug );
			$name = is_array( $data ) ? (string) ( $data['name'] ?? '' ) : '';

			if ( '' === $name ) {
				$api  = plugins_api( 'plugin_information', [ 'slug' => $slug ] );
				$name = is_wp_error( $api ) ? '' : (string) ( $api->name ?? '' );
			}

			$names[ $slug ] = html_entity_decode( wp_strip_all_tags( '' !== $name ? $name : $slug ), ENT_QUOTES, 'UTF-8' );

			set_site_transient( self::DEPENDENCY_NAMES_TRANSIENT, $names, DAY_IN_SECONDS );
		}

		return $names[ $slug ];
	}

	/**
	 * Why this site cannot run a plugin, in core's words. Empty when it can.
	 *
	 * @param bool $compatible_wp  Whether this WordPress is new enough.
	 * @param bool $compatible_php Whether this PHP is new enough.
	 *
	 * @return string
	 */
	private static function incompatible_message( bool $compatible_wp, bool $compatible_php ): string {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		if ( ! $compatible_wp && ! $compatible_php ) {
			return __( 'This plugin does not work with your versions of WordPress and PHP.' );
		}

		if ( ! $compatible_wp ) {
			return __( 'This plugin does not work with your version of WordPress.' );
		}

		if ( ! $compatible_php ) {
			return __( 'This plugin does not work with your version of PHP.' );
		}
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		return '';
	}

	/**
	 * "7+ Million", "900+" or "Less Than 10": the directory rounds installs down, so core says so.
	 *
	 * @param int $installs Active installs.
	 *
	 * @return string
	 */
	private static function active_installs_label( int $installs ): string {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		if ( $installs >= 1000000 ) {
			$millions = (int) floor( $installs / 1000000 );

			/* translators: %s: Number of millions. */
			return sprintf( _nx( '%s+ Million', '%s+ Million', $millions, 'Active plugin installations' ), number_format_i18n( $millions ) );
		}

		if ( 0 === $installs ) {
			return _x( 'Less Than 10', 'Active plugin installations' );
		}
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		return number_format_i18n( $installs ) . '+';
	}

	/**
	 * The directory's sections, sanitized, titled and in core's order.
	 *
	 * @param array<string, mixed> $sections    Section HTML by name.
	 * @param bool                 $has_ratings Whether anyone has rated the plugin.
	 *
	 * @return array<int, array{id: string, title: string, content: string}>
	 */
	private static function prepare_sections( array $sections, bool $has_ratings ): array {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		$titles = [
			'description'  => _x( 'Description', 'Plugin installer section title' ),
			'installation' => _x( 'Installation', 'Plugin installer section title' ),
			'faq'          => _x( 'FAQ', 'Plugin installer section title' ),
			'screenshots'  => _x( 'Screenshots', 'Plugin installer section title' ),
			'changelog'    => _x( 'Changelog', 'Plugin installer section title' ),
			'reviews'      => _x( 'Reviews', 'Plugin installer section title' ),
			'other_notes'  => _x( 'Other Notes', 'Plugin installer section title' ),
		];
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		$prepared = [];

		foreach ( $sections as $id => $content ) {
			$content = trim( wp_kses( (string) $content, self::SECTION_TAGS ) );

			if ( 'reviews' === $id ) {
				// The directory sends 16px avatars, drawn for a denser page. Ask Gravatar for one
				// that holds up at 24px on a high-density screen.
				$content = (string) preg_replace( '~(gravatar\.com/avatar/[^"\'\s]*?[?;&]s=)16\b~', '${1}96', $content );
			}

			if ( '' === $content || ( 'reviews' === $id && ! $has_ratings ) ) {
				continue;
			}

			$prepared[] = [
				'id'      => (string) $id,
				'title'   => $titles[ $id ] ?? ucwords( str_replace( '_', ' ', (string) $id ) ),
				'content' => $content,
			];
		}

		return $prepared;
	}

	/**
	 * A list response.
	 *
	 * @param array<int, array<string, mixed>> $items       Plugins.
	 * @param int                              $total       Plugins in the whole list.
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
	 * @param WP_Error $error  What `plugins_api()` returned.
	 * @param int      $status HTTP status.
	 *
	 * @return WP_Error
	 */
	private static function api_error( WP_Error $error, int $status = 502 ): WP_Error {
		return new WP_Error( 'admin_redesign_plugin_directory', wp_strip_all_tags( $error->get_error_message() ), [ 'status' => $status ] );
	}

	/**
	 * Core's plugin administration API, which a REST request has not loaded.
	 *
	 * @return void
	 */
	private static function load_core(): void {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
		require_once ABSPATH . 'wp-admin/includes/plugin-install.php';
	}
}
