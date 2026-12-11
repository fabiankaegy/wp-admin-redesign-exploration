<?php
/**
 * Tools → Export Personal Data and Erase Personal Data, as boot pages rendered in place.
 *
 * The requests are `user_request` posts, which core does not expose over REST, so this adds a
 * small route that does what the classic screen does with them: list (with its views, search
 * and sorting), add a request (and send the confirmation email), resend the confirmation, mark
 * one completed, and delete one. Each goes through the same core functions the classic screen
 * calls, so the same hooks fire.
 *
 * Exporting and erasing themselves stay on core's own admin-ajax actions
 * (`wp-privacy-export-personal-data`, `wp-privacy-erase-personal-data`), driven from the
 * browser one exporter or eraser page at a time, as core's script drives them. Exporters and
 * erasers plugins register run exactly as they do on the classic screen.
 *
 * A request carrying a classic row or bulk action stays on the classic screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_User;
use WP_User_Request;

/**
 * AbstractPrivacyRequestsScreen.
 *
 * @package AdminRedesign\Admin\BootPages
 */
abstract class AbstractPrivacyRequestsScreen extends AbstractInPlaceScreen {

	/**
	 * Route base, under the plugin's REST namespace.
	 *
	 * @var string
	 */
	private const ROUTE = '/privacy-requests';

	/**
	 * Query args the classic screen acts on.
	 *
	 * @var string[]
	 */
	private const CLASSIC_ARGS = [ 'action', 'action2', 'request_id' ];

	/**
	 * `export` or `erase`.
	 *
	 * @return string
	 */
	abstract protected function type(): string;

	/**
	 * Settings record key: one switch for both screens.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_PRIVACY_REQUESTS;
	}

	/**
	 * Boot page shared by both screens.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-privacy-requests';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignPrivacyRequests';
	}

	/**
	 * Under Tools.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'tools.php';
	}

	/**
	 * Same as the classic screen.
	 *
	 * @return bool
	 */
	protected function user_can_view(): bool {
		return self::can_manage( $this->type() );
	}

	/**
	 * The plain list only.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		foreach ( self::CLASSIC_ARGS as $arg ) {
			if ( isset( $_GET[ $arg ] ) && '' !== $_GET[ $arg ] && '-1' !== $_GET[ $arg ] ) {
				return false;
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return true;
	}

	/**
	 * The REST route, shared by both screens.
	 *
	 * @return void
	 */
	protected function register_extra(): void {
		static $registered = false;

		if ( $registered ) {
			return;
		}

		$registered = true;

		add_action( 'rest_api_init', [ self::class, 'register_routes' ] );
	}

	/**
	 * Whether the current user may handle requests of a type, as the classic screens decide.
	 *
	 * @param string $type `export` or `erase`.
	 *
	 * @return bool
	 */
	private static function can_manage( string $type ): bool {
		if ( 'erase' === $type ) {
			return current_user_can( 'erase_others_personal_data' ) && current_user_can( 'delete_users' );
		}

		return 'export' === $type && current_user_can( 'export_others_personal_data' );
	}

	/**
	 * Core's request action name for a type.
	 *
	 * @param string $type `export` or `erase`.
	 *
	 * @return string
	 */
	private static function action_name( string $type ): string {
		return 'erase' === $type ? 'remove_personal_data' : 'export_personal_data';
	}

	/**
	 * Core's privacy helpers live with the admin; REST requests do not load them.
	 *
	 * @return void
	 */
	private static function require_core(): void {
		require_once ABSPATH . 'wp-admin/includes/privacy-tools.php';
	}

	/**
	 * Register the routes.
	 *
	 * @return void
	 */
	public static function register_routes(): void {
		$type_arg = [
			'type'     => 'string',
			'enum'     => [ 'export', 'erase' ],
			'required' => true,
		];

		$can_list = static function ( WP_REST_Request $request ): bool {
			return self::can_manage( (string) $request['type'] );
		};

		// A single request: allowed when its own type may be handled.
		$can_one = static function ( WP_REST_Request $request ): bool {
			$item = wp_get_user_request( (int) $request['id'] );

			if ( ! $item ) {
				return current_user_can( 'export_others_personal_data' ) || current_user_can( 'erase_others_personal_data' );
			}

			return self::can_manage( 'remove_personal_data' === $item->action_name ? 'erase' : 'export' );
		};

		register_rest_route(
			Constants::REST_NAMESPACE,
			self::ROUTE,
			[
				[
					'methods'             => 'GET',
					'callback'            => [ self::class, 'rest_list' ],
					'permission_callback' => $can_list,
					'args'                => [
						'type'     => $type_arg,
						'status'   => [
							'type'    => 'string',
							'default' => '',
						],
						'search'   => [
							'type'    => 'string',
							'default' => '',
						],
						'page'     => [
							'type'    => 'integer',
							'default' => 1,
							'minimum' => 1,
						],
						'per_page' => [
							'type'    => 'integer',
							'default' => 20,
							'minimum' => 1,
							'maximum' => 100,
						],
						'orderby'  => [
							'type'    => 'string',
							'enum'    => [ 'requester', 'requested' ],
							'default' => 'requested',
						],
						'order'    => [
							'type'    => 'string',
							'enum'    => [ 'asc', 'desc' ],
							'default' => 'desc',
						],
					],
				],
				[
					'methods'             => 'POST',
					'callback'            => [ self::class, 'rest_create' ],
					'permission_callback' => $can_list,
					'args'                => [
						'type'              => $type_arg,
						'user'              => [
							'type'     => 'string',
							'required' => true,
						],
						'send_confirmation' => [
							'type'    => 'boolean',
							'default' => true,
						],
					],
				],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			self::ROUTE . '/(?P<id>\d+)',
			[
				'methods'             => 'DELETE',
				'callback'            => [ self::class, 'rest_delete' ],
				'permission_callback' => $can_one,
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			self::ROUTE . '/(?P<id>\d+)/(?P<operation>resend|complete)',
			[
				'methods'             => 'POST',
				'callback'            => [ self::class, 'rest_operation' ],
				'permission_callback' => $can_one,
			]
		);
	}

	/**
	 * When something happened, as the classic list shows it: "… ago" within a day, else a date.
	 *
	 * @param int $timestamp Unix time.
	 *
	 * @return string
	 */
	private static function format_time( int $timestamp ): string {
		if ( ! $timestamp ) {
			return '';
		}

		$diff = time() - $timestamp;

		if ( $diff >= 0 && $diff < DAY_IN_SECONDS ) {
			/* translators: %s: Human-readable time difference. */
			return sprintf( __( '%s ago' ), human_time_diff( $timestamp ) ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		// phpcs:disable WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment -- core's own strings.
		return sprintf(
			/* translators: 1: privacy request date format, 2: privacy request time format. */
			__( '%1$s at %2$s' ),
			date_i18n( __( 'Y/m/d' ), $timestamp ),
			date_i18n( __( 'g:i a' ), $timestamp )
		);
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain, WordPress.WP.I18n.MissingTranslatorsComment
	}

	/**
	 * A request, for the app.
	 *
	 * @param WP_User_Request $item Request.
	 * @param string          $type `export` or `erase`.
	 *
	 * @return array<string, mixed>
	 */
	private static function prepare( WP_User_Request $item, string $type ): array {
		$status = get_post_status_object( $item->status );

		$status_time = 0;
		if ( 'request-confirmed' === $item->status ) {
			$status_time = (int) $item->confirmed_timestamp;
		} elseif ( 'request-completed' === $item->status ) {
			$status_time = (int) $item->completed_timestamp;
		}

		return [
			'id'          => $item->ID,
			'email'       => $item->email,
			'status'      => $item->status,
			'statusLabel' => $status ? $status->label : $item->status,
			'statusTime'  => self::format_time( $status_time ),
			'requested'   => self::format_time( (int) $item->created_timestamp ),
			'nonce'       => wp_create_nonce( ( 'erase' === $type ? 'wp-privacy-erase-personal-data-' : 'wp-privacy-export-personal-data-' ) . $item->ID ),
		];
	}

	/**
	 * How many requests of a type there are in each status, as the classic views count them.
	 *
	 * @param string $type `export` or `erase`.
	 *
	 * @return array<string, int>
	 */
	private static function get_counts( string $type ): array {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- the classic list counts the same way, uncached per request.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT post_status, COUNT( * ) AS num_posts FROM {$wpdb->posts} WHERE post_type = %s AND post_name = %s GROUP BY post_status",
				'user_request',
				self::action_name( $type )
			),
			ARRAY_A
		);

		$counts = [];
		foreach ( $rows as $row ) {
			$counts[ (string) $row['post_status'] ] = (int) $row['num_posts'];
		}

		return $counts;
	}

	/**
	 * The statuses a request can be in, with labels, in core's order.
	 *
	 * @return array<int, array<string, string>>
	 */
	private static function get_statuses(): array {
		self::require_core();

		$out = [];
		foreach ( _wp_privacy_statuses() as $status => $label ) {
			$out[] = [
				'id'    => $status,
				'label' => $label,
			];
		}

		return $out;
	}

	/**
	 * GET: one page of requests, and the counts.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response
	 */
	public static function rest_list( WP_REST_Request $request ): WP_REST_Response {
		$type     = (string) $request['type'];
		$per_page = (int) $request['per_page'];
		$status   = (string) $request['status'];

		$query = new \WP_Query(
			[
				'post_type'      => 'user_request',
				'post_name__in'  => [ self::action_name( $type ) ],
				'posts_per_page' => $per_page,
				'offset'         => ( (int) $request['page'] - 1 ) * $per_page,
				'post_status'    => '' !== $status && array_key_exists( $status, (array) get_post_stati() ) ? $status : 'any',
				's'              => sanitize_text_field( (string) $request['search'] ),
				'orderby'        => 'requester' === $request['orderby'] ? 'post_title' : 'post_date',
				'order'          => strtoupper( (string) $request['order'] ),
			]
		);

		$items = [];
		foreach ( $query->posts as $post ) {
			$item = wp_get_user_request( $post->ID );
			if ( $item ) {
				$items[] = self::prepare( $item, $type );
			}
		}

		return new WP_REST_Response(
			[
				'items'  => $items,
				'total'  => (int) $query->found_posts,
				'counts' => (object) self::get_counts( $type ),
			]
		);
	}

	/**
	 * POST: add a request, as the classic form does.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_create( WP_REST_Request $request ) {
		$user   = trim( sanitize_text_field( (string) $request['user'] ) );
		$email  = '';
		$status = $request['send_confirmation'] ? 'pending' : 'confirmed';

		if ( is_email( $user ) ) {
			$email = $user;
		} else {
			$found = get_user_by( 'login', $user );
			if ( $found instanceof WP_User ) {
				$email = $found->user_email;
			}
		}

		if ( '' === $email ) {
			return new WP_Error(
				'privacy_request_invalid_user',
				__( 'Unable to add this request. A valid email address or username must be supplied.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
				[ 'status' => 400 ]
			);
		}

		$request_id = wp_create_user_request( $email, self::action_name( (string) $request['type'] ), [], $status );

		if ( is_wp_error( $request_id ) ) {
			$request_id->add_data( [ 'status' => 400 ] );
			return $request_id;
		}

		if ( ! $request_id ) {
			return new WP_Error( 'privacy_request_error', __( 'Unable to initiate confirmation request.' ), [ 'status' => 500 ] ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		if ( 'pending' === $status ) {
			wp_send_user_request( $request_id );
		}

		return new WP_REST_Response(
			[
				'id'      => $request_id,
				'message' => 'pending' === $status
					? __( 'Confirmation request initiated successfully.' ) // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
					: __( 'Request added successfully.' ), // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
			],
			201
		);
	}

	/**
	 * POST: resend the confirmation email, or mark the request completed.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_operation( WP_REST_Request $request ) {
		self::require_core();

		$id     = (int) $request['id'];
		$result = 'resend' === $request['operation'] ? _wp_privacy_resend_request( $id ) : _wp_privacy_completed_request( $id );

		if ( is_wp_error( $result ) ) {
			$result->add_data( [ 'status' => 400 ] );
			return $result;
		}

		if ( ! $result ) {
			return new WP_Error( 'privacy_request_error', __( 'Invalid personal data request.' ), [ 'status' => 400 ] ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		return new WP_REST_Response( [ 'id' => $id ] );
	}

	/**
	 * DELETE: remove a request for good, as the classic bulk action does.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_delete( WP_REST_Request $request ) {
		$id   = (int) $request['id'];
		$post = get_post( $id );

		if ( ! $post || 'user_request' !== $post->post_type || ! wp_delete_post( $id, true ) ) {
			return new WP_Error( 'privacy_request_error', __( 'Invalid personal data request.' ), [ 'status' => 400 ] ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		}

		return new WP_REST_Response( [ 'id' => $id ] );
	}

	/**
	 * The payload.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		self::require_core();

		// The classic screen clears out failed and expired requests before it lists them.
		_wp_personal_data_cleanup_requests();

		$type = $this->type();

		if ( 'erase' === $type ) {
			/** This filter is documented in wp-admin/includes/ajax-actions.php */
			$handlers = (array) apply_filters( 'wp_privacy_personal_data_erasers', [] );
		} else {
			/** This filter is documented in wp-admin/includes/ajax-actions.php */
			$handlers = (array) apply_filters( 'wp_privacy_personal_data_exporters', [] );
		}

		return [
			'title'         => $this->title(),
			'description'   => $this->description(),
			'type'          => $type,
			'path'          => '/' . Constants::REST_NAMESPACE . self::ROUTE,
			'ajaxUrl'       => admin_url( 'admin-ajax.php' ),
			'handlersCount' => count( $handlers ),
			'statuses'      => self::get_statuses(),
			'counts'        => (object) self::get_counts( $type ),
			'classicUrl'    => $this->get_classic_url(),
			'policyGuide'   => admin_url( 'options-privacy.php?tab=policyguide' ),
		];
	}

	/**
	 * What the screen is for, under its title.
	 *
	 * @return string
	 */
	abstract protected function description(): string;
}
