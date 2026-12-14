<?php
/**
 * The post lists read core's `/wp/v2/<rest_base>` route.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Lists;
use AdminRedesign\Providers\HierarchyProvider;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_HTTP_Response;
use WP_Post;
use WP_REST_Request;
use WeakMap;

/**
 * CoreListBridge module.
 *
 * A post list is core's collection route, so its rows are core records: core's entity fields
 * render them and core's entity actions act on them, through core-data. What core's route cannot
 * express rides along in one `admin_redesign` query param, in the list's own vocabulary (see
 * `ListQuery`): exclude filters, taxonomy and meta filters, meta sorts, the month, visibility,
 * sticky and comment filters, the parent family, the hierarchy, and Enterprise Search. The
 * `rest_{post_type}_query` filter turns it into the query, through the same providers.
 *
 * What a core record does not carry (term names, meta display values, legacy column cells, the
 * row's depth in the tree, its edit and preview links) comes back in an `admin_redesign` field,
 * computed only for requests that ask for it with the param (a list read) or with
 * `admin_redesign_row` (the list's own writes), so no other REST client pays for it.
 *
 * Core counts the matches (`X-WP-Total`). The hierarchy view reads one page of the tree with
 * `post__in`, so its totals are set from the tree instead.
 */
class CoreListBridge implements ModuleInterface {

	use Module;

	/**
	 * The query param a list request carries its vocabulary in.
	 *
	 * @var string
	 */
	public const PARAM = 'admin_redesign';

	/**
	 * The query param a write carries to get the row extras back.
	 *
	 * @var string
	 */
	public const ROW_PARAM = 'admin_redesign_row';

	/**
	 * Hierarchy totals and depths by request, for the response and the row field.
	 *
	 * @var WeakMap<WP_REST_Request, array{total: int, perPage: int, levels: array<int, int>}>|null
	 */
	private static ?WeakMap $plans = null;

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
		add_action( 'rest_api_init', [ $this, 'register_post_types' ] );
		add_filter( 'rest_request_after_callbacks', [ $this, 'set_tree_totals' ], 10, 3 );
		add_filter( \AdminRedesign\Filters::QUERY_ARGS, [ EnterpriseSearch::class, 'route' ], EnterpriseSearch::PRIORITY, 3 );
	}

	/**
	 * Hook the query filter and the row field onto every post type with a list.
	 *
	 * @return void
	 */
	public function register_post_types(): void {
		foreach ( array_keys( Lists::registry()->all() ) as $post_type ) {
			add_filter( "rest_{$post_type}_query", [ $this, 'filter_query' ], 10, 2 );
			add_filter( "rest_prepare_{$post_type}", [ $this, 'drop_empty_row' ] );

			register_rest_field(
				$post_type,
				self::PARAM,
				[
					'get_callback' => [ $this, 'get_row' ],
					'schema'       => [
						'description' => __( 'What the DataViews list shows that the record does not carry.', 'admin-redesign-exploration' ),
						'type'        => 'object',
						'context'     => [ 'edit' ],
						'readonly'    => true,
					],
				]
			);
		}
	}

	/**
	 * Build a list request's query from its `admin_redesign` param.
	 *
	 * @param array<string, mixed> $args    Core's query arguments.
	 * @param WP_REST_Request      $request The collection request.
	 *
	 * @return array<string, mixed>
	 */
	public function filter_query( $args, $request ) {
		$vocabulary = $request instanceof WP_REST_Request ? $request->get_param( self::PARAM ) : null;
		$post_type  = (string) ( $args['post_type'] ?? '' );

		if ( ! is_array( $vocabulary ) || null === Lists::registry()->get( $post_type ) ) {
			return $args;
		}

		if ( ! current_user_can( ListScreen::get_capability( $post_type ) ) ) {
			return $args;
		}

		$list = new WP_REST_Request( 'GET' );
		$list->set_query_params(
			array_merge(
				$vocabulary,
				[
					'page'    => (int) $request->get_param( 'page' ),
					'perPage' => (int) $request->get_param( 'per_page' ),
				]
			)
		);

		$query = array_merge( $args, ListQuery::args( $list, $post_type ) );

		// Enterprise Search stops counting at 10,000 hits unless asked; the list's total needs them all.
		if ( ! empty( $query['ep_integrate'] ) ) {
			add_filter( 'ep_formatted_args', [ self::class, 'track_total_hits' ] );
		}

		// The list's `s` is its own; core's `search` param is not sent.
		if ( empty( $query['s'] ) ) {
			unset( $query['s'] );
		}

		$plan = HierarchyProvider::plan( $query, $list, $post_type );

		if ( null === $plan ) {
			return $query;
		}

		self::plans()[ $request ] = [
			'total'   => (int) $plan['total'],
			'perPage' => max( 1, (int) $query['posts_per_page'] ),
			'levels'  => array_map( 'intval', $plan['levels'] ),
		];

		return array_merge(
			$query,
			[
				// `[0]` matches nothing: an empty page of the tree must not become every post.
				'post__in'       => ! empty( $plan['ids'] ) ? array_map( 'intval', $plan['ids'] ) : [ 0 ],
				'orderby'        => 'post__in',
				'posts_per_page' => max( 1, count( $plan['ids'] ) ),
				'paged'          => 1,
			]
		);
	}

	/**
	 * The row extras of a record, for the list's own requests.
	 *
	 * @param array<string, mixed> $record  The prepared record.
	 * @param string               $field   Field name.
	 * @param WP_REST_Request      $request The request.
	 *
	 * @return array<string, mixed>|null
	 */
	public function get_row( $record, $field, $request ) {
		if ( ! $request instanceof WP_REST_Request ) {
			return null;
		}

		if ( ! is_array( $request->get_param( self::PARAM ) ) && ! $request->get_param( self::ROW_PARAM ) ) {
			return null;
		}

		$post = get_post( (int) ( $record['id'] ?? 0 ) );

		if ( ! $post instanceof WP_Post || ! current_user_can( 'edit_post', $post->ID ) ) {
			return null;
		}

		$row = ListQuery::shape_row( $post, $post->post_type );

		$plan = self::plans()[ $request ] ?? null;
		if ( null !== $plan && isset( $plan['levels'][ $post->ID ] ) ) {
			$row['level'] = $plan['levels'][ $post->ID ];
		}

		return $row;
	}

	/**
	 * Leave the row extras out of a response that has none, rather than send them as `null`.
	 *
	 * The list's rows and every other fetch of the same post (the preview editor's, a block's)
	 * share one record in core-data. A later response that carries the key as `null` would wipe
	 * the row's extras, its edit link with them; core-data keeps a key a response leaves out.
	 *
	 * @param mixed $response The response.
	 *
	 * @return mixed
	 */
	public function drop_empty_row( $response ) {
		if ( ! $response instanceof WP_HTTP_Response ) {
			return $response;
		}

		$data = $response->get_data();

		if ( is_array( $data ) && array_key_exists( self::PARAM, $data ) && null === $data[ self::PARAM ] ) {
			unset( $data[ self::PARAM ] );
			$response->set_data( $data );
		}

		return $response;
	}

	/**
	 * Set a hierarchy page's totals from the tree, which `post__in` hides from core's count.
	 *
	 * On `rest_request_after_callbacks`, which every dispatch runs, internal ones included.
	 *
	 * @param mixed           $response The response.
	 * @param array           $handler  The route handler.
	 * @param WP_REST_Request $request  The request.
	 *
	 * @return mixed
	 */
	public function set_tree_totals( $response, $handler, $request ) {
		$plan = $request instanceof WP_REST_Request ? ( self::plans()[ $request ] ?? null ) : null;

		if ( null === $plan || ! $response instanceof WP_HTTP_Response ) {
			return $response;
		}

		$response->header( 'X-WP-Total', (string) $plan['total'] );
		$response->header( 'X-WP-TotalPages', (string) max( 1, (int) ceil( $plan['total'] / $plan['perPage'] ) ) );

		return $response;
	}

	/**
	 * Ask Enterprise Search for an exact hit count.
	 *
	 * @param mixed $formatted The Elasticsearch query.
	 *
	 * @return mixed
	 */
	public static function track_total_hits( $formatted ) {
		if ( is_array( $formatted ) ) {
			$formatted['track_total_hits'] = true;
		}

		return $formatted;
	}

	/**
	 * The per-request hierarchy plans.
	 *
	 * @return WeakMap<WP_REST_Request, array{total: int, perPage: int, levels: array<int, int>}>
	 */
	private static function plans(): WeakMap {
		if ( null === self::$plans ) {
			self::$plans = new WeakMap();
		}

		return self::$plans;
	}
}
