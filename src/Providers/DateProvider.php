<?php
/**
 * The month filter: the classic list's "All dates" dropdown, as a DataViews filter.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_REST_Request;

/**
 * DateProvider module.
 *
 * One filter, `dateMonth`, whose values are `YYYYMM` strings — the same shape the classic list's
 * `m` parameter used, so a bookmark of "August 2026" carries across unchanged.
 *
 * The month list is derived with core's own query and, more importantly, through core's own two
 * filters: a large site that has already replaced or switched off `months_dropdown_results` to
 * keep the classic dropdown off a hundred-million-row `wp_posts` gets exactly the same treatment
 * here, without knowing this plugin exists.
 *
 * Core's query runs uncached on every classic list load. Here its result is cached per post type
 * for twelve hours, and dropped early when a post lands in a month the cached list lacks, so a new
 * month appears on the next page load. A month that empties out disappears when the cache expires.
 *
 * The query takes seconds on a very large `wp_posts`, so a miss must not run it once per concurrent
 * list load. A copy of the last result lives under an unversioned key for a week; on a miss, one
 * request takes a short lock and rebuilds while the others serve that copy. A query that fails
 * caches nothing, so a database error cannot replace either copy with an empty list.
 *
 * @package AdminRedesign\Providers
 */
class DateProvider implements ModuleInterface {

	use Module;

	/**
	 * The DataViews field id, which is also the request parameter and the URL parameter.
	 *
	 * Not `date`: that field id is already taken by the datetime column, and a `datetime` field
	 * whose filter elements are month strings is a field that cannot decide what type it is.
	 *
	 * @var string
	 */
	public const FIELD_ID = 'dateMonth';

	/**
	 * Object cache group for the months list.
	 *
	 * @var string
	 */
	public const CACHE_GROUP = 'admin_redesign';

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
		add_filter( Filters::CONFIG, [ $this, 'add_months_to_config' ], 10, 2 );
		add_filter( Filters::QUERY_ARGS, [ $this, 'add_date_query' ], 10, 3 );
		add_action( 'transition_post_status', [ $this, 'forget_months_for_new_month' ], 10, 3 );
	}

	/**
	 * Drop a post type's cached months when a post lands in a month the list does not have yet.
	 *
	 * Drops them by moving the key's version on, not by deleting the key. A request that missed the
	 * cache and is still running the months query when the post lands would otherwise cache its
	 * stale result after the delete.
	 *
	 * On a miss the post's month is looked up in the last-good copy instead. The versioned key is
	 * empty for as long as a rebuild runs, and posts are saved all the time on a busy site: moving
	 * the version on for every save would file each rebuild's result under a version nobody reads
	 * any more, and the cache would never warm. A month the last-good copy has is one the rebuild
	 * finds too. With no copy at all, the version moves on, as before.
	 *
	 * @param string   $new_status New status.
	 * @param string   $old_status Old status.
	 * @param \WP_Post $post       Post.
	 *
	 * @return void
	 */
	public function forget_months_for_new_month( $new_status, $old_status, $post ): void {
		if ( ! $post instanceof \WP_Post || 'auto-draft' === $new_status ) {
			return;
		}

		$post_type = (string) $post->post_type;
		$months    = wp_cache_get( self::months_cache_key( $post_type ), self::CACHE_GROUP );
		$months    = is_array( $months ) ? $months : wp_cache_get( self::months_stale_key( $post_type ), self::CACHE_GROUP );
		$year      = (int) substr( (string) $post->post_date, 0, 4 );
		$month     = (int) substr( (string) $post->post_date, 5, 2 );

		foreach ( is_array( $months ) ? $months : [] as $row ) {
			if ( (int) ( $row->year ?? 0 ) === $year && (int) ( $row->month ?? 0 ) === $month ) {
				return;
			}
		}

		wp_cache_set( 'months_version_' . $post_type, uniqid( '', true ), self::CACHE_GROUP );
	}

	/**
	 * The cache key for one post type's months list, salted with its current version.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function months_cache_key( string $post_type ): string {
		$version = wp_cache_get( 'months_version_' . $post_type, self::CACHE_GROUP );

		return 'months_' . $post_type . '_' . ( is_string( $version ) ? $version : '0' );
	}

	/**
	 * The cache key for one post type's last-good months list, served while one request rebuilds.
	 *
	 * Unversioned on purpose: a version moved on by a new month must leave this copy in place.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function months_stale_key( string $post_type ): string {
		return 'months_stale_' . $post_type;
	}

	/**
	 * The cache key for one post type's rebuild lock.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function months_lock_key( string $post_type ): string {
		return 'months_lock_' . $post_type;
	}

	/**
	 * Publish the month elements into the config payload.
	 *
	 * @param array<string, mixed> $config    Config payload.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_months_to_config( $config, $post_type ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$config['dates'] = self::get_month_elements( (string) $post_type );

		return $config;
	}

	/**
	 * The months this post type has content in, newest first.
	 *
	 * Empty when the site's own `months_dropdown_results` filter says so, or when the post type
	 * has nothing in it — either way the client drops the filter rather than offering a dropdown
	 * with one entry in it.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	public static function get_month_elements( string $post_type ): array {
		global $wpdb, $wp_locale;

		/**
		 * Core's own short-circuit for the months query, applied verbatim.
		 *
		 * This filter is documented in wp-admin/includes/class-wp-list-table.php.
		 *
		 * @param object[]|false $months    Pre-computed months, or false to run the query.
		 * @param string         $post_type Post type slug.
		 */
		$months = apply_filters( 'pre_months_dropdown_query', false, $post_type );

		// The key is read once, before the query, so a version moved on meanwhile is not
		// overwritten with this request's result.
		$cache_key = self::months_cache_key( $post_type );
		$locked    = false;
		$stale     = false;

		if ( ! is_array( $months ) ) {
			$months = wp_cache_get( $cache_key, self::CACHE_GROUP );
		}

		if ( ! is_array( $months ) ) {
			$stale = wp_cache_get( self::months_stale_key( $post_type ), self::CACHE_GROUP );

			// Five minutes: longer than the slowest months query, so a request that dies holding the
			// lock only delays the next rebuild, with the last-good copy served meanwhile.
			$locked = wp_cache_add( self::months_lock_key( $post_type ), 1, self::CACHE_GROUP, 5 * MINUTE_IN_SECONDS );

			// Another request is rebuilding: serve the last-good copy. With no copy at all (a cold
			// cache) the query runs anyway, because an empty list would hide the filter until the
			// rebuild lands, and a cold cache is rare where the query is slow.
			if ( ! $locked && is_array( $stale ) ) {
				$months = $stale;
			}
		}

		if ( ! is_array( $months ) ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery -- core's own months query, cached below.
			$months = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT DISTINCT YEAR( post_date ) AS year, MONTH( post_date ) AS month
					FROM {$wpdb->posts}
					WHERE post_type = %s AND post_status != 'auto-draft'
					ORDER BY post_date DESC",
					$post_type
				)
			);

			if ( '' !== $wpdb->last_error ) {
				// A failed query returns no rows, which is not "no months": cache nothing, so neither
				// copy hides the filter, and serve the last-good copy if there is one.
				$months = is_array( $stale ) ? $stale : $months;
			} else {
				// The last-good copy outlives the fresh one, so it is still there when that expires.
				wp_cache_set( $cache_key, $months, self::CACHE_GROUP, 12 * HOUR_IN_SECONDS );
				wp_cache_set( self::months_stale_key( $post_type ), $months, self::CACHE_GROUP, WEEK_IN_SECONDS );
			}

			if ( $locked ) {
				wp_cache_delete( self::months_lock_key( $post_type ), self::CACHE_GROUP );
			}
		}

		/**
		 * Core's own months filter, applied verbatim.
		 *
		 * This filter is documented in wp-admin/includes/class-wp-list-table.php.
		 *
		 * @param object[] $months    Months with content.
		 * @param string   $post_type Post type slug.
		 */
		$months = apply_filters( 'months_dropdown_results', $months, $post_type );

		if ( ! is_array( $months ) ) {
			return [];
		}

		$elements = [];

		foreach ( $months as $month ) {
			$year  = isset( $month->year ) ? (int) $month->year : 0;
			$index = isset( $month->month ) ? (int) $month->month : 0;

			if ( $year <= 0 || $index < 1 || $index > 12 ) {
				continue;
			}

			$name = $wp_locale instanceof \WP_Locale ? (string) $wp_locale->get_month( $index ) : (string) $index;

			$elements[] = [
				'value' => sprintf( '%04d%02d', $year, $index ),
				'label' => sprintf(
					/* translators: 1: month name, 2: 4-digit year. */
					_x( '%1$s %2$d', 'month filter element', 'admin-redesign-exploration' ),
					$name,
					$year
				),
			];
		}

		return $elements;
	}

	/**
	 * Turn the month filter into a `date_query`.
	 *
	 * Several months OR together, which is what a multi-value filter chip looks like it should do.
	 * Existing clauses are preserved and the whole thing is ANDed with them, so a provider that
	 * added its own date constraint still narrows.
	 *
	 * Fails closed: a filter that was asked for and parses to nothing yields an empty result set
	 * rather than being dropped, because a filter that silently stops filtering shows the editor
	 * the whole list while the chip still says otherwise.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_date_query( $query_args, $request, $post_type ) {
		if ( ! is_array( $query_args ) || ! $request instanceof WP_REST_Request ) {
			return $query_args;
		}

		$raw = $request->get_param( self::FIELD_ID );

		if ( null === $raw || '' === $raw ) {
			return $query_args;
		}

		$values  = is_array( $raw ) ? $raw : explode( ',', (string) $raw );
		$clauses = [];

		foreach ( $values as $value ) {
			$value = trim( (string) $value );

			// `YYYYMM`, and nothing else: a value that is not one is a stale bookmark or a
			// hand-edited URL, not a month.
			if ( 1 !== preg_match( '/^(\\d{4})(\\d{2})$/', $value, $matches ) ) {
				continue;
			}

			$month = (int) $matches[2];

			if ( $month < 1 || $month > 12 ) {
				continue;
			}

			$year = (int) $matches[1];

			// A date range rather than `year`/`month`: core turns those into YEAR() and MONTH()
			// calls, which no index can serve, while a range on `post_date` reads the date index.
			$clauses[] = [
				'after'     => [
					'year'  => $year,
					'month' => $month,
					'day'   => 1,
				],
				'before'    => [
					'year'  => $year,
					'month' => $month,
					'day'   => (int) gmdate( 't', gmmktime( 0, 0, 0, $month, 1, $year ) ),
				],
				'inclusive' => true,
			];
		}

		if ( empty( $clauses ) ) {
			$query_args['post__in'] = [ 0 ];

			return $query_args;
		}

		if ( count( $clauses ) > 1 ) {
			$clauses['relation'] = 'OR';
		}

		$existing = isset( $query_args['date_query'] ) && is_array( $query_args['date_query'] )
			? $query_args['date_query']
			: [];

		$query_args['date_query'] = empty( $existing )
			? $clauses
			: [
				'relation' => 'AND',
				$existing,
				$clauses,
			];

		return $query_args;
	}
}
