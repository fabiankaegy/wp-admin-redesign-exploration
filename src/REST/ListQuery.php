<?php
/**
 * A list view as `WP_Query` arguments, and a post as a list row.
 *
 * @package AdminRedesign\REST
 */

namespace AdminRedesign\REST;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Constants;
use AdminRedesign\Filters;
use AdminRedesign\Providers\MetaProvider;
use WP_Post;
use WP_REST_Request;
use WP_User;

/**
 * The query vocabulary of a post list, shared by `CoreListBridge`.
 *
 * A list request names its filters after its fields: `status`/`statusExclude`,
 * `author`/`authorExclude`, `dateBefore`/`dateAfter`, and whatever each provider reads on
 * `Filters::QUERY_ARGS` (`category`, `meta_*`, `dateMonth`, `visibility`, `parentFamily`…).
 * `args()` turns that into `WP_Query` arguments; the providers add their part through the filter.
 */
final class ListQuery {

	/**
	 * Query keys the list sets on every request. A query with no other key is the unfiltered list.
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
	 * Sorts by field id, to `WP_Query`'s `orderby`. Meta sorts are added by `MetaProvider`.
	 *
	 * @var array<string, string>
	 */
	private const ORDERBY = [
		'date'       => 'date',
		'modified'   => 'modified',
		'title'      => 'title',
		'author'     => 'author',
		'slug'       => 'name',
		'id'         => 'ID',
		// The classic pages table's order, and the one the tree is drawn in.
		'menu_order' => 'menu_order title',
	];

	/**
	 * The `WP_Query` arguments for a list request, after every provider has added its filters.
	 *
	 * @param WP_REST_Request $request   The list request, in the vocabulary above.
	 * @param string          $post_type The list's post type.
	 *
	 * @return array<string, mixed>
	 */
	public static function args( WP_REST_Request $request, string $post_type ): array {
		$per_page = max( 1, min( Constants::PER_PAGE_MAX, (int) $request->get_param( 'perPage' ) ) );
		$page     = max( 1, (int) $request->get_param( 'page' ) );
		$search   = sanitize_text_field( (string) $request->get_param( 'search' ) );

		$order = strtoupper( (string) $request->get_param( 'order' ) );
		$order = in_array( $order, [ 'ASC', 'DESC' ], true ) ? $order : 'DESC';

		$orderby = self::ORDERBY[ (string) $request->get_param( 'orderby' ) ] ?? 'date';

		if ( ! ListScreen::allows_sort( $post_type, $orderby ) ) {
			$orderby = 'date';
		}

		$args = [
			'post_type'              => $post_type,
			'post_status'            => self::statuses( $request ),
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
			$args['s'] = $search;
		}

		$authors = self::ids( $request->get_param( 'author' ) );
		if ( ! empty( $authors ) ) {
			$args['author__in'] = $authors;
		}

		$excluded_authors = self::ids( $request->get_param( 'authorExclude' ) );
		if ( ! empty( $excluded_authors ) ) {
			$args['author__not_in'] = $excluded_authors;
		}

		// Core's `date` field filters with `before` and `after`.
		$date_query = array_filter(
			[
				'before' => self::date( $request->get_param( 'dateBefore' ) ),
				'after'  => self::date( $request->get_param( 'dateAfter' ) ),
			]
		);
		if ( ! empty( $date_query ) ) {
			$args['date_query'] = [ array_merge( $date_query, [ 'inclusive' => true ] ) ];
		}

		/**
		 * Filters the `WP_Query` arguments of a list request. Each provider adds its filters here.
		 *
		 * @param array           $args      Query arguments.
		 * @param WP_REST_Request $request   The list request.
		 * @param string          $post_type The list's post type.
		 */
		$filtered = apply_filters( Filters::QUERY_ARGS, $args, $request, $post_type );
		$args     = is_array( $filtered ) ? $filtered : $args;

		/*
		 * Ties on the date (an import, a batch publish) would otherwise page unpredictably. Applied
		 * after the providers, which compare `orderby` as a string.
		 */
		if ( 'date' === ( $args['orderby'] ?? '' ) ) {
			$args['orderby'] = [
				'date' => $args['order'] ?? $order,
				'ID'   => $args['order'] ?? $order,
			];
		}

		return $args;
	}

	/**
	 * Whether a query is the unfiltered list.
	 *
	 * @param array<string, mixed> $args Query arguments.
	 *
	 * @return bool
	 */
	public static function is_unfiltered( array $args ): bool {
		return empty( array_diff( array_keys( $args ), self::SHELL_KEYS ) );
	}

	/**
	 * A post as a list row: what the list shows that a core REST record does not carry.
	 *
	 * @param WP_Post $post      The post.
	 * @param string  $post_type The list's post type.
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
			'previewUrl'    => (string) get_preview_post_link( $post ),
			'featuredImage' => self::featured_image( $post, $post_type ),
		];

		/**
		 * Filters a list row. Providers add the values their fields read.
		 *
		 * @param array   $row       Row.
		 * @param WP_Post $post      Post.
		 * @param string  $post_type The list's post type.
		 */
		$filtered = apply_filters( Filters::SHAPE_ROW, $row, $post, $post_type );

		return is_array( $filtered ) ? $filtered : $row;
	}

	/**
	 * Strip a DataViews field id to the characters an id may contain, preserving case.
	 *
	 * @param mixed $value Raw field id.
	 *
	 * @return string
	 */
	public static function sanitize_field_id( $value ): string {
		return (string) preg_replace( '/[^A-Za-z0-9_\-]/', '', (string) $value );
	}

	/**
	 * The statuses a request lists: the asked-for ones (or the defaults), minus the excluded ones.
	 *
	 * @param WP_REST_Request $request The list request.
	 *
	 * @return string[]
	 */
	private static function statuses( WP_REST_Request $request ): array {
		$known    = array_column( ListScreen::get_status_elements(), 'value' );
		$statuses = self::known( $request->get_param( 'status' ), $known );

		if ( empty( $statuses ) ) {
			$statuses = ListScreen::get_default_statuses();
		}

		$excluded = self::known( $request->get_param( 'statusExclude' ), $known );

		if ( empty( $excluded ) ) {
			return $statuses;
		}

		$statuses = array_values( array_diff( $statuses, $excluded ) );

		// Excluding everything lists nothing, not everything.
		return ! empty( $statuses ) ? $statuses : [ 'admin_redesign_no_such_status' ];
	}

	/**
	 * The values of a list param that are in a known set.
	 *
	 * @param mixed    $raw   Param value.
	 * @param string[] $known Known values.
	 *
	 * @return string[]
	 */
	private static function known( $raw, array $known ): array {
		if ( is_string( $raw ) ) {
			$raw = explode( ',', $raw );
		}

		if ( ! is_array( $raw ) ) {
			return [];
		}

		return array_values( array_intersect( array_map( 'sanitize_key', array_filter( $raw, 'is_string' ) ), $known ) );
	}

	/**
	 * Positive integer ids from a list param.
	 *
	 * @param mixed $raw Param value: an array, or a comma-separated string.
	 *
	 * @return int[]
	 */
	private static function ids( $raw ): array {
		if ( is_string( $raw ) || is_int( $raw ) ) {
			$raw = explode( ',', (string) $raw );
		}

		return is_array( $raw ) ? array_values( array_filter( array_map( 'absint', $raw ) ) ) : [];
	}

	/**
	 * A date filter value as a `date_query` bound, or null.
	 *
	 * @param mixed $raw Param value.
	 *
	 * @return string|null
	 */
	private static function date( $raw ): ?string {
		if ( ! is_string( $raw ) || '' === $raw || false === strtotime( $raw ) ) {
			return null;
		}

		return $raw;
	}

	/**
	 * The shortest edge, in pixels, a featured image needs to fill a grid card without upscaling.
	 *
	 * Cards are square-ish and about 250px wide, drawn with `object-fit: cover`, so it is the
	 * SHORT edge that gets stretched — and 2x that covers high-density screens.
	 *
	 * @var int
	 */
	private const CARD_IMAGE_MIN_EDGE = 500;

	/**
	 * The row's featured image URL, when the post type supports one.
	 *
	 * Not a fixed size name: `medium` fits the image INSIDE 300x300, so a panorama comes back
	 * 300x30 and a tall infographic 40x300, and a cover-fit card stretches that short edge six to
	 * eight times. This picks the smallest generated size whose short edge fills the card, and the
	 * original when none does.
	 *
	 * @param WP_Post $post      The post.
	 * @param string  $post_type The list's post type.
	 *
	 * @return string|null
	 */
	private static function featured_image( WP_Post $post, string $post_type ): ?string {
		if ( ! post_type_supports( $post_type, 'thumbnail' ) ) {
			return null;
		}

		$attachment_id = (int) get_post_thumbnail_id( $post );

		if ( ! $attachment_id ) {
			return null;
		}

		$metadata = wp_get_attachment_metadata( $attachment_id );
		$best     = 'full';
		$best_px  = PHP_INT_MAX;

		foreach ( (array) ( $metadata['sizes'] ?? [] ) as $name => $size ) {
			$width  = (int) ( $size['width'] ?? 0 );
			$height = (int) ( $size['height'] ?? 0 );

			if ( min( $width, $height ) >= self::CARD_IMAGE_MIN_EDGE && $width * $height < $best_px ) {
				$best    = (string) $name;
				$best_px = $width * $height;
			}
		}

		$url = wp_get_attachment_image_url( $attachment_id, $best );

		return is_string( $url ) && '' !== $url ? $url : null;
	}
}
