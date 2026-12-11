<?php
/**
 * Theme writes, because core's REST API has none.
 *
 * `/wp/v2/themes` registers READABLE routes only — there is no theme equivalent of the plugins
 * controller's `status` write. Core's own theme operations are a plain GET on `themes.php` for
 * activation (`switch_theme()` behind a nonce) and two `admin-ajax.php` handlers for update and
 * delete. All three are re-expressed here as REST routes with the same capabilities and the same
 * guards.
 *
 * Every route resolves its `stylesheet` parameter through `wp_get_themes()` before anything else
 * touches it. A stylesheet is a DIRECTORY NAME: it reaches `delete_theme()`, `Theme_Upgrader` and
 * `switch_theme()`, so a value that came from a request is validated against the set of installed
 * themes rather than sanitized and hoped for.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use Automatic_Upgrader_Skin;
use AdminRedesign\Constants;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use Theme_Upgrader;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_Theme;

/**
 * ThemesController module.
 *
 * @package AdminRedesign\REST
 */
class ThemesController implements ModuleInterface {

	use Module;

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
	 * Register the activate, update and delete routes.
	 *
	 * The stylesheet pattern matches core's own `wp_ajax_delete_theme()` sanitization
	 * (`[^A-z0-9_\-]` stripped) expressed as a route constraint instead: a path separator or a dot
	 * cannot reach the callback at all, which is a stronger guarantee than stripping them after
	 * the fact. The `wp_get_themes()` lookup inside each callback is still the real check.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		$stylesheet_arg = [
			'type'              => 'string',
			'required'          => true,
			'pattern'           => '[A-Za-z0-9_\-]+',
			'sanitize_callback' => 'sanitize_text_field',
			'description'       => __( 'The theme directory name, as `/wp/v2/themes` reports it in `stylesheet`.', 'admin-redesign-exploration' ),
		];

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_THEMES . '/activate',
			[
				'methods'             => 'POST',
				'callback'            => [ $this, 'activate_theme' ],
				'permission_callback' => [ $this, 'check_switch_permission' ],
				'args'                => [ 'stylesheet' => $stylesheet_arg ],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_THEMES . '/update',
			[
				'methods'             => 'POST',
				'callback'            => [ $this, 'update_theme' ],
				'permission_callback' => [ $this, 'check_update_permission' ],
				'args'                => [ 'stylesheet' => $stylesheet_arg ],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_THEMES . '/(?P<stylesheet>[A-Za-z0-9_\-]+)',
			[
				'methods'             => 'DELETE',
				'callback'            => [ $this, 'delete_theme' ],
				'permission_callback' => [ $this, 'check_delete_permission' ],
				'args'                => [ 'stylesheet' => $stylesheet_arg ],
			]
		);
	}

	/**
	 * Permission for activation: `switch_themes`, and a theme this site is allowed to use.
	 *
	 * `is_allowed()` is the multisite gate — a theme the network has not enabled for this site is
	 * one a site admin may not switch to, and core's own `themes.php` hides it entirely.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool|WP_Error
	 */
	public function check_switch_permission( WP_REST_Request $request ) {
		if ( ! current_user_can( 'switch_themes' ) ) {
			return self::forbidden( __( 'Sorry, you are not allowed to switch themes on this site.', 'admin-redesign-exploration' ) );
		}

		$theme = self::resolve_theme( $request );

		if ( is_wp_error( $theme ) ) {
			return $theme;
		}

		if ( ! $theme->is_allowed() ) {
			return self::forbidden( __( 'That theme is not available on this site.', 'admin-redesign-exploration' ) );
		}

		return true;
	}

	/**
	 * Permission for updating: `update_themes`, and a theme that exists.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool|WP_Error
	 */
	public function check_update_permission( WP_REST_Request $request ) {
		if ( ! current_user_can( 'update_themes' ) ) {
			return self::forbidden( __( 'Sorry, you are not allowed to update themes for this site.', 'admin-redesign-exploration' ) );
		}

		$theme = self::resolve_theme( $request );

		return is_wp_error( $theme ) ? $theme : true;
	}

	/**
	 * Permission for deleting: `delete_themes`, and a theme that is safe to delete.
	 *
	 * The two guards are in `can_delete()` so they are testable on their own, and they are here
	 * rather than in the callback so a refused deletion is a 4xx with a reason rather than a
	 * 200 with a failure in it.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool|WP_Error
	 */
	public function check_delete_permission( WP_REST_Request $request ) {
		if ( ! current_user_can( 'delete_themes' ) ) {
			return self::forbidden( __( 'Sorry, you are not allowed to delete themes on this site.', 'admin-redesign-exploration' ) );
		}

		$theme = self::resolve_theme( $request );

		if ( is_wp_error( $theme ) ) {
			return $theme;
		}

		$allowed = self::can_delete( $theme->get_stylesheet() );

		return is_wp_error( $allowed ) ? $allowed : true;
	}

	/**
	 * Activate a theme.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function activate_theme( WP_REST_Request $request ) {
		$theme = self::resolve_theme( $request );

		if ( is_wp_error( $theme ) ) {
			return $theme;
		}

		switch_theme( $theme->get_stylesheet() );

		return rest_ensure_response(
			[
				'stylesheet' => $theme->get_stylesheet(),
				'name'       => wp_strip_all_tags( (string) $theme->display( 'Name', false ) ),
				'status'     => 'active',
			]
		);
	}

	/**
	 * Update a theme.
	 *
	 * Mirrors `wp_ajax_update_theme()`: refresh the transient only when it is empty (core is
	 * deliberately gentler here than on the plugin path), run `bulk_upgrade()` for one stylesheet,
	 * then check the skin's result before the upgrader's.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function update_theme( WP_REST_Request $request ) {
		$theme = self::resolve_theme( $request );

		if ( is_wp_error( $theme ) ) {
			return $theme;
		}

		$stylesheet = $theme->get_stylesheet();

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/theme.php';
		require_once ABSPATH . 'wp-admin/includes/update.php';
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

		if ( empty( get_site_transient( 'update_themes' ) ) ) {
			wp_update_themes();
		}

		$skin     = new Automatic_Upgrader_Skin();
		$upgrader = new Theme_Upgrader( $skin );
		$result   = $upgrader->bulk_upgrade( [ $stylesheet ] );

		if ( is_wp_error( $skin->result ) ) {
			return self::upgrade_error( $skin->result->get_error_message(), $skin );
		}

		if ( is_wp_error( $result ) ) {
			return self::upgrade_error( $result->get_error_message(), $skin );
		}

		if ( false === $result ) {
			return self::upgrade_error(
				__( 'Unable to connect to the filesystem. Please confirm your credentials.', 'admin-redesign-exploration' ),
				$skin
			);
		}

		if ( ! is_array( $result ) || empty( $result[ $stylesheet ] ) ) {
			return self::upgrade_error( __( 'The theme could not be updated.', 'admin-redesign-exploration' ), $skin );
		}

		if ( true === $result[ $stylesheet ] ) {
			return new WP_Error(
				'admin_redesign_theme_up_to_date',
				__( 'That theme is already up to date.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		// Re-read rather than reuse the object from before the upgrade: its version is stale now.
		$updated = wp_get_theme( $stylesheet );

		return rest_ensure_response(
			[
				'stylesheet' => $stylesheet,
				'version'    => $updated->exists() ? (string) $updated->get( 'Version' ) : '',
			]
		);
	}

	/**
	 * Delete a theme.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function delete_theme( WP_REST_Request $request ) {
		$theme = self::resolve_theme( $request );

		if ( is_wp_error( $theme ) ) {
			return $theme;
		}

		$stylesheet = $theme->get_stylesheet();
		$allowed    = self::can_delete( $stylesheet );

		if ( is_wp_error( $allowed ) ) {
			return $allowed;
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/theme.php';

		$result = delete_theme( $stylesheet );

		if ( is_wp_error( $result ) ) {
			return new WP_Error(
				'admin_redesign_theme_delete_failed',
				$result->get_error_message(),
				[ 'status' => 500 ]
			);
		}

		if ( false === $result ) {
			return new WP_Error(
				'admin_redesign_theme_delete_failed',
				__( 'Unable to connect to the filesystem. Please confirm your credentials.', 'admin-redesign-exploration' ),
				[ 'status' => 500 ]
			);
		}

		return rest_ensure_response(
			[
				'deleted'    => true,
				'stylesheet' => $stylesheet,
			]
		);
	}

	/**
	 * Whether a theme may be deleted, or the reason it may not.
	 *
	 * Two guards, both of which core enforces only by not offering the button:
	 *
	 * - **The active theme.** Deleting the stylesheet WordPress is currently rendering from leaves
	 *   the site with no theme at all. Core's grid has no Delete on the active card; nothing stops
	 *   `wp_ajax_delete_theme()` from doing it.
	 * - **A theme another installed theme uses as its parent.** Deleting it leaves that child
	 *   broken — a `WP_Theme` whose `errors()` report a missing template — and the failure surfaces
	 *   later, in a different place, as a site that will not render.
	 *
	 * Public and static so both are testable without a request, which is the point: these are the
	 * two ways this route could destroy a site.
	 *
	 * `$installed` is a test seam and nothing more: production always passes null and gets
	 * `wp_get_themes()`. It exists because the parent-in-use branch is the one guard here that
	 * cannot be exercised without a parent/child pair on disk, and a rule about not breaking a site
	 * that is only asserted by hand is a rule that stops holding.
	 *
	 * @param string                  $stylesheet Theme directory name.
	 * @param array<string, WP_Theme> $installed  Installed themes, keyed by stylesheet. Null for
	 *                                            `wp_get_themes()`.
	 *
	 * @return true|WP_Error
	 */
	public static function can_delete( string $stylesheet, ?array $installed = null ) {
		if ( get_stylesheet() === $stylesheet || get_template() === $stylesheet ) {
			return new WP_Error(
				'admin_redesign_theme_active',
				__( 'The active theme cannot be deleted. Switch to another theme first.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		foreach ( $installed ?? wp_get_themes() as $installed_stylesheet => $theme ) {
			if ( ! $theme instanceof WP_Theme || (string) $installed_stylesheet === $stylesheet ) {
				continue;
			}

			if ( $theme->get_template() !== $stylesheet ) {
				continue;
			}

			return new WP_Error(
				'admin_redesign_theme_is_parent',
				sprintf(
					/* translators: %s: name of the child theme that depends on this one. */
					__( 'This theme is the parent of “%s” and cannot be deleted while that theme is installed.', 'admin-redesign-exploration' ),
					wp_strip_all_tags( (string) $theme->display( 'Name', false ) )
				),
				[ 'status' => 400 ]
			);
		}

		return true;
	}

	/**
	 * The installed theme a request names, or a 404.
	 *
	 * The lookup is against `wp_get_themes()` keys, never a path built from the parameter — see
	 * the file docblock.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_Theme|WP_Error
	 */
	private static function resolve_theme( WP_REST_Request $request ) {
		$stylesheet = (string) $request->get_param( 'stylesheet' );
		$themes     = wp_get_themes();

		if ( '' === $stylesheet || ! isset( $themes[ $stylesheet ] ) || ! $themes[ $stylesheet ] instanceof WP_Theme ) {
			return new WP_Error(
				'admin_redesign_theme_not_found',
				__( 'That theme is not installed.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		return $themes[ $stylesheet ];
	}

	/**
	 * A capability refusal, at whatever status the current authentication state calls for.
	 *
	 * @param string $message Message for the actor.
	 *
	 * @return WP_Error
	 */
	private static function forbidden( string $message ): WP_Error {
		return new WP_Error(
			'admin_redesign_theme_forbidden',
			$message,
			[ 'status' => rest_authorization_required_code() ]
		);
	}

	/**
	 * A failed upgrade as a `WP_Error`, with the skin's last message when there is one.
	 *
	 * @param string                  $fallback Message to use when the skin captured none.
	 * @param Automatic_Upgrader_Skin $skin     The skin the upgrade ran through.
	 *
	 * @return WP_Error
	 */
	private static function upgrade_error( string $fallback, Automatic_Upgrader_Skin $skin ): WP_Error {
		$messages = array_values(
			array_filter(
				array_map( 'wp_strip_all_tags', (array) $skin->get_upgrade_messages() ),
				static function ( $message ): bool {
					return '' !== trim( (string) $message );
				}
			)
		);

		return new WP_Error(
			'admin_redesign_theme_update_failed',
			! empty( $messages ) ? (string) end( $messages ) : $fallback,
			[ 'status' => 500 ]
		);
	}
}
