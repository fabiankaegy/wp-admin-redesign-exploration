<?php
/**
 * Gives the media route an order that holds from one page to the next.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * StableMediaOrder module.
 *
 * The Media Library reads `/wp/v2/media` a page at a time as it scrolls. Sorted by date alone,
 * files uploaded in the same second tie, and MySQL is free to return tied rows in a different
 * order for each page's query, so a file can show up on two pages and another on none. The ID
 * breaks the tie in the same direction as the sort, so every page agrees on one order.
 * See https://core.trac.wordpress.org/ticket/44349 and WordPress/wordpress-develop#10262.
 *
 * @package AdminRedesign\REST
 */
class StableMediaOrder implements ModuleInterface {

	use Module;

	/**
	 * Orders the ID cannot follow: already unique, or set by something other than a column.
	 *
	 * @var string[]
	 */
	private const LEFT_ALONE = [ 'ID', 'rand', 'relevance', 'post__in', 'post_name__in', 'none' ];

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
		add_filter( 'rest_attachment_query', [ $this, 'add_tiebreaker' ] );
	}

	/**
	 * Sort ties by ID, in the sort's own direction.
	 *
	 * @param array<string, mixed> $args The media route's query arguments.
	 * @return array<string, mixed>
	 */
	public function add_tiebreaker( $args ) {
		if ( ! is_array( $args ) ) {
			return $args;
		}

		$orderby = $args['orderby'] ?? 'date';

		// An array is someone else's deliberate order, and a string of several columns is too.
		if ( ! is_string( $orderby ) || '' === $orderby || str_contains( $orderby, ' ' ) || in_array( $orderby, self::LEFT_ALONE, true ) ) {
			return $args;
		}

		$order = 'ASC' === strtoupper( (string) ( $args['order'] ?? 'DESC' ) ) ? 'ASC' : 'DESC';

		$args['orderby'] = [
			$orderby => $order,
			'ID'     => $order,
		];

		return $args;
	}
}
