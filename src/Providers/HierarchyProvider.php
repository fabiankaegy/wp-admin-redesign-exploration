<?php
/**
 * Parent columns and parent-family filters for hierarchical post types.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Post;
use WP_REST_Request;

/**
 * HierarchyProvider module.
 *
 * Only hierarchical post types get this. A flat post type has a `post_parent` column in the
 * database, but nothing in wp-admin lets an editor set it, so a "Parent" column there would be
 * a column that is always empty.
 *
 * Two filters, both server-side:
 *
 * - `parent` narrows to the direct children of one post.
 * - `parentFamily` narrows to one post AND its direct children, which is the useful shape when
 *   an editor clicks a parent title to see the group it heads.
 *
 * Both fail closed. A parent ID that does not resolve to a post of this type yields
 * `post__in => [ 0 ]` — an empty result — rather than being dropped, because a filter that
 * silently stops filtering shows the editor the whole list while the chip still says otherwise.
 *
 * This class also plans the TREE: `plan()` turns a page request into the ordered, indented run of
 * rows the classic pages table showed, and `REST\CoreListBridge` renders that plan instead of a flat
 * query. The shape is core's own (`WP_Posts_List_Table::_display_rows_hierarchical()`): read every
 * matching row as `id => parent`, assemble the tree in PHP, flatten it depth-first, and slice the
 * requested page out of the flattened run. Pagination therefore counts ROWS, not top-level items,
 * so "20 of 312" means the same thing it means in every other view on this screen.
 *
 * Three divergences from core, all deliberate:
 *
 * - The requested sort orders each parent's children rather than being replaced by
 *   `menu_order title`. The classic table flattened the list the moment you sorted it; here the
 *   sort keeps working inside the tree, which is what core's own `page` view configuration expects
 *   when it pairs `showLevels: true` with `sort: title asc`.
 *
 * - A row whose parent is not in the result set is promoted to the top level rather than appended
 *   after everything else. Filtering is what makes that common here — narrow to one author and
 *   most children lose their parent — and a promoted row reads as "this is where the tree starts
 *   for you", where a pile at the end of the last page reads as a bug.
 * - The tree is capped at `MAX_TREE_ROWS`. Core reads the whole post type unconditionally; that is
 *   affordable for pages and not for a hierarchical type with six figures of rows, so above the
 *   cap `plan()` returns null and the list falls back to the flat query it would have run anyway.
 *
 * @package AdminRedesign\Providers
 */
class HierarchyProvider implements ModuleInterface {

	use Module;

	/**
	 * Query var carrying a resolved parent-family ID into the `posts_where` filter.
	 *
	 * @var string
	 */
	private const FAMILY_QUERY_VAR = 'admin_redesign_parent_family';

	/**
	 * The most rows `plan()` will read to assemble a tree.
	 *
	 * The tree has to be whole to be sliced — a depth-first flattening cannot start halfway — so
	 * this is the one place the screen reads more rows than it shows. Above it, hierarchy is not
	 * worth the query and the list stays flat.
	 *
	 * @var int
	 */
	public const MAX_TREE_ROWS = 5000;

	/**
	 * How deep the flattening walks before it stops descending.
	 *
	 * A guard against a `post_parent` cycle, not a product decision: anything skipped by it is
	 * still emitted, at the top level, by the sweep that follows the walk. No row is ever lost.
	 *
	 * @var int
	 */
	private const MAX_DEPTH = 20;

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
		add_filter( Filters::SHAPE_ROW, [ $this, 'add_parent_to_row' ], 10, 3 );
		add_filter( Filters::QUERY_ARGS, [ $this, 'add_parent_query' ], 10, 3 );
	}

	/**
	 * Whether a post type gets parent columns and filters.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return bool
	 */
	public static function supports_hierarchy( string $post_type ): bool {
		return is_post_type_hierarchical( $post_type );
	}

	/**
	 * Resolve a requested parent ID.
	 *
	 * Null means "no filter was asked for". Zero means "a filter was asked for and it cannot
	 * match anything", which the caller turns into an empty result set.
	 *
	 * @param mixed  $raw       Raw request value.
	 * @param string $post_type Post type slug.
	 *
	 * @return int|null
	 */
	public static function resolve_parent( $raw, string $post_type ): ?int {
		if ( null === $raw || '' === $raw ) {
			return null;
		}

		$parent_id = (int) $raw;

		if ( $parent_id <= 0 ) {
			return null;
		}

		$parent = get_post( $parent_id );

		if ( ! $parent instanceof WP_Post || $parent->post_type !== $post_type ) {
			return 0;
		}

		return $parent_id;
	}

	/**
	 * Add the row's parent identity.
	 *
	 * @param array<string, mixed> $row       Row.
	 * @param WP_Post              $post      Post.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_parent_to_row( $row, $post, $post_type ) {
		if ( ! is_array( $row ) || ! $post instanceof WP_Post ) {
			return $row;
		}

		if ( ! self::supports_hierarchy( (string) $post_type ) ) {
			return $row;
		}

		$parent_id = (int) $post->post_parent;

		$row['parentId']      = $parent_id;
		$row['parentTitle']   = '';
		$row['parentEditUrl'] = '';
		// The hierarchy's own ordering. It backs the `menu_order` column, and sorting by that
		// column is what asks for the tree — see the `Order` field in fields.jsx.
		$row['menuOrder'] = (int) $post->menu_order;

		if ( $parent_id > 0 ) {
			$parent = get_post( $parent_id );

			if ( $parent instanceof WP_Post ) {
				$row['parentTitle']   = get_the_title( $parent );
				$row['parentEditUrl'] = (string) get_edit_post_link( $parent_id, 'raw' );
			}
		}

		return $row;
	}

	/**
	 * Map the parent filters onto query args.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_parent_query( $query_args, $request, $post_type ) {
		if ( ! is_array( $query_args ) || ! $request instanceof WP_REST_Request ) {
			return $query_args;
		}

		$post_type = (string) $post_type;

		if ( ! self::supports_hierarchy( $post_type ) ) {
			return $query_args;
		}

		$family = self::resolve_parent( $request->get_param( 'parentFamily' ), $post_type );

		if ( null !== $family ) {
			return $this->apply_parent_family( $query_args, $family );
		}

		$parent = self::resolve_parent( $request->get_param( 'parent' ), $post_type );

		if ( null !== $parent ) {
			if ( 0 === $parent ) {
				$query_args['post__in'] = [ 0 ];

				return $query_args;
			}

			$query_args['post_parent'] = $parent;
		}

		return $query_args;
	}

	/**
	 * Constrain a query to one post and its direct children.
	 *
	 * `post_parent` cannot express "this row too", so the clause goes through `posts_where`.
	 * The query var is what tells the SQL filter which query it belongs to, so a nested or
	 * concurrent query never picks up the wrong parent.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param int                  $parent_id  Resolved parent ID; 0 yields an empty result.
	 *
	 * @return array<string, mixed>
	 */
	private function apply_parent_family( array $query_args, int $parent_id ): array {
		if ( $parent_id <= 0 ) {
			$query_args['post__in'] = [ 0 ];

			return $query_args;
		}

		$query_args[ self::FAMILY_QUERY_VAR ] = $parent_id;

		add_filter( 'posts_where', [ $this, 'where_parent_family' ], 10, 2 );

		return $query_args;
	}

	/**
	 * The parent-family WHERE clause.
	 *
	 * Unhooks itself: the filter is added per query, and leaving it attached would apply the
	 * clause to whatever query ran next.
	 *
	 * @param string    $where SQL WHERE clause.
	 * @param \WP_Query $query Query.
	 *
	 * @return string
	 */
	public function where_parent_family( $where, $query ) {
		if ( ! $query instanceof \WP_Query ) {
			return $where;
		}

		$parent_id = (int) $query->get( self::FAMILY_QUERY_VAR );

		if ( $parent_id <= 0 ) {
			return $where;
		}

		remove_filter( 'posts_where', [ $this, 'where_parent_family' ], 10 );

		global $wpdb;

		$where .= $wpdb->prepare(
			" AND ( {$wpdb->posts}.ID = %d OR {$wpdb->posts}.post_parent = %d )",
			$parent_id,
			$parent_id
		);

		return $where;
	}

	/**
	 * Plan one page of the tree, or null when this request is not a tree.
	 *
	 * Null is not a failure: it is the answer for every flat list, every search, and every
	 * hierarchical post type that is too large to assemble. The caller runs its ordinary query.
	 *
	 * Search is the one narrowing that switches this off, and for the reason the classic table
	 * switches it off too: search results are a set of matches, not a branch of a tree, so almost
	 * every row in them would be promoted to the top level and the indentation would communicate
	 * nothing. Every OTHER filter is honoured, and applies to the tree query exactly as it applies
	 * to the flat one — the result is the tree of the rows that matched.
	 *
	 * @param array<string, mixed> $query_args Query args, filters already applied.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array{ids: int[], levels: array<int, int>, total: int}|null
	 */
	public static function plan( array $query_args, WP_REST_Request $request, string $post_type ): ?array {
		if ( ! self::supports_hierarchy( $post_type ) ) {
			return null;
		}

		// @phpstan-ignore argument.templateType (the stubs' template cannot resolve from a mixed argument; any value is accepted)
		if ( ! rest_sanitize_boolean( $request->get_param( 'hierarchy' ) ) ) {
			return null;
		}

		if ( ! empty( $query_args['s'] ) ) {
			return null;
		}

		$per_page = max( 1, (int) ( $query_args['posts_per_page'] ?? 20 ) );
		$page     = max( 1, (int) ( $query_args['paged'] ?? 1 ) );

		/*
		 * The requested `orderby` and `order` are left alone: they order the SIBLINGS. A tree
		 * sorted by title is the tree with each parent's children alphabetical, which is both what
		 * core's own `page` view configuration asks for — `showLevels: true` alongside
		 * `sort: title asc` — and the thing that keeps the sort control honest, because every sort
		 * still visibly reorders the list.
		 */
		$tree = new \WP_Query(
			array_merge(
				$query_args,
				[
					// One over the cap, so "too large to assemble" is answerable without a
					// second counting query.
					'posts_per_page'         => self::MAX_TREE_ROWS + 1,
					'paged'                  => 1,
					'offset'                 => 0,
					// Two columns per row and no post objects: this reads the whole matching set,
					// so it must not also prime a cache for rows the page will never show.
					'fields'                 => 'id=>parent',
					'no_found_rows'          => true,
					'update_post_meta_cache' => false,
					'update_post_term_cache' => false,
				]
			)
		);

		$rows = is_array( $tree->posts ) ? $tree->posts : [];

		if ( count( $rows ) > self::MAX_TREE_ROWS ) {
			return null;
		}

		/*
		 * `fields => 'id=>parent'` is the cheap read, but only `WP_Query::get_posts()` RETURNS the
		 * map it names — `$query->posts` is left holding the two-property row objects it built the
		 * map from. Constructing a `WP_Query` gives us the property, not the return value, so the
		 * map is assembled here.
		 */
		$parents = [];

		foreach ( $rows as $row ) {
			if ( isset( $row->ID ) ) {
				// @phpstan-ignore nullCoalesce.property (WordPress fills these from registration or row data, which can be null despite the declared type)
				$parents[ (int) $row->ID ] = (int) ( $row->post_parent ?? 0 );
			}
		}

		$flat  = self::flatten( $parents );
		$slice = array_slice( $flat, ( $page - 1 ) * $per_page, $per_page );

		return [
			'ids'    => array_column( $slice, 0 ),
			'levels' => array_column( $slice, 1, 0 ),
			'total'  => count( $flat ),
		];
	}

	/**
	 * Flatten an `id => parent` map into the depth-first run of `[ id, level ]` pairs.
	 *
	 * @param array<int|string, int|string> $parents Post ID to parent ID.
	 *
	 * @return array<int, array{0: int, 1: int}>
	 */
	private static function flatten( array $parents ): array {
		$children = [];
		$roots    = [];

		foreach ( $parents as $id => $parent ) {
			$id     = (int) $id;
			$parent = (int) $parent;

			// A row whose parent is itself, is absent, or did not match the filters starts a tree
			// of its own. Insertion order is the query's order, so the roots stay sorted.
			if ( $parent > 0 && $parent !== $id && isset( $parents[ $parent ] ) ) {
				$children[ $parent ][] = $id;
				continue;
			}

			$roots[] = $id;
		}

		$flat = [];
		$seen = [];

		$walk = static function ( array $ids, int $level ) use ( &$walk, &$flat, &$seen, $children ): void {
			foreach ( $ids as $id ) {
				if ( isset( $seen[ $id ] ) ) {
					continue;
				}

				$seen[ $id ] = true;
				$flat[]      = [ $id, $level ];

				if ( $level + 1 <= self::MAX_DEPTH && isset( $children[ $id ] ) ) {
					$walk( $children[ $id ], $level + 1 );
				}
			}
		};

		$walk( $roots, 0 );

		// Anything the walk could not reach — a `post_parent` cycle, or a branch past the depth
		// guard — still belongs on the screen. Emitting it at the top level keeps the page count
		// and the row count agreeing with each other, which a dropped row would not.
		foreach ( $parents as $id => $parent ) {
			$id = (int) $id;

			if ( ! isset( $seen[ $id ] ) ) {
				$seen[ $id ] = true;
				$flat[]      = [ $id, 0 ];
			}
		}

		return $flat;
	}
}
