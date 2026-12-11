<?php
/**
 * Routes the list queries MySQL answers slowly to ElasticPress.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Filters;
use WP_Post;
use WP_REST_Request;

/**
 * EnterpriseSearch.
 *
 * `ListController` hooks `route()` onto `Filters::QUERY_ARGS` at `PRIORITY`, after the providers,
 * so it sees the finished arguments. It sets `ep_integrate` on a search, a taxonomy filter, a meta
 * filter or a non-date sort, the queries that read every matching row in MySQL, when ElasticPress
 * can answer them correctly. `Filters::EP_INTEGRATE` has the last word.
 *
 * Nothing here depends on ElasticPress being installed: without it `can_serve()` is false, and an
 * `ep_integrate` a site forces on anyway is an argument core ignores. When ElasticPress is active
 * but the request fails, it hands the query back to MySQL, which `ListController` keeps cheap with
 * `no_found_rows`.
 *
 * @package AdminRedesign\REST
 */
final class EnterpriseSearch {

	/**
	 * Priority on the query-args filter: after every provider at the default 10.
	 *
	 * @var int
	 */
	public const PRIORITY = 100;

	/**
	 * The narrowing arguments ElasticPress translates itself.
	 *
	 * Anything else a provider adds, such as the meta sort's `posts_clauses` var or the visibility
	 * filter's `posts_where` var, works through SQL filters ElasticPress never runs, so a query
	 * carrying one stays on MySQL rather than coming back unfiltered.
	 *
	 * @var string[]
	 */
	private const TRANSLATED_KEYS = [ 's', 'tax_query', 'author__in', 'author__not_in', 'date_query', 'post_parent' ];

	/**
	 * The orders ElasticPress sorts by. `author` is not one: the index has no field by that name.
	 *
	 * @var string[]
	 */
	public const TRANSLATED_ORDERS = [ 'date', 'ID', 'modified', 'title', 'menu_order title' ];

	/**
	 * Set `ep_integrate` on a list query that needs Enterprise Search and can use it.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public static function route( $query_args, $request, $post_type ) {
		if ( ! is_array( $query_args ) ) {
			return $query_args;
		}

		$post_type = (string) $post_type;
		$statuses  = array_values( array_filter( (array) ( $query_args['post_status'] ?? [] ), 'is_string' ) );

		$default = self::needs_it( $query_args )
			&& self::translates( $query_args, $post_type )
			&& self::can_serve( $post_type, $statuses );

		/** This filter is documented in src/Filters.php */
		$integrate = (bool) apply_filters( Filters::EP_INTEGRATE, $default, $query_args, $request, $post_type );

		// ElasticPress does not apply `perm`, so the filter can turn routing off but never on for
		// someone who does not see every row anyway.
		if ( $integrate && ListScreen::can_see_every_row( $post_type ) ) {
			$query_args['ep_integrate'] = true;
			// ElasticPress drops "Exclude from search results" posts from any search outside
			// wp-admin, and a REST request is outside it. An editor's list must still show them.
			$query_args['ep_skip_search_exclusion'] = true;
		}

		return $query_args;
	}

	/**
	 * Whether ElasticPress can answer list queries for these statuses of this post type.
	 *
	 * The post type and every status must be indexed, and the Protected Content feature must be
	 * active: without it ElasticPress indexes `publish` only and skips password-protected posts,
	 * which an editor's list must show. The current user must see every row, because ElasticPress
	 * does not apply `perm`.
	 *
	 * @param string   $post_type Post type slug.
	 * @param string[] $statuses  Queried statuses.
	 *
	 * @return bool
	 */
	public static function can_serve( string $post_type, array $statuses ): bool {
		if ( empty( $statuses ) || ! class_exists( '\ElasticPress\Indexables' ) ) {
			return false;
		}

		$indexable = \ElasticPress\Indexables::factory()->get( 'post' );

		if ( ! is_object( $indexable ) || ! method_exists( $indexable, 'get_indexable_post_types' ) || ! method_exists( $indexable, 'get_indexable_post_status' ) ) {
			return false;
		}

		return self::protected_content_active()
			&& in_array( $post_type, (array) $indexable->get_indexable_post_types(), true )
			&& empty( array_diff( $statuses, (array) $indexable->get_indexable_post_status() ) )
			&& ListScreen::can_see_every_row( $post_type );
	}

	/**
	 * Whether ElasticPress's Protected Content feature is active, so drafts, private and
	 * password-protected posts are in the index.
	 *
	 * @return bool
	 */
	public static function protected_content_active(): bool {
		if ( ! class_exists( '\ElasticPress\Features' ) ) {
			return false;
		}

		$feature = \ElasticPress\Features::factory()->get_registered_feature( 'protected_content' );

		return is_object( $feature ) && method_exists( $feature, 'is_active' ) && (bool) $feature->is_active();
	}

	/**
	 * The taxonomies ElasticPress indexes on this post type's posts.
	 *
	 * Mirrors `ElasticPress\Indexable\Post\Post::get_indexable_post_taxonomies()`: the public or
	 * publicly queryable ones, then whatever `ep_sync_taxonomies` adds or removes. A taxonomy
	 * outside this list is not in the index, so a filter on it would match nothing.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string[]
	 */
	public static function indexed_taxonomies( string $post_type ): array {
		$selected = array_values(
			array_filter(
				get_object_taxonomies( $post_type, 'objects' ),
				static function ( $taxonomy ): bool {
					return $taxonomy->public || $taxonomy->publicly_queryable;
				}
			)
		);

		// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- ElasticPress's own filter, applied to learn what it indexes.
		$selected = (array) apply_filters( 'ep_sync_taxonomies', $selected, new WP_Post( (object) [ 'post_type' => $post_type ] ) );
		$names    = [];

		foreach ( $selected as $taxonomy ) {
			$name = is_object( $taxonomy ) ? (string) ( $taxonomy->name ?? '' ) : (string) $taxonomy;

			if ( taxonomy_exists( $name ) ) {
				$names[] = $name;
			}
		}

		return $names;
	}

	/**
	 * Whether this query reads every matching row in MySQL: a search, a taxonomy or meta filter,
	 * or a sort outside the `type_status_date` index.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 *
	 * @return bool
	 */
	private static function needs_it( array $query_args ): bool {
		return ! empty( $query_args['s'] )
			|| ! empty( $query_args['tax_query'] )
			|| ! empty( $query_args['meta_query'] )
			|| ! in_array( $query_args['orderby'] ?? 'date', [ 'date', 'ID' ], true );
	}

	/**
	 * Whether every narrowing argument and the order are ones ElasticPress translates, and every
	 * taxonomy the query filters on is in the index.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return bool
	 */
	public static function translates( array $query_args, string $post_type ): bool {
		$untranslated = array_diff( array_keys( $query_args ), ListController::SHELL_KEYS, self::TRANSLATED_KEYS );

		if ( ! empty( $untranslated ) || ! in_array( $query_args['orderby'] ?? 'date', self::TRANSLATED_ORDERS, true ) ) {
			return false;
		}

		$queried = self::queried_taxonomies( (array) ( $query_args['tax_query'] ?? [] ) );

		return empty( $queried ) || empty( array_diff( $queried, self::indexed_taxonomies( $post_type ) ) );
	}

	/**
	 * Every taxonomy named in a `tax_query`, nested clauses included.
	 *
	 * @param array<int|string, mixed> $tax_query Tax query.
	 *
	 * @return string[]
	 */
	private static function queried_taxonomies( array $tax_query ): array {
		$names = [];

		foreach ( $tax_query as $clause ) {
			if ( ! is_array( $clause ) ) {
				continue;
			}

			if ( isset( $clause['taxonomy'] ) ) {
				$names[] = (string) $clause['taxonomy'];
			} else {
				$names = array_merge( $names, self::queried_taxonomies( $clause ) );
			}
		}

		return array_values( array_unique( $names ) );
	}
}
