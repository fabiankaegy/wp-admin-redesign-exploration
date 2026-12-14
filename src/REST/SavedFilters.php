<?php
/**
 * Per-user saved filter sets.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Constants;
use AdminRedesign\Lists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;

/**
 * SavedFilters module.
 *
 * A named filter set is one editor's working habit, not site configuration, so storage is
 * user meta rather than an option — nobody's saved views leak into anyone else's list, and
 * there is no shared record for two editors to fight over.
 *
 * Everything read out of the meta is re-validated on the way out, not just on the way in: the
 * meta is writable by anything with the user's ID, and a filter set is replayed straight into
 * a query.
 *
 * @package AdminRedesign\REST
 */
class SavedFilters implements ModuleInterface {

	use Module;

	/**
	 * The most sets one user may keep per list.
	 *
	 * A cap, not a quota: it exists so a runaway client cannot grow one user meta row without
	 * bound, and it is far above what anybody curates by hand.
	 *
	 * @var int
	 */
	public const MAX_PER_POST_TYPE = 25;

	/**
	 * The longest name a saved set may have, in characters.
	 *
	 * Longer names are cut, not refused: the name is a label in a 320px shelf, and a request
	 * from an older client should still save. Mirrored by `NAME_MAX_LENGTH` in the shelf's JS.
	 *
	 * @var int
	 */
	public const NAME_MAX_LENGTH = 100;

	/**
	 * DataViews operators a stored filter may use.
	 *
	 * An allow-list, because a stored operator is replayed into the client's filter state and
	 * from there into query arguments. `isNotAll` is deliberately absent — DataViews
	 * deprecated it in favour of `isNone`.
	 *
	 * @var string[]
	 */
	public const ALLOWED_OPERATORS = [
		'is',
		'isNot',
		'isAny',
		'isNone',
		'isAll',
		'lessThan',
		'greaterThan',
		'lessThanOrEqual',
		'greaterThanOrEqual',
		'contains',
		'notContains',
		'startsWith',
		'before',
		'after',
		'beforeInc',
		'afterInc',
		'on',
		'notOn',
		'between',
		'inThePast',
		'over',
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
	 * Register the collection and item routes.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		$post_type_arg = [
			'type'              => 'string',
			'required'          => true,
			'sanitize_callback' => 'sanitize_key',
		];

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_SAVED_FILTERS,
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_items' ],
					'permission_callback' => [ $this, 'check_permission' ],
					'args'                => [
						'postType' => $post_type_arg,
					],
				],
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'create_item' ],
					'permission_callback' => [ $this, 'check_permission' ],
					'args'                => [
						'postType' => $post_type_arg,
						'name'     => [
							'type'              => 'string',
							'required'          => true,
							'sanitize_callback' => 'sanitize_text_field',
						],
						'filters'  => [
							'type'     => 'array',
							'required' => true,
						],
					],
				],
			]
		);

		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_SAVED_FILTERS . '/(?P<id>[a-zA-Z0-9\-]+)',
			[
				[
					'methods'             => 'PUT',
					'callback'            => [ $this, 'update_item' ],
					'permission_callback' => [ $this, 'check_permission' ],
					'args'                => [
						'postType' => $post_type_arg,
						'id'       => [
							'type'              => 'string',
							'required'          => true,
							'sanitize_callback' => 'sanitize_text_field',
						],
						'name'     => [
							'type'              => 'string',
							'required'          => false,
							'sanitize_callback' => 'sanitize_text_field',
						],
						'filters'  => [
							'type'     => 'array',
							'required' => false,
						],
					],
				],
				[
					'methods'             => 'DELETE',
					'callback'            => [ $this, 'delete_item' ],
					'permission_callback' => [ $this, 'check_permission' ],
					'args'                => [
						'postType' => $post_type_arg,
						'id'       => [
							'type'              => 'string',
							'required'          => true,
							'sanitize_callback' => 'sanitize_text_field',
						],
					],
				],
			]
		);
	}

	/**
	 * Permission: a signed-in actor who may see the list these filters belong to.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool
	 */
	public function check_permission( WP_REST_Request $request ): bool {
		if ( ! is_user_logged_in() ) {
			return false;
		}

		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );

		if ( null === Lists::registry()->get( $post_type ) ) {
			return false;
		}

		return current_user_can( ListScreen::get_capability( $post_type ) );
	}

	/**
	 * The current user's sets for one list.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response
	 */
	public function get_items( WP_REST_Request $request ): WP_REST_Response {
		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );

		return rest_ensure_response( self::get_for_post_type( get_current_user_id(), $post_type ) );
	}

	/**
	 * Create a set.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function create_item( WP_REST_Request $request ) {
		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );
		$name      = self::clean_name( $request->get_param( 'name' ) );

		if ( '' === $name ) {
			return self::name_required_error();
		}

		$filters = self::sanitize_filters( $request->get_param( 'filters' ) );

		if ( is_wp_error( $filters ) ) {
			return $filters;
		}

		$user_id = get_current_user_id();
		$all     = self::get_all_for_user( $user_id );
		$sets    = $all[ $post_type ] ?? [];

		if ( count( $sets ) >= self::MAX_PER_POST_TYPE ) {
			return new WP_Error(
				'admin_redesign_saved_filters_cap',
				sprintf(
					/* translators: %d: maximum number of saved filters. */
					__( 'You already have %d saved filters for this list. Delete one to make room.', 'admin-redesign-exploration' ),
					self::MAX_PER_POST_TYPE
				),
				[ 'status' => 400 ]
			);
		}

		$now = gmdate( 'c' );
		$set = [
			'id'        => wp_generate_uuid4(),
			'name'      => $name,
			'filters'   => $filters,
			'createdAt' => $now,
			'updatedAt' => $now,
		];

		$sets[]            = $set;
		$all[ $post_type ] = $sets;

		self::write_all_for_user( $user_id, $all );

		return rest_ensure_response( $set );
	}

	/**
	 * Rename a set, replace its filters, or both.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function update_item( WP_REST_Request $request ) {
		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );
		$id        = (string) $request->get_param( 'id' );
		$user_id   = get_current_user_id();
		$all       = self::get_all_for_user( $user_id );
		$sets      = $all[ $post_type ] ?? [];
		$index     = self::find_index( $sets, $id );

		if ( null === $index ) {
			return self::not_found_error();
		}

		$set         = $sets[ $index ];
		$has_name    = null !== $request->get_param( 'name' );
		$has_filters = null !== $request->get_param( 'filters' );

		if ( ! $has_name && ! $has_filters ) {
			return new WP_Error(
				'admin_redesign_saved_filters_empty',
				__( 'There is nothing to change — send a name, filters, or both.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		if ( $has_name ) {
			$name = self::clean_name( $request->get_param( 'name' ) );

			if ( '' === $name ) {
				return self::name_required_error();
			}

			$set['name'] = $name;
		}

		if ( $has_filters ) {
			$filters = self::sanitize_filters( $request->get_param( 'filters' ) );

			if ( is_wp_error( $filters ) ) {
				return $filters;
			}

			$set['filters'] = $filters;
		}

		$set['updatedAt']  = gmdate( 'c' );
		$sets[ $index ]    = $set;
		$all[ $post_type ] = array_values( $sets );

		self::write_all_for_user( $user_id, $all );

		return rest_ensure_response( $set );
	}

	/**
	 * Delete a set.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function delete_item( WP_REST_Request $request ) {
		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );
		$id        = (string) $request->get_param( 'id' );
		$user_id   = get_current_user_id();
		$all       = self::get_all_for_user( $user_id );
		$sets      = $all[ $post_type ] ?? [];
		$index     = self::find_index( $sets, $id );

		if ( null === $index ) {
			return self::not_found_error();
		}

		array_splice( $sets, $index, 1 );
		$all[ $post_type ] = array_values( $sets );

		self::write_all_for_user( $user_id, $all );

		return rest_ensure_response(
			[
				'deleted' => true,
				'id'      => $id,
			]
		);
	}

	/**
	 * One user's sets for one list.
	 *
	 * Also the reader the list screen uses to bootstrap the shelf, which is why it is public
	 * and static.
	 *
	 * @param int    $user_id   User ID.
	 * @param string $post_type Post type slug.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function get_for_post_type( int $user_id, string $post_type ): array {
		$all = self::get_all_for_user( $user_id );

		return array_values( $all[ sanitize_key( $post_type ) ] ?? [] );
	}

	/**
	 * One user's whole map, re-validated on read.
	 *
	 * @param int $user_id User ID.
	 *
	 * @return array<string, array<int, array<string, mixed>>>
	 */
	public static function get_all_for_user( int $user_id ): array {
		if ( $user_id <= 0 ) {
			return [];
		}

		$raw = get_user_meta( $user_id, Constants::SAVED_FILTERS_META, true );

		if ( ! is_array( $raw ) ) {
			return [];
		}

		$map = [];

		foreach ( $raw as $post_type => $sets ) {
			$post_type = sanitize_key( (string) $post_type );

			if ( '' === $post_type || ! is_array( $sets ) ) {
				continue;
			}

			$clean = [];

			foreach ( $sets as $set ) {
				$normalized = self::normalize_set( $set );

				if ( null !== $normalized ) {
					$clean[] = $normalized;
				}
			}

			$map[ $post_type ] = array_slice( $clean, 0, self::MAX_PER_POST_TYPE );
		}

		return $map;
	}

	/**
	 * Persist one user's whole map.
	 *
	 * @param int                                             $user_id User ID.
	 * @param array<string, array<int, array<string, mixed>>> $all     Map.
	 *
	 * @return void
	 */
	public static function write_all_for_user( int $user_id, array $all ): void {
		update_user_meta( $user_id, Constants::SAVED_FILTERS_META, $all );
	}

	/**
	 * Validate a filter list from a client.
	 *
	 * A filter with an unknown operator, an empty field, or no `value` key at all is dropped
	 * rather than rejected: one bad entry in an otherwise good set should not cost the editor
	 * the save. A payload that is not a list at all IS rejected — that is a client bug, not a
	 * stale filter.
	 *
	 * @param mixed $filters Raw filters.
	 *
	 * @return array<int, array{field: string, operator: string, value: mixed}>|WP_Error
	 */
	public static function sanitize_filters( $filters ) {
		if ( ! is_array( $filters ) ) {
			return new WP_Error(
				'admin_redesign_saved_filters_shape',
				__( 'Filters must be a list.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		$clean = [];

		foreach ( $filters as $filter ) {
			if ( ! is_array( $filter ) ) {
				continue;
			}

			$field    = ListQuery::sanitize_field_id( $filter['field'] ?? '' );
			$operator = (string) ( $filter['operator'] ?? '' );

			if ( '' === $field || ! in_array( $operator, self::ALLOWED_OPERATORS, true ) ) {
				continue;
			}

			if ( ! array_key_exists( 'value', $filter ) ) {
				continue;
			}

			$clean[] = [
				'field'    => $field,
				'operator' => $operator,
				'value'    => self::sanitize_filter_value( $filter['value'] ),
			];
		}

		return $clean;
	}

	/**
	 * Reduce a filter value to a scalar or a flat list of scalars.
	 *
	 * Nested arrays are dropped rather than walked: no DataViews operator takes one, so a
	 * nested value is either a bug or an attempt to smuggle structure past the validator.
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return mixed
	 */
	private static function sanitize_filter_value( $value ) {
		if ( is_array( $value ) ) {
			$out = [];

			foreach ( $value as $item ) {
				if ( is_array( $item ) ) {
					continue;
				}

				$out[] = self::sanitize_scalar( $item );
			}

			return $out;
		}

		return self::sanitize_scalar( $value );
	}

	/**
	 * Sanitize one scalar, preserving its type where the type is already safe.
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return bool|int|float|string
	 */
	private static function sanitize_scalar( $value ) {
		if ( is_bool( $value ) || is_int( $value ) || is_float( $value ) ) {
			return $value;
		}

		return sanitize_text_field( (string) $value );
	}

	/**
	 * Normalize a stored set, or return null when it is not usable.
	 *
	 * @param mixed $set Raw set.
	 *
	 * @return array<string, mixed>|null
	 */
	private static function normalize_set( $set ): ?array {
		if ( ! is_array( $set ) ) {
			return null;
		}

		$id   = sanitize_text_field( (string) ( $set['id'] ?? '' ) );
		$name = sanitize_text_field( (string) ( $set['name'] ?? '' ) );

		if ( '' === $id || '' === $name ) {
			return null;
		}

		$filters = self::sanitize_filters( $set['filters'] ?? [] );

		if ( is_wp_error( $filters ) ) {
			return null;
		}

		return [
			'id'        => $id,
			'name'      => $name,
			'filters'   => $filters,
			'createdAt' => sanitize_text_field( (string) ( $set['createdAt'] ?? '' ) ),
			'updatedAt' => sanitize_text_field( (string) ( $set['updatedAt'] ?? '' ) ),
		];
	}

	/**
	 * Index of the set with this ID, or null.
	 *
	 * @param array<int, array<string, mixed>> $sets Sets.
	 * @param string                           $id   Set ID.
	 *
	 * @return int|null
	 */
	private static function find_index( array $sets, string $id ): ?int {
		foreach ( $sets as $index => $set ) {
			if ( ( $set['id'] ?? '' ) === $id ) {
				return (int) $index;
			}
		}

		return null;
	}

	/**
	 * A saved set's name, trimmed and capped at `NAME_MAX_LENGTH` characters.
	 *
	 * @param mixed $value Raw name.
	 *
	 * @return string
	 */
	private static function clean_name( $value ): string {
		return trim( mb_substr( trim( (string) $value ), 0, self::NAME_MAX_LENGTH ) );
	}

	/**
	 * The "we need a name" error.
	 *
	 * @return WP_Error
	 */
	private static function name_required_error(): WP_Error {
		return new WP_Error(
			'admin_redesign_saved_filters_name',
			__( 'Give this filter set a name.', 'admin-redesign-exploration' ),
			[ 'status' => 400 ]
		);
	}

	/**
	 * The "no such set" error.
	 *
	 * @return WP_Error
	 */
	private static function not_found_error(): WP_Error {
		return new WP_Error(
			'admin_redesign_saved_filters_not_found',
			__( 'That saved filter no longer exists.', 'admin-redesign-exploration' ),
			[ 'status' => 404 ]
		);
	}
}
