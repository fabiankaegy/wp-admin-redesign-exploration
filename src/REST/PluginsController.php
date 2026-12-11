<?php
/**
 * The one plugin operation core's REST API cannot do: update to a new version.
 *
 * Everything else the Plugins screen does goes through core. `/wp/v2/plugins` activates,
 * deactivates and deletes, and `POST` with a `slug` installs from wp.org. What it has no route
 * for at all is upgrading an installed plugin — that lives only in `wp_ajax_update_plugin()`,
 * behind `admin-ajax.php` and the `updates` nonce, shaped for the classic screen's JavaScript.
 *
 * So this is that function, as a REST route: same capability, same `Plugin_Upgrader`, same
 * safety steps in the same order, minus the ajax skin and the `wp_send_json_*` shape.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use Automatic_Upgrader_Skin;
use AdminRedesign\Admin\BootPages\PluginsScreen;
use AdminRedesign\Constants;
use Plugin_Upgrader;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;

/**
 * PluginsController module.
 *
 * @package AdminRedesign\REST
 */
class PluginsController implements ModuleInterface {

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
	 * Register the update route.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_PLUGINS . '/update',
			[
				'methods'             => 'POST',
				'callback'            => [ $this, 'update_plugin' ],
				'permission_callback' => [ $this, 'check_update_permission' ],
				'args'                => [
					'plugin' => [
						'type'              => 'string',
						'required'          => true,
						'sanitize_callback' => 'sanitize_text_field',
						'description'       => __( 'The plugin to update, as `/wp/v2/plugins` identifies it — the plugin path without its `.php` extension.', 'admin-redesign-exploration' ),
					],
				],
			]
		);
	}

	/**
	 * Permission: the actor may update plugins, the plugin exists, and there is an update to do.
	 *
	 * All three, not just the capability. "There is an update available" is a permission question
	 * here rather than a validation one because the answer decides whether this route may touch
	 * the filesystem at all: without it, a caller could drive `Plugin_Upgrader` over any installed
	 * plugin at will, re-downloading and re-extracting it on demand.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool|WP_Error
	 */
	public function check_update_permission( WP_REST_Request $request ) {
		if ( ! current_user_can( 'update_plugins' ) ) {
			return new WP_Error(
				'admin_redesign_cannot_update_plugins',
				__( 'Sorry, you are not allowed to update plugins for this site.', 'admin-redesign-exploration' ),
				[ 'status' => rest_authorization_required_code() ]
			);
		}

		$plugin_file = PluginsScreen::resolve_plugin_file( (string) $request->get_param( 'plugin' ) );

		if ( '' === $plugin_file ) {
			return new WP_Error(
				'admin_redesign_plugin_not_found',
				__( 'That plugin is not installed.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		if ( ! self::has_update( $plugin_file ) ) {
			return new WP_Error(
				'admin_redesign_plugin_up_to_date',
				__( 'That plugin is already up to date.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		return true;
	}

	/**
	 * Update one plugin.
	 *
	 * Mirrors `wp_ajax_update_plugin()` step for step:
	 *
	 * 1. Load the upgrader and the wp-admin includes it needs. None of them are loaded on a REST
	 *    request, and `Plugin_Upgrader` is not autoloadable.
	 * 2. `wp_update_plugins()` first, so the upgrader is working from a fresh `update_plugins`
	 *    transient rather than a stale one — a stale transient is what makes `bulk_upgrade()`
	 *    return `true` (meaning "already current") for a plugin that genuinely has an update.
	 * 3. `bulk_upgrade()` with one plugin, not `upgrade()`: it is the call core makes, and its
	 *    return shape distinguishes "already current" from "upgraded" from "could not connect".
	 * 4. Check the skin's own result before the upgrader's, because a filesystem or download
	 *    failure surfaces there first.
	 *
	 * `Automatic_Upgrader_Skin` rather than `WP_Ajax_Upgrader_Skin`: it is quiet (it captures its
	 * feedback in `get_upgrade_messages()` instead of printing it), and it does not assume it is
	 * inside an ajax request.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function update_plugin( WP_REST_Request $request ) {
		$plugin_file = PluginsScreen::resolve_plugin_file( (string) $request->get_param( 'plugin' ) );

		if ( '' === $plugin_file ) {
			return new WP_Error(
				'admin_redesign_plugin_not_found',
				__( 'That plugin is not installed.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
		require_once ABSPATH . 'wp-admin/includes/update.php';
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

		wp_update_plugins();

		$skin     = new Automatic_Upgrader_Skin();
		$upgrader = new Plugin_Upgrader( $skin );
		$result   = $upgrader->bulk_upgrade( [ $plugin_file ] );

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

		if ( ! is_array( $result ) || empty( $result[ $plugin_file ] ) ) {
			return self::upgrade_error( __( 'The plugin could not be updated.', 'admin-redesign-exploration' ), $skin );
		}

		/*
		 * `true` rather than an array means the upgrader decided the plugin was already current.
		 * Core surfaces this as an error too, because reaching it means the update the client was
		 * told about is no longer there — usually a transient that repopulated mid-flight.
		 */
		if ( true === $result[ $plugin_file ] ) {
			return new WP_Error(
				'admin_redesign_plugin_up_to_date',
				__( 'That plugin is already up to date.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		// Re-read from the destination the upgrader reports rather than from the original path: a
		// plugin whose folder was renamed by its own zip is at a different file now.
		$destination = (string) ( $result[ $plugin_file ]['destination_name'] ?? '' );
		$data        = '' !== $destination ? get_plugins( '/' . $destination ) : [];
		$data        = is_array( $data ) && ! empty( $data ) ? reset( $data ) : [];

		return rest_ensure_response(
			[
				'plugin'  => PluginsScreen::plugin_key( $plugin_file ),
				'version' => (string) ( $data['Version'] ?? '' ),
			]
		);
	}

	/**
	 * Whether the `update_plugins` transient reports an update for this plugin.
	 *
	 * @param string $plugin_file Plugin file relative to the plugins directory.
	 *
	 * @return bool
	 */
	private static function has_update( string $plugin_file ): bool {
		$transient = get_site_transient( 'update_plugins' );

		if ( ! is_object( $transient ) || ! is_array( $transient->response ?? null ) ) {
			return false;
		}

		return ! empty( $transient->response[ $plugin_file ]->new_version );
	}

	/**
	 * A failed upgrade as a `WP_Error`, with the skin's last message when there is one.
	 *
	 * The skin's messages are the only place a `Plugin_Upgrader` failure explains itself in words
	 * an actor can act on ("Download failed. Not Found", "The package could not be installed"), so
	 * they are preferred over the generic sentence when present.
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
			'admin_redesign_plugin_update_failed',
			! empty( $messages ) ? (string) end( $messages ) : $fallback,
			[ 'status' => 500 ]
		);
	}
}
