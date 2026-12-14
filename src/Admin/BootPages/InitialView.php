<?php
/**
 * The view a boot list screen opens on, read on the server before the app has run.
 *
 * A screen that preloads its first batch of records has to ask for exactly the path core-data or
 * apiFetch will ask for, or the preload is wasted. That path comes from the view, and the client
 * resolves the view in one order everywhere (`viewFromSearch()` in each screen's `view-url.js`):
 * the router's search params, then the actor's remembered view, then the screen's defaults. These
 * are the pieces of that order every screen shares; which params, page sizes and sorts are valid
 * stays with each screen, as it does in its `view-url.js`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * InitialView.
 *
 * @package AdminRedesign\Admin\BootPages
 */
final class InitialView {

	/**
	 * Search params that only page or sort a view, or change how it is drawn. A view whose URL
	 * carries any other param is searched or filtered, and is not preloaded.
	 *
	 * @var string[]
	 */
	public const PLAIN_PARAMS = [ 'layout', 'paged', 'per_page', 'orderby', 'order' ];

	/**
	 * The router's search params for this request.
	 *
	 * `@wordpress/boot` keeps its router location inside the `p` query arg: `p=/?layout=grid&paged=2`.
	 *
	 * @return array<string, mixed>
	 */
	public static function search(): array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the requested view.
		$route = isset( $_GET['p'] ) && is_string( $_GET['p'] ) ? wp_unslash( $_GET['p'] ) : '';
		parse_str( (string) wp_parse_url( $route, PHP_URL_QUERY ), $search );

		return $search;
	}

	/**
	 * Whether a view's search params search or filter it.
	 *
	 * @param array<string, mixed> $search Router search params.
	 *
	 * @return bool
	 */
	public static function is_narrowed( array $search ): bool {
		return [] !== array_diff( array_keys( $search ), self::PLAIN_PARAMS );
	}

	/**
	 * The page the URL asks for: `Math.max( 1, parseInt( search.paged ) || 1 )`.
	 *
	 * @param array<string, mixed> $search Router search params.
	 *
	 * @return int
	 */
	public static function page( array $search ): int {
		return max( 1, is_string( $search['paged'] ?? null ) ? (int) $search['paged'] : 1 );
	}

	/**
	 * The actor's remembered view for one screen, unvalidated.
	 *
	 * `@wordpress/preferences` keeps every scope in one user meta row; the scope is the JS side's
	 * `PREFERENCES_SCOPE` (`admin-shared/use-persisted-view.js`) and the key the screen's own
	 * `PREFERENCE_KEY`.
	 *
	 * @param string $key The screen's preference key.
	 *
	 * @return array<string, mixed>
	 */
	public static function remembered( string $key ): array {
		global $wpdb;

		$preferences = get_user_meta( get_current_user_id(), $wpdb->get_blog_prefix() . 'persisted_preferences', true );
		$remembered  = is_array( $preferences ) ? ( $preferences['admin-redesign/dataviews'][ $key ] ?? [] ) : [];

		return is_array( $remembered ) ? $remembered : [];
	}

	/**
	 * The remembered sort, or an empty one. `prunePersistedView()` keeps a sort only as a pair.
	 *
	 * @param array<string, mixed> $remembered A remembered view.
	 * @param string[]             $sortable   Fields the screen sorts by.
	 *
	 * @return array{field?: string, direction?: string}
	 */
	public static function remembered_sort( array $remembered, array $sortable ): array {
		$sort = is_array( $remembered['sort'] ?? null ) ? $remembered['sort'] : [];

		return in_array( $sort['field'] ?? null, $sortable, true ) && in_array( $sort['direction'] ?? null, [ 'asc', 'desc' ], true )
			? [
				'field'     => $sort['field'],
				'direction' => $sort['direction'],
			]
			: [];
	}

	/**
	 * The first candidate that is allowed, else the fallback.
	 *
	 * Candidates go most specific first: the URL's value, the remembered one, the configured one.
	 *
	 * @param array $allowed       Allowed values.
	 * @param mixed $fallback      The screen's own default.
	 * @param mixed ...$candidates Values to try, in order.
	 *
	 * @return mixed
	 */
	public static function pick( array $allowed, $fallback, ...$candidates ) {
		foreach ( $candidates as $value ) {
			if ( in_array( $value, $allowed, true ) ) {
				return $value;
			}
		}

		return $fallback;
	}

	/**
	 * A page size as the client reads one: `parseInt()`, or 0 when it is not a number.
	 *
	 * @param mixed $value A page size from the URL, a preference or a configuration.
	 *
	 * @return int
	 */
	public static function int( $value ): int {
		return is_numeric( $value ) ? (int) $value : 0;
	}
}
