<?php
/**
 * The paginated list read.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Constants;
use AdminRedesign\Filters;
use AdminRedesign\Lists;
use AdminRedesign\Providers\HierarchyProvider;
use AdminRedesign\Providers\MetaProvider;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_Post;
use WP_Query;
use WP_REST_Request;
use WP_REST_Response;
use WP_User;

/**
 * ListController module.
 *
 * One route, one job: turn a DataViews view into a `WP_Query` and hand back a page of rows.
 * `perPage` is clamped, so there is no page size that fetches the whole list.
 *
 * Built to hold at millions of rows. The list never counts what it matched
 * (`no_found_rows`); it fetches one row past the page to learn whether there is a next one.
 * Every response carries `X-WP-Total`, `X-WP-TotalPages` and `X-Admin-Redesign-Total-Exact`. The total
 * is exact when Enterprise Search counted it, when the page reached the end of the list, or when
 * the list is unfiltered and core's cached status counts answer it. Otherwise it is a lower bound
 * (`X-Admin-Redesign-Total-Exact: false`) and the page count reaches one past the current page.
 *
 * Search, taxonomy and meta filters and non-date sorts go to ElasticPress when it can serve them
 * (EnterpriseSearch). Without it, a list runs core's ordinary query, minus the found rows.
 *
 * Deliberately not core's `/wp/v2/<type>` collection: a list row needs a rendered author
 * name, an edit URL, a thumbnail URL and whatever a provider adds, and assembling those from
 * a core response means one request per row or an `_embed` payload many times the size of
 * what the table shows.
 *
 * @package AdminRedesign\REST
 */
class ListController implements ModuleInterface {

	use Module;

	/**
	 * The query args the shell itself sets, plus the meta provider's cache-priming flag.
	 *
	 * A query carrying only these is "every row in these statuses", which a stored count can total.
	 * Any other key narrows or reorders the list somehow.
	 *
	 * @var string[]
	 */
	public const SHELL_KEYS = [
		'post_type',
		'post_status',
		'perm',
		'posts_per_page',
		'paged',
		'orderby',
		'order',
		'ignore_sticky_posts',
		'update_post_meta_cache',
		'update_post_term_cache',
		MetaProvider::MEDIA_QUERY_VAR,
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
		add_filter( Filters::QUERY_ARGS, [ EnterpriseSearch::class, 'route' ], EnterpriseSearch::PRIORITY, 3 );
	}

	/**
	 * Register the list route.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_LIST,
			[
				'methods'             => 'GET',
				'callback'            => [ $this, 'get_list' ],
				'permission_callback' => [ $this, 'check_read_permission' ],
				'args'                => [
					'postType'      => [
						'type'              => 'string',
						'required'          => true,
						'sanitize_callback' => 'sanitize_key',
					],
					'page'          => [
						'type'              => 'integer',
						'default'           => 1,
						'sanitize_callback' => 'absint',
					],
					'perPage'       => [
						'type'              => 'integer',
						'default'           => Constants::PER_PAGE_DEFAULT,
						'sanitize_callback' => 'absint',
					],
					'search'        => [
						'type'              => 'string',
						'default'           => '',
						'sanitize_callback' => 'sanitize_text_field',
					],
					'orderby'       => [
						'type'              => 'string',
						'default'           => 'date',

						/*
						 * No `enum`, deliberately. The shell's own sortable columns are a closed
						 * set — `build_query_args()` clamps to them and falls back to `date` —
						 * but a PROVIDER's sortable field is not: Providers\MetaProvider names one
						 * field per registered meta key, per post type, and this is one route
						 * serving every list. An enum here would be the union of every post
						 * type's sortable fields or a 400 on a sort the client legitimately
						 * offers, and neither is better than validating against the field that
						 * claims the value.
						 *
						 * Not `sanitize_key()`: DataViews field ids preserve case, and
						 * lowercasing `meta_readingTime` would stop it matching the field that
						 * owns it.
						 */
						'sanitize_callback' => [ FieldController::class, 'sanitize_field_id' ],
					],
					'order'         => [
						'type'    => 'string',
						'default' => 'desc',
						'enum'    => [ 'asc', 'desc', 'ASC', 'DESC' ],
					],

					/*
					 * The four narrowing params the shell itself owns, each in an include and an
					 * exclude half. Two params rather than one plus an operator: the request stays
					 * readable, a `WP_Query` argument maps onto each half directly, and there is no
					 * way to send an operator the query layer would silently ignore.
					 */
					'status'        => [
						'type'  => 'array',
						'items' => [
							'type' => 'string',
						],
					],
					'statusExclude' => [
						'type'  => 'array',
						'items' => [
							'type' => 'string',
						],
					],
					'author'        => [
						'type'  => 'array',
						'items' => [
							'type' => 'integer',
						],
					],
					'authorExclude' => [
						'type'  => 'array',
						'items' => [
							'type' => 'integer',
						],
					],

					/*
					 * Ask for the tree rather than the flat list. Only honoured on a hierarchical
					 * post type, and only when nothing else about the request makes a tree
					 * meaningless — see Providers\HierarchyProvider::plan().
					 */
					'hierarchy'     => [
						'type'    => 'boolean',
						'default' => false,
					],
				],
			]
		);
	}

	/**
	 * Read permission: a registered list, plus the post type's own edit capability.
	 *
	 * Membership in the registry is half the check, not a formality: it is what keeps this
	 * route from becoming a general-purpose post reader for any post type a caller names.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool
	 */
	public function check_read_permission( WP_REST_Request $request ): bool {
		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );

		if ( null === Lists::registry()->get( $post_type ) ) {
			return false;
		}

		return current_user_can( ListScreen::get_capability( $post_type ) );
	}

	/**
	 * One page of rows.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_list( WP_REST_Request $request ) {
		$post_type = sanitize_key( (string) $request->get_param( 'postType' ) );

		if ( null === Lists::registry()->get( $post_type ) ) {
			return new WP_Error(
				'admin_redesign_unknown_type',
				__( 'That post type does not have a DataViews list.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		$query_args = $this->build_query_args( $request, $post_type );

		/** This filter is documented in src/Filters.php */
		$filtered = apply_filters( Filters::QUERY_ARGS, $query_args, $request, $post_type );

		if ( is_array( $filtered ) ) {
			$query_args = $filtered;
		}

		/*
		 * A hierarchical post type showing its tree is a different page of results, not a
		 * different rendering of the same one: the rows come back depth-first with their parents,
		 * which no `orderby` can express. Null — every flat list, and every request a tree would
		 * not make sense for — means the ordinary query below.
		 */
		$plan = HierarchyProvider::plan( $query_args, $request, $post_type );

		if ( null !== $plan ) {
			$per_page = max( 1, (int) ( $query_args['posts_per_page'] ?? Constants::PER_PAGE_DEFAULT ) );
			$total    = (int) $plan['total'];

			return $this->respond(
				$this->get_planned_posts( $query_args, $plan['ids'] ),
				$post_type,
				$total,
				(int) ceil( $total / $per_page ),
				$plan['levels']
			);
		}

		return $this->respond_flat( $query_args, $post_type );
	}

	/**
	 * Read one flat page and work out the totals without counting the matches.
	 *
	 * Fetches `perPage + 1` rows from `offset` with `no_found_rows`; the extra row says whether
	 * there is a next page. A date sort breaks ties on `ID`, so an offset never skips or repeats a
	 * row that shares its timestamp.
	 *
	 * @param array<string, mixed> $query_args Query args, filters applied.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return WP_REST_Response
	 */
	private function respond_flat( array $query_args, string $post_type ): WP_REST_Response {
		$per_page = max( 1, (int) ( $query_args['posts_per_page'] ?? Constants::PER_PAGE_DEFAULT ) );
		$page     = max( 1, (int) ( $query_args['paged'] ?? 1 ) );
		$offset   = ( $page - 1 ) * $per_page;
		$counted  = null;

		// `paged` goes back to 1: ElasticPress computes `from` from `paged` over `offset`, which
		// with the n+1 page size would skip a row per page.
		$args = array_merge(
			$query_args,
			[
				'posts_per_page' => $per_page + 1,
				'paged'          => 1,
				'offset'         => $offset,
				'no_found_rows'  => true,
			]
		);

		if ( 'date' === ( $args['orderby'] ?? '' ) ) {
			$order           = (string) ( $args['order'] ?? 'DESC' );
			$args['orderby'] = [
				'date' => $order,
				'ID'   => $order,
			];
		}

		$query = self::run_query( $args );
		$posts = is_array( $query->posts ) ? $query->posts : [];

		$has_more = count( $posts ) > $per_page;
		$posts    = array_slice( $posts, 0, $per_page );

		// ElasticPress counts every match as part of the search and sets `found_posts`
		// whatever `no_found_rows` says. A query it handed back to MySQL has no such count.
		if ( ! empty( $query_args['ep_integrate'] ) && true === ( $query->elasticsearch_success ?? false ) ) {
			$counted = (int) $query->found_posts;

			// ElasticPress turns `cache_results` off under a persistent object cache, so `WP_Query`
			// primed nothing and each row would load its meta and terms on its own.
			if ( ! empty( $posts ) ) {
				_prime_post_caches( wp_list_pluck( $posts, 'ID' ), true, true );
			}
		}

		$seen = $offset + count( $posts );

		if ( null !== $counted ) {
			$total = $counted;
		} elseif ( ! $has_more && ( count( $posts ) > 0 || 0 === $offset ) ) {
			$total = $seen;
		} elseif ( $this->is_every_row( $query_args, $post_type ) ) {
			$total = ListScreen::count_rows( $post_type, (array) $query_args['post_status'] );
		} else {
			$total = null;
		}

		if ( null !== $total ) {
			return $this->respond( $posts, $post_type, $total, (int) ceil( $total / $per_page ), [] );
		}

		// A lower bound: everything up to this page, plus the one row that proves another page.
		$response = $this->respond( $posts, $post_type, $seen + ( $has_more ? 1 : 0 ), $page + ( $has_more ? 1 : 0 ), [] );
		$response->header( 'X-Admin-Redesign-Total-Exact', 'false' );

		return $response;
	}

	/**
	 * Run the list query. One routed to ElasticPress asks for an exact hit count.
	 *
	 * Stock ElasticPress leaves `track_total_hits` unset, so Elasticsearch stops counting at
	 * 10,000 and `found_posts` would claim a capped total as exact. VIP sets it already. The
	 * filter is scoped to this one query instance.
	 *
	 * @param array<string, mixed> $args Query args.
	 *
	 * @return WP_Query
	 */
	private static function run_query( array $args ): WP_Query {
		$query = new WP_Query();

		if ( empty( $args['ep_integrate'] ) ) {
			$query->query( $args );

			return $query;
		}

		$track = static function ( $formatted, $query_vars, $wp_query ) use ( $query ) {
			if ( $wp_query === $query && is_array( $formatted ) ) {
				$formatted['track_total_hits'] = true;
			}

			return $formatted;
		};

		add_filter( 'ep_formatted_args', $track, 10, 3 );
		$query->query( $args );
		remove_filter( 'ep_formatted_args', $track, 10 );

		return $query;
	}

	/**
	 * Whether the query is every row the user can see in its statuses, so core's status counts
	 * total it exactly.
	 *
	 * @param array<string, mixed> $query_args Query args, filters applied.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return bool
	 */
	private function is_every_row( array $query_args, string $post_type ): bool {
		return empty( array_diff( array_keys( $query_args ), self::SHELL_KEYS ) )
			&& ListScreen::can_see_every_row( $post_type );
	}

	/**
	 * Read the posts one planned page names, in the order the plan put them.
	 *
	 * The plan's ids already passed every filter — they came out of a query built from these same
	 * arguments — so this is a read of known rows, not a second chance to narrow.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param int[]                $ids        Post IDs, in display order.
	 *
	 * @return WP_Post[]
	 */
	private function get_planned_posts( array $query_args, array $ids ): array {
		if ( empty( $ids ) ) {
			return [];
		}

		$query = new WP_Query(
			array_merge(
				$query_args,
				[
					'post__in'       => $ids,
					'orderby'        => 'post__in',
					'posts_per_page' => count( $ids ),
					'paged'          => 1,
					'offset'         => 0,
					'no_found_rows'  => true,
				]
			)
		);

		return $query->posts;
	}

	/**
	 * Shape a page of posts into the response, with the totals the client paginates on.
	 *
	 * @param mixed           $posts       Posts from a query.
	 * @param string          $post_type   Post type slug.
	 * @param int             $total       Total matching rows.
	 * @param int             $total_pages Total pages.
	 * @param array<int, int> $levels      Post ID to tree depth, empty for a flat list.
	 *
	 * @return WP_REST_Response
	 */
	private function respond( $posts, string $post_type, int $total, int $total_pages, array $levels ): WP_REST_Response {
		$rows = [];

		foreach ( is_array( $posts ) ? $posts : [] as $post ) {
			if ( ! $post instanceof WP_Post ) {
				continue;
			}

			$row = self::shape_row( $post, $post_type );

			/*
			 * The row's depth in the tree, which is the plan's answer rather than the post's own
			 * ancestor count: a row whose parent did not match the filters is displayed at the top
			 * level, and its ancestors are irrelevant to where it sits on this screen.
			 */
			if ( isset( $levels[ $post->ID ] ) ) {
				$row['level'] = (int) $levels[ $post->ID ];
			}

			$rows[] = $row;
		}

		$response = rest_ensure_response( $rows );
		$response->header( 'X-WP-Total', (string) $total );
		$response->header( 'X-WP-TotalPages', (string) $total_pages );
		$response->header( 'X-Admin-Redesign-Total-Exact', 'true' );

		return $response;
	}

	/**
	 * Translate the request into the query arguments the shell owns.
	 *
	 * Providers add their own on top through the query-args filter; this is only the paging,
	 * search, status, author and ordering the shell itself sends.
	 *
	 * @param WP_REST_Request $request   Request.
	 * @param string          $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	private function build_query_args( WP_REST_Request $request, string $post_type ): array {
		$per_page = max( 1, min( Constants::PER_PAGE_MAX, (int) $request->get_param( 'perPage' ) ) );
		$page     = max( 1, (int) $request->get_param( 'page' ) );
		$search   = (string) $request->get_param( 'search' );

		$order = strtoupper( (string) $request->get_param( 'order' ) );
		$order = in_array( $order, [ 'ASC', 'DESC' ], true ) ? $order : 'DESC';

		$orderby = sanitize_key( (string) $request->get_param( 'orderby' ) );

		// `sanitize_key()` lowercases, and `WP_Query` wants the uppercase `ID`.
		if ( 'id' === $orderby ) {
			$orderby = 'ID';
		} elseif ( 'menu_order' === $orderby ) {
			/*
			 * The hierarchy's own order, and the tie-break classic wp-admin uses with it: menu
			 * order is 0 for most rows on most sites, so ordering by it alone would leave the
			 * common case in an arbitrary order that changes between requests.
			 */
			$orderby = 'menu_order title';
		} elseif ( ! in_array( $orderby, [ 'date', 'modified', 'title', 'author' ], true ) ) {
			$orderby = 'date';
		}

		// A large list sorts only by orders an index serves.
		if ( ! ListScreen::allows_sort( $post_type, $orderby ) ) {
			$orderby = 'date';
		}

		$query_args = [
			'post_type'              => $post_type,
			'post_status'            => $this->resolve_statuses( $request ),
			// Scope to what the actor may actually edit, so a contributor's list matches the
			// actions the list offers them.
			'perm'                   => 'editable',
			'posts_per_page'         => $per_page,
			'paged'                  => $page,
			'orderby'                => $orderby,
			'order'                  => $order,
			'ignore_sticky_posts'    => true,
			'update_post_meta_cache' => true,
			'update_post_term_cache' => true,
		];

		if ( '' !== $search ) {
			$query_args['s'] = $search;
		}

		$authors = $this->resolve_authors( $request, 'author' );

		if ( ! empty( $authors ) ) {
			$query_args['author__in'] = $authors;
		}

		$excluded_authors = $this->resolve_authors( $request, 'authorExclude' );

		if ( ! empty( $excluded_authors ) ) {
			$query_args['author__not_in'] = $excluded_authors;
		}

		return $query_args;
	}

	/**
	 * The statuses to query: the request's, validated against the registered statuses.
	 *
	 * An empty or fully invalid status filter falls back to the default scope rather than
	 * querying nothing — a filter chip the server does not recognize should not read as "this
	 * list is empty".
	 *
	 * An EXCLUDING filter subtracts from the default scope, because `post_status` is an include
	 * list and there is nothing else to subtract from. That is also what makes the exclusion
	 * honest: "not draft" means the ordinary list minus drafts, and it never reaches into the
	 * trash to widen what the actor was looking at.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return string[]
	 */
	private function resolve_statuses( WP_REST_Request $request ): array {
		$known = array_column( ListScreen::get_status_elements(), 'value' );

		$statuses = self::known_statuses( $request->get_param( 'status' ), $known );

		if ( empty( $statuses ) ) {
			$statuses = ListScreen::get_default_statuses();
		}

		$excluded = self::known_statuses( $request->get_param( 'statusExclude' ), $known );

		if ( empty( $excluded ) ) {
			return $statuses;
		}

		$statuses = array_values( array_diff( $statuses, $excluded ) );

		// Excluding everything is a filter that matches nothing, and `WP_Query` reads an empty
		// `post_status` as "the default", which would show the whole list instead.
		return ! empty( $statuses ) ? $statuses : [ 'admin_redesign_no_such_status' ];
	}

	/**
	 * A status parameter's values, kept to the ones this site actually registered.
	 *
	 * @param mixed    $raw   Raw parameter value.
	 * @param string[] $known Registered status names.
	 *
	 * @return string[]
	 */
	private static function known_statuses( $raw, array $known ): array {
		if ( ! is_array( $raw ) ) {
			return [];
		}

		return array_values(
			array_intersect(
				array_map( 'sanitize_key', array_filter( $raw, 'is_string' ) ),
				$known
			)
		);
	}

	/**
	 * The author IDs one parameter names.
	 *
	 * @param WP_REST_Request $request Request.
	 * @param string          $param   Parameter name — `author` or `authorExclude`.
	 *
	 * @return int[]
	 */
	private function resolve_authors( WP_REST_Request $request, string $param ): array {
		$requested = $request->get_param( $param );
		$requested = is_array( $requested ) ? $requested : [];

		return array_values( array_filter( array_map( 'absint', $requested ) ) );
	}

	/**
	 * Shape one post into a list row, then let providers enrich it.
	 *
	 * `title` carries both forms on purpose: `raw` is what the inline editor puts in its
	 * input and what a comparison should use, `rendered` is what the cell prints. Handing
	 * over only the rendered form would make the edit control show HTML entities.
	 *
	 * Public and static because the field-write route reshapes the row it just changed, so
	 * the client can replace it without re-reading the page.
	 *
	 * @param WP_Post $post      Post.
	 * @param string  $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public static function shape_row( WP_Post $post, string $post_type ): array {
		$author = get_userdata( (int) $post->post_author );

		$row = [
			'id'            => (int) $post->ID,
			'title'         => [
				'raw'      => (string) $post->post_title,
				'rendered' => get_the_title( $post ),
			],
			'status'        => (string) $post->post_status,
			'author'        => [
				'id'   => (int) $post->post_author,
				'name' => $author instanceof WP_User ? (string) $author->display_name : '',
			],
			'date'          => (string) get_post_time( 'c', true, $post ),
			'modified'      => (string) get_post_modified_time( 'c', true, $post ),
			'editUrl'       => (string) get_edit_post_link( $post->ID, 'raw' ),
			'viewUrl'       => (string) get_permalink( $post ),
			// The permalink with `preview=true` on it, which is what makes a draft readable in
			// the split view's preview pane and what the View action offers on an unpublished
			// row. Empty on a post type that is not publicly viewable.
			'previewUrl'    => (string) get_preview_post_link( $post ),
			'featuredImage' => self::get_featured_image( $post, $post_type ),
		];

		/** This filter is documented in src/Filters.php */
		$filtered = apply_filters( Filters::SHAPE_ROW, $row, $post, $post_type );

		return is_array( $filtered ) ? $filtered : $row;
	}

	/**
	 * The row's thumbnail URL, or null when there is not one.
	 *
	 * Null rather than an empty string: the grid layout's media field treats null as "no
	 * media" and an empty string as "an image at the empty URL".
	 *
	 * @param WP_Post $post      Post.
	 * @param string  $post_type Post type slug.
	 *
	 * @return string|null
	 */
	private static function get_featured_image( WP_Post $post, string $post_type ): ?string {
		if ( ! post_type_supports( $post_type, 'thumbnail' ) ) {
			return null;
		}

		$url = get_the_post_thumbnail_url( $post, 'medium' );

		return is_string( $url ) && '' !== $url ? $url : null;
	}
}
