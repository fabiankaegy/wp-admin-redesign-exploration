<?php
/**
 * Sticky, visibility and comment-status columns and filters.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Post;
use WP_Query;
use WP_REST_Request;

/**
 * PostAttributesProvider module.
 *
 * Three things the posts table knows about a row that nothing else on this screen surfaces:
 *
 * - `sticky` — whether the post is pinned. Only `post` gets it: stickiness is a `post` feature
 *   in wp-admin (the classic list's "Sticky" link, quick edit's checkbox), and a column that is
 *   `not_sticky` for every row of a custom post type is a column that says nothing.
 * - `visibility` — public, private, or password-protected. Status alone cannot say this: a
 *   password-protected post reads as `publish`, which is exactly the row an editor is looking
 *   for when they ask "what did we leave locked".
 * - `commentStatus` — open or closed. Only offered on a post type that supports comments.
 *
 * Visibility and comment status are both columns of `wp_posts` that `WP_Query` has no argument
 * for, so both go through one `posts_where` clause. That filter is attached once and keyed off a
 * query var this provider sets, rather than added and removed around a single query: a filter
 * that removes itself from inside its own callback stays attached whenever the query it was added
 * for never runs.
 *
 * @package AdminRedesign\Providers
 */
class PostAttributesProvider implements ModuleInterface {

	use Module;

	/**
	 * Query var carrying this provider's requested filter values into `posts_where`, which turns
	 * them into SQL itself: the var only ever holds values, never a fragment of SQL.
	 *
	 * @var string
	 */
	private const WHERE_QUERY_VAR = 'admin_redesign_attribute_where';

	/**
	 * The sticky field id, which is also its request and URL parameter.
	 *
	 * @var string
	 */
	public const STICKY_FIELD_ID = 'sticky';

	/**
	 * The visibility field id, which is also its request and URL parameter.
	 *
	 * @var string
	 */
	public const VISIBILITY_FIELD_ID = 'visibility';

	/**
	 * The comment-status field id, which is also its request and URL parameter.
	 *
	 * @var string
	 */
	public const COMMENT_STATUS_FIELD_ID = 'commentStatus';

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
		add_filter( Filters::CONFIG, [ $this, 'add_support_flags_to_config' ], 10, 2 );
		add_filter( Filters::SHAPE_ROW, [ $this, 'add_attributes_to_row' ], 10, 3 );
		add_filter( Filters::QUERY_ARGS, [ $this, 'add_attribute_query' ], 10, 3 );
		add_filter( 'posts_where', [ $this, 'where_attributes' ], 10, 2 );
	}

	/**
	 * Whether a post type offers the sticky column and filter.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return bool
	 */
	public static function supports_sticky( string $post_type ): bool {
		return 'post' === $post_type;
	}

	/**
	 * Whether a post type offers the comment-status column and filter.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return bool
	 */
	public static function supports_comments( string $post_type ): bool {
		return post_type_supports( $post_type, 'comments' );
	}

	/**
	 * Publish the two support flags into the config payload.
	 *
	 * Visibility needs no flag: every post type has a status and a password column, so the field
	 * is always meaningful.
	 *
	 * @param array<string, mixed> $config    Config payload.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_support_flags_to_config( $config, $post_type ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$config['supportsSticky']   = self::supports_sticky( (string) $post_type );
		$config['supportsComments'] = self::supports_comments( (string) $post_type );

		return $config;
	}

	/**
	 * Add the three attributes to the row.
	 *
	 * @param array<string, mixed> $row       Row.
	 * @param WP_Post              $post      Post.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_attributes_to_row( $row, $post, $post_type ) {
		if ( ! is_array( $row ) || ! $post instanceof WP_Post ) {
			return $row;
		}

		$post_type = (string) $post_type;

		$row[ self::VISIBILITY_FIELD_ID ] = self::get_visibility( $post );

		if ( self::supports_sticky( $post_type ) ) {
			$row[ self::STICKY_FIELD_ID ] = is_sticky( $post->ID ) ? 'sticky' : 'not_sticky';
		}

		if ( self::supports_comments( $post_type ) ) {
			// `open` and `closed` are the stored values, so the row, the filter elements and the
			// database all say the same word.
			$row[ self::COMMENT_STATUS_FIELD_ID ] = 'open' === $post->comment_status ? 'open' : 'closed';
		}

		return $row;
	}

	/**
	 * One post's visibility.
	 *
	 * Private beats password, which is the order core's own quick-edit data uses: the two are
	 * mutually exclusive in the editor, and a row that is somehow both is private first.
	 *
	 * @param WP_Post $post Post.
	 *
	 * @return string One of `public`, `private`, `password`.
	 */
	public static function get_visibility( WP_Post $post ): string {
		if ( 'private' === $post->post_status ) {
			return 'private';
		}

		if ( '' !== (string) $post->post_password ) {
			return 'password';
		}

		return 'public';
	}

	/**
	 * Map the three filters onto query arguments.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_attribute_query( $query_args, $request, $post_type ) {
		if ( ! is_array( $query_args ) || ! $request instanceof WP_REST_Request ) {
			return $query_args;
		}

		$post_type = (string) $post_type;

		if ( self::supports_sticky( $post_type ) ) {
			$query_args = $this->apply_sticky( $query_args, self::values( $request, self::STICKY_FIELD_ID ) );
		}

		$where = [];

		$visibility = self::values( $request, self::VISIBILITY_FIELD_ID );

		if ( ! empty( $visibility ) ) {
			$where[ self::VISIBILITY_FIELD_ID ] = $visibility;
		}

		if ( self::supports_comments( $post_type ) ) {
			$comments = self::values( $request, self::COMMENT_STATUS_FIELD_ID );

			if ( ! empty( $comments ) ) {
				$where[ self::COMMENT_STATUS_FIELD_ID ] = $comments;
			}
		}

		if ( ! empty( $where ) ) {
			$query_args[ self::WHERE_QUERY_VAR ] = $where;
		}

		return $query_args;
	}

	/**
	 * A filter parameter's values, as a clean list.
	 *
	 * @param WP_REST_Request $request Request.
	 * @param string          $field   Field id.
	 *
	 * @return string[]
	 */
	private static function values( WP_REST_Request $request, string $field ): array {
		$raw = $request->get_param( $field );

		if ( null === $raw || '' === $raw ) {
			return [];
		}

		$values = is_array( $raw ) ? $raw : explode( ',', (string) $raw );

		return array_values( array_filter( array_map( 'sanitize_key', $values ) ) );
	}

	/**
	 * Narrow to sticky or non-sticky posts.
	 *
	 * Both values selected is not a filter — it names every row — so it narrows nothing rather
	 * than producing a contradictory `post__in` / `post__not_in` pair.
	 *
	 * `post__in` is INTERSECTED rather than assigned: another provider may already have narrowed
	 * the id set, and overwriting it would widen the result, which is the one direction a filter
	 * must never move.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param string[]             $values     Requested values.
	 *
	 * @return array<string, mixed>
	 */
	private function apply_sticky( array $query_args, array $values ): array {
		$sticky     = in_array( 'sticky', $values, true );
		$not_sticky = in_array( 'not_sticky', $values, true );

		if ( $sticky === $not_sticky ) {
			return $query_args;
		}

		$ids = array_values( array_filter( array_map( 'absint', (array) get_option( 'sticky_posts', [] ) ) ) );

		if ( $not_sticky ) {
			// phpcs:ignore WordPressVIPMinimum.Performance.WPQueryParams.PostNotIn_post__not_in -- admin list filter excluding the site's few sticky posts
			$query_args['post__not_in'] = array_values(
				array_unique(
					array_merge(
						isset( $query_args['post__not_in'] ) && is_array( $query_args['post__not_in'] )
							? $query_args['post__not_in']
							: [],
						$ids
					)
				)
			);

			return $query_args;
		}

		if ( isset( $query_args['post__in'] ) && is_array( $query_args['post__in'] ) ) {
			$ids = array_values( array_intersect( $query_args['post__in'], $ids ) );
		}

		// No sticky posts, or none left after the intersection: the filter was asked for and
		// matches nothing, and `[ 0 ]` is how an empty result set is spelled.
		$query_args['post__in'] = empty( $ids ) ? [ 0 ] : $ids;

		return $query_args;
	}

	/**
	 * The SQL for a visibility filter, as an already-safe fragment.
	 *
	 * Every branch is a literal — nothing from the request reaches the SQL, only the decision of
	 * which fixed clause to OR in — so there is no value here to prepare.
	 *
	 * @param string[] $values Requested values.
	 *
	 * @return string SQL fragment, parenthesized.
	 */
	private static function visibility_clause( array $values ): string {
		global $wpdb;

		$parts = [];

		if ( in_array( 'public', $values, true ) ) {
			$parts[] = "( {$wpdb->posts}.post_password = '' AND {$wpdb->posts}.post_status <> 'private' )";
		}

		if ( in_array( 'private', $values, true ) ) {
			$parts[] = "( {$wpdb->posts}.post_status = 'private' )";
		}

		if ( in_array( 'password', $values, true ) ) {
			$parts[] = "( {$wpdb->posts}.post_password <> '' )";
		}

		// A filter that was asked for and names nothing we recognize narrows to nothing, rather
		// than quietly widening back to the whole list.
		return empty( $parts ) ? '( 1 = 0 )' : '( ' . implode( ' OR ', $parts ) . ' )';
	}

	/**
	 * The SQL for a comment-status filter.
	 *
	 * @param string[] $values Requested values.
	 *
	 * @return string SQL fragment, parenthesized.
	 */
	private static function comment_status_clause( array $values ): string {
		global $wpdb;

		$parts = [];

		if ( in_array( 'open', $values, true ) ) {
			$parts[] = "( {$wpdb->posts}.comment_status = 'open' )";
		}

		if ( in_array( 'closed', $values, true ) ) {
			$parts[] = "( {$wpdb->posts}.comment_status <> 'open' )";
		}

		return empty( $parts ) ? '( 1 = 0 )' : '( ' . implode( ' OR ', $parts ) . ' )';
	}

	/**
	 * Append this provider's clauses to a query that asked for them.
	 *
	 * Attached to every query and gated on the query var, so a nested or concurrent query can
	 * never pick up another one's clauses.
	 *
	 * @param string   $where SQL WHERE clause.
	 * @param WP_Query $query Query.
	 *
	 * @return string
	 */
	public function where_attributes( $where, $query ) {
		if ( ! $query instanceof WP_Query ) {
			return $where;
		}

		$requested = $query->get( self::WHERE_QUERY_VAR );

		if ( ! is_array( $requested ) || empty( $requested ) ) {
			return $where;
		}

		$visibility = $requested[ self::VISIBILITY_FIELD_ID ] ?? null;

		if ( is_array( $visibility ) ) {
			$where .= ' AND ' . self::visibility_clause( array_values( array_filter( $visibility, 'is_string' ) ) );
		}

		$comments = $requested[ self::COMMENT_STATUS_FIELD_ID ] ?? null;

		if ( is_array( $comments ) ) {
			$where .= ' AND ' . self::comment_status_clause( array_values( array_filter( $comments, 'is_string' ) ) );
		}

		return $where;
	}
}
