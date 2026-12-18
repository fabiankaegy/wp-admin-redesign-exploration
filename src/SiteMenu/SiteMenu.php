<?php
/**
 * The site menu: one menu per site, stored as a tree in an option.
 *
 * It replaces the `wp_navigation` record a Navigation block points at. There is exactly one, so
 * nothing references it and there is nothing to select, convert or fall back to. The Site
 * structure screen edits it and the Site Menu block shows it.
 *
 * An item is one of four things:
 *
 * - `page`: a Page post, by `id`. Its label and URL are always the page's own.
 * - `dynamic`: a page that is not a Page post, by `key` (`front`, `archive:<post type>`,
 *   `term:<taxonomy>:<term id>`). Its label and URL come from WordPress too.
 * - `link`: a custom URL with a `label`.
 * - `folder`: a `label` that only holds a submenu.
 *
 * Only the structure is stored. Everything shown (labels of pages, URLs, kinds) is resolved on
 * read by `SiteStructure`, so renaming a page or changing permalinks never leaves the menu stale.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

/**
 * SiteMenu.
 *
 * @package AdminRedesign\SiteMenu
 */
class SiteMenu {

	/**
	 * Option the tree is stored in.
	 *
	 * @var string
	 */
	public const OPTION = 'admin_redesign_site_menu';

	/**
	 * How deep the menu may nest. Deeper items are lifted to this level on save.
	 *
	 * @var int
	 */
	public const MAX_DEPTH = 4;

	/**
	 * Item types.
	 *
	 * @var string[]
	 */
	public const TYPES = [ 'page', 'dynamic', 'link', 'folder' ];

	/**
	 * The stored tree, or a first one derived from what the site shows today.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function get(): array {
		$stored = get_option( self::OPTION, null );

		if ( is_array( $stored ) ) {
			return self::sanitize( $stored );
		}

		return self::seed();
	}

	/**
	 * Whether the tree has ever been saved.
	 *
	 * @return bool
	 */
	public static function is_stored(): bool {
		return is_array( get_option( self::OPTION, null ) );
	}

	/**
	 * Save a tree.
	 *
	 * @param array<int, mixed> $items Tree from the client.
	 *
	 * @return array<int, array<string, mixed>> The tree as stored.
	 */
	public static function save( array $items ): array {
		$items = self::sanitize( $items );
		update_option( self::OPTION, $items, false );

		return $items;
	}

	/**
	 * Keep only well-formed items, each page and dynamic page at most once.
	 *
	 * @param array<int, mixed> $items Untrusted tree.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function sanitize( array $items ): array {
		$seen = [];

		return self::sanitize_level( $items, 1, $seen );
	}

	/**
	 * One level of `sanitize()`.
	 *
	 * @param array<int, mixed>   $items Items at this level.
	 * @param int                 $depth Depth of this level, from 1.
	 * @param array<string, bool> $seen  Pages and dynamic pages already placed.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function sanitize_level( array $items, int $depth, array &$seen ): array {
		$clean = [];

		foreach ( $items as $item ) {
			if ( ! is_array( $item ) || ! in_array( $item['type'] ?? '', self::TYPES, true ) ) {
				continue;
			}

			$node = [
				'uid'  => self::uid( $item['uid'] ?? '' ),
				'type' => (string) $item['type'],
			];

			switch ( $node['type'] ) {
				case 'page':
					$node['id'] = absint( $item['id'] ?? 0 );
					$identity   = 'page:' . $node['id'];
					if ( ! $node['id'] || isset( $seen[ $identity ] ) || 'page' !== get_post_type( $node['id'] ) ) {
						continue 2;
					}
					$seen[ $identity ] = true;
					break;

				case 'dynamic':
					$node['key'] = self::sanitize_dynamic_key( (string) ( $item['key'] ?? '' ) );
					$identity    = 'dynamic:' . $node['key'];
					if ( '' === $node['key'] || isset( $seen[ $identity ] ) ) {
						continue 2;
					}
					$seen[ $identity ] = true;
					break;

				case 'link':
					$node['label'] = sanitize_text_field( (string) ( $item['label'] ?? '' ) );
					$node['url']   = esc_url_raw( (string) ( $item['url'] ?? '' ) );
					if ( '' === $node['url'] ) {
						continue 2;
					}
					break;

				case 'folder':
					$node['label'] = sanitize_text_field( (string) ( $item['label'] ?? '' ) );
					if ( '' === $node['label'] ) {
						continue 2;
					}
					break;
			}

			$children = is_array( $item['children'] ?? null ) ? $item['children'] : [];
			$children = self::sanitize_level( $children, $depth + 1, $seen );

			if ( $depth >= self::MAX_DEPTH ) {
				// Too deep to nest further: the children follow it as siblings.
				$node['children'] = [];
				$clean[]          = $node;
				array_push( $clean, ...$children );
				continue;
			}

			$node['children'] = $children;
			$clean[]          = $node;
		}

		return $clean;
	}

	/**
	 * A dynamic page key, or '' when it names nothing this site has.
	 *
	 * System pages (search, 404) are never valid here: they cannot be in the menu.
	 *
	 * @param string $key Untrusted key.
	 *
	 * @return string
	 */
	public static function sanitize_dynamic_key( string $key ): string {
		if ( 'front' === $key ) {
			return $key;
		}

		if ( preg_match( '/^archive:([a-z0-9_\-]+)$/', $key, $match ) ) {
			$type = get_post_type_object( $match[1] );
			return $type && ( $type->has_archive || 'post' === $type->name ) ? $key : '';
		}

		if ( preg_match( '/^term:([a-z0-9_\-]+):(\d+)$/', $key, $match ) ) {
			$term = get_term( (int) $match[2], $match[1] );
			return $term instanceof \WP_Term ? $key : '';
		}

		return '';
	}

	/**
	 * A client key for an item, kept when it is already one.
	 *
	 * @param mixed $uid Untrusted key.
	 *
	 * @return string
	 */
	private static function uid( $uid ): string {
		$uid = is_string( $uid ) ? preg_replace( '/[^a-zA-Z0-9\-]/', '', $uid ) : '';

		return '' !== $uid && strlen( $uid ) <= 64 ? $uid : wp_generate_uuid4();
	}

	/**
	 * A first tree for a site that never saved one.
	 *
	 * The most recently edited Navigation menu, when there is one, since that is what the site's
	 * Navigation block most likely shows. Otherwise what a Navigation block with no menu falls
	 * back to: the homepage and the top-level pages, in page order.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function seed(): array {
		$menus = get_posts(
			[
				'post_type'      => 'wp_navigation',
				'post_status'    => 'publish',
				'posts_per_page' => 1,
				'orderby'        => 'modified',
				'order'          => 'DESC',
			]
		);

		if ( ! empty( $menus ) ) {
			$items = self::from_navigation_blocks( parse_blocks( (string) $menus[0]->post_content ) );

			if ( ! empty( $items ) ) {
				return self::sanitize( $items );
			}
		}

		$items = [
			[
				'type' => 'dynamic',
				'key'  => 'front',
			],
		];

		$pages = get_pages(
			[
				'parent'      => 0,
				'sort_column' => 'menu_order,post_title',
				'post_status' => 'publish',
				'exclude'     => array_filter( [ (int) get_option( 'page_on_front' ) ] ),
			]
		);

		foreach ( array_slice( $pages, 0, 8 ) as $page ) {
			$items[] = [
				'type' => 'page',
				'id'   => $page->ID,
			];
		}

		return self::sanitize( $items );
	}

	/**
	 * Published pages under a parent as menu items, nested the way a Page List block nests them.
	 *
	 * @param int $parent Parent page.
	 * @param int $depth  Depth of this level, from 1.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function page_tree( int $parent, int $depth = 1 ): array {
		$items = [];

		foreach ( get_pages( [ 'parent' => $parent, 'sort_column' => 'menu_order,post_title' ] ) as $page ) {
			$items[] = [
				'type'     => 'page',
				'id'       => $page->ID,
				'children' => $depth < self::MAX_DEPTH ? self::page_tree( $page->ID, $depth + 1 ) : [],
			];
		}

		return $items;
	}

	/**
	 * Menu items from a Navigation menu's blocks.
	 *
	 * @param array<int, array<string, mixed>> $blocks Parsed blocks.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function from_navigation_blocks( array $blocks ): array {
		$items = [];

		foreach ( $blocks as $block ) {
			$name     = (string) ( $block['blockName'] ?? '' );
			$attrs    = (array) ( $block['attrs'] ?? [] );
			$children = self::from_navigation_blocks( (array) ( $block['innerBlocks'] ?? [] ) );

			if ( 'core/page-list' === $name ) {
				array_push( $items, ...self::page_tree( 0 ) );
				continue;
			}

			if ( 'core/home-link' === $name ) {
				$items[] = [
					'type' => 'dynamic',
					'key'  => 'front',
				];
				continue;
			}

			if ( ! in_array( $name, [ 'core/navigation-link', 'core/navigation-submenu' ], true ) ) {
				continue;
			}

			$label = wp_strip_all_tags( (string) ( $attrs['label'] ?? '' ) );
			$kind  = (string) ( $attrs['kind'] ?? '' );
			$id    = absint( $attrs['id'] ?? 0 );
			$type  = (string) ( $attrs['type'] ?? '' );

			if ( 'post-type' === $kind && 'page' === $type && $id ) {
				$item = [
					'type' => 'page',
					'id'   => $id,
				];
			} elseif ( 'taxonomy' === $kind && $id ) {
				$taxonomy = 'tag' === $type ? 'post_tag' : $type;
				$item     = [
					'type' => 'dynamic',
					'key'  => 'term:' . $taxonomy . ':' . $id,
				];
			} elseif ( ! empty( $attrs['url'] ) ) {
				$item = [
					'type'  => 'link',
					'label' => $label,
					'url'   => (string) $attrs['url'],
				];
			} else {
				$item = [
					'type'  => 'folder',
					'label' => '' !== $label ? $label : __( 'Folder', 'admin-redesign-exploration' ),
				];
			}

			$item['children'] = $children;
			$items[]          = $item;
		}

		return $items;
	}
}
