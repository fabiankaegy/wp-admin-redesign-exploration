<?php
/**
 * The paginated term-list read.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\TermsScreen;
use AdminRedesign\Constants;
use AdminRedesign\Filters;
use AdminRedesign\Providers\TaxonomyProvider;
use AdminRedesign\Providers\TermMetaProvider;
use AdminRedesign\TermLists;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_Taxonomy;
use WP_Term;

/**
 * TermsController module.
 *
 * One route, one job: turn a DataViews view into a `get_terms()` query and hand back a page of rows
 * with honest totals. Every response carries `X-WP-Total` and `X-WP-TotalPages`, so the client can
 * always say "20 of 312" and never silently truncates; `perPage` is clamped, so there is no page
 * size that fetches the whole taxonomy.
 *
 * READ ONLY, and that is the whole shape of the term screens' write story: `/wp/v2/{rest_base}` is
 * fully writable for terms — create, update, delete, with core's own capability checks, slug
 * uniqueness and `sanitize_term()` behind it — so unlike the Themes screen there is nothing for
 * this plugin to reimplement. Every write on a term screen goes to core.
 *
 * The read is still ours, for the same reason the post list's is: a row needs a rendered parent
 * name, an edit URL, a link to the posts behind its count and whatever a provider adds, and
 * assembling those from a core term response means one request per row.
 *
 * @package AdminRedesign\REST
 */
class TermsController implements ModuleInterface {

	use Module;

	/**
	 * The `get_terms()` orderby values this route accepts.
	 *
	 * Exactly the columns a term screen shows and `WP_Term_Query` can order by. Anything else falls
	 * back to `name`, which is the order the classic table opens in.
	 *
	 * @var string[]
	 */
	public const SORTABLE = [ 'name', 'slug', 'count', 'description', 'term_id' ];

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
	 * Register the term-list route.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			Constants::REST_NAMESPACE,
			Constants::REST_ROUTE_TERMS,
			[
				'methods'             => 'GET',
				'callback'            => [ $this, 'get_terms_list' ],
				'permission_callback' => [ $this, 'check_read_permission' ],
				'args'                => [
					'taxonomy' => [
						'type'              => 'string',
						'required'          => true,
						'sanitize_callback' => 'sanitize_key',
					],
					'page'     => [
						'type'              => 'integer',
						'default'           => 1,
						'sanitize_callback' => 'absint',
					],
					'perPage'  => [
						'type'              => 'integer',
						'default'           => Constants::PER_PAGE_DEFAULT,
						'sanitize_callback' => 'absint',
					],
					'search'   => [
						'type'              => 'string',
						'default'           => '',
						'sanitize_callback' => 'sanitize_text_field',
					],
					'orderby'  => [
						'type'              => 'string',
						'default'           => 'name',

						/*
						 * No `enum`, deliberately — the same reason the post list's `orderby` has
						 * none. The screen's own sortable columns are a closed set, and
						 * `resolve_orderby()` clamps to them; a PROVIDER's is not.
						 * Providers\TermMetaProvider names one field per registered term meta key,
						 * per taxonomy, and this is one route serving every term screen. An enum
						 * here would be the union of every taxonomy's sortable fields or a 400 on a
						 * sort the client legitimately offers, and neither is better than
						 * validating against the field that claims the value.
						 *
						 * Not `sanitize_key()`: DataViews field ids preserve case, and lowercasing
						 * `meta_readingTime` would stop it matching the field that owns it.
						 */
						'sanitize_callback' => [ FieldController::class, 'sanitize_field_id' ],
					],
					'order'    => [
						'type'    => 'string',
						'default' => 'asc',
						'enum'    => [ 'asc', 'desc', 'ASC', 'DESC' ],
					],

					/*
					 * Deliberately without a default, so "absent" and "0" stay different requests:
					 * absent means no parent filter at all, and `0` means the top level only, which
					 * is a filter an editor of a hierarchical taxonomy actually wants.
					 */
					'parent'   => [
						'type' => 'integer',
					],
				],
			]
		);
	}

	/**
	 * Read permission: a registered term screen, plus the taxonomy's own `manage_terms`.
	 *
	 * Membership in the registry is half the check, not a formality: it is what keeps this route
	 * from becoming a general-purpose term reader for any taxonomy a caller names — including the
	 * ones a site deliberately kept out of the admin.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return bool
	 */
	public function check_read_permission( WP_REST_Request $request ): bool {
		$taxonomy = sanitize_key( (string) $request->get_param( 'taxonomy' ) );

		if ( null === TermLists::registry()->get( $taxonomy ) ) {
			return false;
		}

		return current_user_can( TermsScreen::get_capability( $taxonomy ) );
	}

	/**
	 * One page of rows.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_terms_list( WP_REST_Request $request ) {
		$taxonomy = sanitize_key( (string) $request->get_param( 'taxonomy' ) );

		if ( null === TermLists::registry()->get( $taxonomy ) || ! taxonomy_exists( $taxonomy ) ) {
			return new WP_Error(
				'admin_redesign_unknown_taxonomy',
				__( 'That taxonomy does not have a DataViews term screen.', 'admin-redesign-exploration' ),
				[ 'status' => 404 ]
			);
		}

		$query_args = $this->build_query_args( $request, $taxonomy );

		/**
		 * Translate request parameters into `get_terms()` arguments.
		 *
		 * This filter is documented in src/Filters.php.
		 *
		 * @param array<string, mixed> $query_args Query args.
		 * @param WP_REST_Request      $request    Request.
		 * @param string               $taxonomy   Taxonomy slug.
		 */
		$filtered = apply_filters( Filters::TERM_QUERY_ARGS, $query_args, $request, $taxonomy );

		if ( is_array( $filtered ) ) {
			$query_args = $filtered;
		}

		$terms = get_terms( $query_args );

		if ( is_wp_error( $terms ) ) {
			return $terms;
		}

		$rows = [];

		foreach ( (array) $terms as $term ) {
			if ( $term instanceof WP_Term ) {
				$rows[] = self::shape_row( $term, $taxonomy );
			}
		}

		$total    = self::count_terms( $query_args );
		$per_page = max( 1, (int) ( $query_args['number'] ?? Constants::PER_PAGE_DEFAULT ) );

		$response = rest_ensure_response( $rows );
		$response->header( 'X-WP-Total', (string) $total );
		$response->header( 'X-WP-TotalPages', (string) (int) ceil( $total / $per_page ) );

		return $response;
	}

	/**
	 * Translate the request into `get_terms()` arguments.
	 *
	 * `hide_empty` is false unconditionally: this is the screen for MANAGING terms, and a term with
	 * no posts is the one most likely to need managing. The classic table does the same.
	 *
	 * @param WP_REST_Request $request  Request.
	 * @param string          $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	private function build_query_args( WP_REST_Request $request, string $taxonomy ): array {
		$per_page = max( 1, min( Constants::PER_PAGE_MAX, (int) $request->get_param( 'perPage' ) ) );
		$page     = max( 1, (int) $request->get_param( 'page' ) );
		$search   = (string) $request->get_param( 'search' );

		$order = strtoupper( (string) $request->get_param( 'order' ) );
		$order = in_array( $order, [ 'ASC', 'DESC' ], true ) ? $order : 'ASC';

		$query_args = [
			'taxonomy'   => $taxonomy,
			'hide_empty' => false,
			'number'     => $per_page,
			'offset'     => ( $page - 1 ) * $per_page,
			'orderby'    => self::resolve_orderby( $request ),
			'order'      => $order,
		];

		if ( '' !== $search ) {
			$query_args['search'] = $search;
		}

		$parent = self::resolve_parent( $request, $taxonomy );

		if ( null !== $parent ) {
			$query_args['parent'] = $parent;
		}

		return $query_args;
	}

	/**
	 * The `get_terms()` orderby the request asked for.
	 *
	 * A meta field id is a legal request value and lands on `name` here, which is correct rather
	 * than lossy: `Providers\TermMetaProvider` reads `orderby` back off the RAW request and
	 * arranges its own join, so what this leaves in the query args is only the ordering
	 * `WP_Term_Query` would apply on its own if nothing claimed the field.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return string
	 */
	private static function resolve_orderby( WP_REST_Request $request ): string {
		$orderby = sanitize_key( (string) $request->get_param( 'orderby' ) );

		// `id` is the DataViews field id; `WP_Term_Query` calls the same column `term_id`.
		if ( 'id' === $orderby ) {
			$orderby = 'term_id';
		}

		return in_array( $orderby, self::SORTABLE, true ) ? $orderby : 'name';
	}

	/**
	 * The parent to narrow to, or null when no parent filter was asked for.
	 *
	 * Three answers, and the difference between them is the whole point:
	 *
	 * - **null** — no filter. Every term, at every depth.
	 * - **0** — the top level only, which `get_terms()` reads exactly that way.
	 * - **a term ID** — that term's direct children.
	 *
	 * A parent ID that does not resolve to a term of this taxonomy yields `-1`, an ID no term has,
	 * rather than being dropped: a filter that silently stops filtering shows the editor the whole
	 * list while the chip still says otherwise.
	 *
	 * @param WP_REST_Request $request  Request.
	 * @param string          $taxonomy Taxonomy slug.
	 *
	 * @return int|null
	 */
	private static function resolve_parent( WP_REST_Request $request, string $taxonomy ): ?int {
		$raw = $request->get_param( 'parent' );

		if ( null === $raw || '' === $raw ) {
			return null;
		}

		if ( ! is_taxonomy_hierarchical( $taxonomy ) ) {
			return null;
		}

		$parent_id = (int) $raw;

		if ( $parent_id <= 0 ) {
			return 0;
		}

		$parent = get_term( $parent_id, $taxonomy );

		return $parent instanceof WP_Term ? $parent_id : -1;
	}

	/**
	 * How many terms the query matches in total, ignoring the page.
	 *
	 * The paging and ordering arguments are stripped rather than left in place: `WP_Term_Query`
	 * builds its `LIMIT` clause from `number`/`offset` regardless of `fields`, so a count query for
	 * page two would come back as `SELECT COUNT(*) … LIMIT 20, 20` — no rows at all, and a total of
	 * zero on every page but the first.
	 *
	 * Everything else survives, including whatever the query-args filter added, so a provider's
	 * clause narrows the total as well as the page.
	 *
	 * @param array<string, mixed> $query_args The page's own query args.
	 *
	 * @return int
	 */
	private static function count_terms( array $query_args ): int {
		unset( $query_args['number'], $query_args['offset'], $query_args['orderby'], $query_args['order'], $query_args['fields'] );

		/*
		 * And the meta sort, which is an ordering rather than a constraint: its derived table would
		 * be materialized to answer a question the count does not ask. Its filter clauses stay —
		 * they narrow, so the total has to see them.
		 */
		unset( $query_args[ TermMetaProvider::SORT_QUERY_VAR ] );

		$count = wp_count_terms( $query_args );

		return is_wp_error( $count ) ? 0 : (int) $count;
	}

	/**
	 * Shape one term into a list row, then let providers enrich it.
	 *
	 * `name` is one plain string, not the post list's `{ raw, rendered }` pair. A post title goes
	 * through `the_title` and a pile of formatting filters, so the two forms genuinely differ; a
	 * term name is stored already sanitized by `sanitize_term()` and has no display filter of its
	 * own, so a second form would be the same string under another key — and the inline editor and
	 * the cell would then have two places to disagree about. It is decoded for display (see
	 * `TaxonomyProvider::display_name()`), so a stored `&amp;` reads as `&`.
	 *
	 * @param WP_Term $term     Term.
	 * @param string  $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public static function shape_row( WP_Term $term, string $taxonomy ): array {
		$edit_url = get_edit_term_link( $term, $taxonomy, TermsScreen::get_primary_post_type( $taxonomy ) );
		$view_url = get_term_link( $term, $taxonomy );

		$row = [
			'id'          => (int) $term->term_id,
			'name'        => TaxonomyProvider::display_name( (string) $term->name ),
			'slug'        => (string) $term->slug,
			'description' => (string) $term->description,
			'count'       => (int) $term->count,
			'taxonomy'    => $taxonomy,
			'parentId'    => (int) $term->parent,
			'parentName'  => self::get_parent_name( $term, $taxonomy ),
			// Empty when this actor cannot edit this term — `get_edit_term_link()` returns null for
			// exactly that, which is the per-row permission signal the client's actions read.
			'editUrl'     => is_string( $edit_url ) ? $edit_url : '',
			'viewUrl'     => is_wp_error( $view_url ) ? '' : (string) $view_url,
			// Where the count points: the post list, already filtered to this term.
			'postsUrl'    => self::get_posts_url( $term, $taxonomy ),
			// The one term a taxonomy will not let go of — `wp_delete_term()` refuses it, so the
			// delete action stands down rather than offering a write that returns false.
			'isDefault'   => self::is_default_term( $term, $taxonomy ),
		];

		/**
		 * Enrich one term row before it is returned to the client.
		 *
		 * This filter is documented in src/Filters.php.
		 *
		 * @param array<string, mixed> $row      Row.
		 * @param WP_Term              $term     Term.
		 * @param string               $taxonomy Taxonomy slug.
		 */
		$filtered = apply_filters( Filters::TERM_SHAPE_ROW, $row, $term, $taxonomy );

		return is_array( $filtered ) ? $filtered : $row;
	}

	/**
	 * The name of a term's parent, or an empty string.
	 *
	 * @param WP_Term $term     Term.
	 * @param string  $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	private static function get_parent_name( WP_Term $term, string $taxonomy ): string {
		if ( (int) $term->parent <= 0 ) {
			return '';
		}

		$parent = get_term( (int) $term->parent, $taxonomy );

		return $parent instanceof WP_Term ? TaxonomyProvider::display_name( (string) $parent->name ) : '';
	}

	/**
	 * The post-list URL behind a term's count, built the way the classic table builds it.
	 *
	 * `edit.php?taxonomy=…&term=<slug>`, with `post_type` only for a taxonomy whose primary post
	 * type is not `post` — which is exactly `WP_Terms_List_Table::column_posts()`.
	 *
	 * @param WP_Term $term     Term.
	 * @param string  $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	private static function get_posts_url( WP_Term $term, string $taxonomy ): string {
		$args = [
			'taxonomy' => $taxonomy,
			'term'     => (string) $term->slug,
		];

		$post_type = TermsScreen::get_primary_post_type( $taxonomy );

		if ( '' !== $post_type && 'post' !== $post_type ) {
			$args['post_type'] = $post_type;
		}

		return add_query_arg( $args, admin_url( 'edit.php' ) );
	}

	/**
	 * Whether a term is its taxonomy's default, and therefore undeletable.
	 *
	 * Both of core's spellings, because there are two: `category` keeps its default in
	 * `default_category` from before the API existed, and a taxonomy registered with a
	 * `default_term` keeps it in `default_term_{$taxonomy}`. `wp_delete_term()` checks both, so a
	 * screen that only knew one would offer a delete that quietly returns false.
	 *
	 * @param WP_Term $term     Term.
	 * @param string  $taxonomy Taxonomy slug.
	 *
	 * @return bool
	 */
	private static function is_default_term( WP_Term $term, string $taxonomy ): bool {
		$term_id = (int) $term->term_id;

		if ( 'category' === $taxonomy && (int) get_option( 'default_category' ) === $term_id ) {
			return true;
		}

		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->default_term ) ) {
			return (int) get_option( 'default_term_' . $taxonomy ) === $term_id;
		}

		return false;
	}
}
