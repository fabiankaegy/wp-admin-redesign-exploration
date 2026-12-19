<?php
/**
 * The site's structure, as the Site structure screen shows it.
 *
 * Three sections: the site menu, the pages and dynamic pages that are not in it, and the system
 * pages (search results, 404) that WordPress shows in response to something a visitor does.
 * Every stored menu item is resolved here into what is shown: its label, kind, URL and where it
 * is edited. Dynamic pages are edited through the template that renders them.
 *
 * @package AdminRedesign\SiteMenu
 */

namespace AdminRedesign\SiteMenu;

use WP_Post;

/**
 * SiteStructure.
 *
 * @package AdminRedesign\SiteMenu
 */
class SiteStructure {

	/**
	 * Page statuses the screen lists. Trashed and auto-draft pages are not part of the site.
	 *
	 * @var string[]
	 */
	private const PAGE_STATUSES = [ 'publish', 'future', 'draft', 'pending', 'private' ];

	/**
	 * Everything the screen shows.
	 *
	 * @return array<string, mixed>
	 */
	public static function get(): array {
		$tree   = SiteMenu::get();
		$placed = [];
		$menu   = self::resolve_level( $tree, $placed );

		return [
			'menu'      => $menu,
			'notInMenu' => self::not_in_menu( $placed ),
			'system'    => self::system_pages(),
			'homepage'  => [
				'showOnFront'  => (string) get_option( 'show_on_front' ),
				'pageOnFront'  => (int) get_option( 'page_on_front' ),
				'pageForPosts' => (int) get_option( 'page_for_posts' ),
			],
			'isStored'  => SiteMenu::is_stored(),
		];
	}

	/**
	 * The menu as the Site Menu block renders it: published pages only, labels and URLs resolved.
	 *
	 * An item that is not shown (a draft page, a deleted term) takes its submenu with it.
	 *
	 * @return array<int, array{label: string, url: string, kind: string, id: int, children: array}>
	 */
	public static function for_render(): array {
		$placed = [];

		return self::prune_for_render( self::resolve_level( SiteMenu::get(), $placed ) );
	}

	/**
	 * Drop what a visitor cannot open, and keep only what rendering needs.
	 *
	 * @param array<int, array<string, mixed>> $items Resolved items.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function prune_for_render( array $items ): array {
		$out = [];

		foreach ( $items as $item ) {
			if ( empty( $item['exists'] ) || ( 'page' === $item['type'] && 'publish' !== $item['status'] ) ) {
				continue;
			}

			$children = self::prune_for_render( (array) $item['children'] );

			// A folder with nothing in it leads nowhere.
			if ( 'folder' === $item['type'] && empty( $children ) ) {
				continue;
			}

			$out[] = [
				'label'    => (string) $item['label'],
				'url'      => 'folder' === $item['type'] ? '' : (string) $item['url'],
				'kind'     => (string) $item['kind'],
				'id'       => (int) ( $item['id'] ?? 0 ),
				'children' => $children,
			];
		}

		return $out;
	}

	/**
	 * Resolve one level of stored items.
	 *
	 * @param array<int, array<string, mixed>> $items  Stored items.
	 * @param array<string, bool>              $placed Identities placed so far.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function resolve_level( array $items, array &$placed ): array {
		$resolved = [];

		foreach ( $items as $item ) {
			$node = self::resolve( $item );

			if ( null === $node ) {
				// What it pointed at is gone (a trashed page): its submenu takes its place.
				array_push( $resolved, ...self::resolve_level( (array) ( $item['children'] ?? [] ), $placed ) );
				continue;
			}

			if ( isset( $node['identity'] ) ) {
				// The homepage can be stored as `front` or as its page: it is still one row.
				if ( isset( $placed[ $node['identity'] ] ) ) {
					continue;
				}
				$placed[ $node['identity'] ] = true;
			}

			$node['children'] = self::resolve_level( (array) ( $item['children'] ?? [] ), $placed );
			$resolved[]       = $node;
		}

		return $resolved;
	}

	/**
	 * Resolve one stored item, or null when what it points at is gone.
	 *
	 * @param array<string, mixed> $item Stored item.
	 *
	 * @return array<string, mixed>|null
	 */
	public static function resolve( array $item ): ?array {
		$base = [
			'uid'      => (string) ( $item['uid'] ?? wp_generate_uuid4() ),
			'type'     => (string) $item['type'],
			'children' => [],
			'exists'   => true,
		];

		switch ( $item['type'] ) {
			case 'page':
				$post = get_post( (int) $item['id'] );
				if ( ! $post instanceof WP_Post || ! in_array( $post->post_status, self::PAGE_STATUSES, true ) ) {
					return null;
				}
				return array_merge( $base, self::page_fields( $post ) );

			case 'dynamic':
				$fields = self::dynamic_fields( (string) $item['key'] );
				return null === $fields ? null : array_merge( $base, $fields );

			case 'link':
				return array_merge(
					$base,
					[
						'label'     => (string) ( $item['label'] ?? '' ),
						'url'       => (string) $item['url'],
						'kind'      => 'link',
						'kindLabel' => __( 'Link', 'admin-redesign-exploration' ),
					]
				);

			case 'folder':
				return array_merge(
					$base,
					[
						'label'     => (string) $item['label'],
						'url'       => '',
						'kind'      => 'folder',
						'kindLabel' => __( 'Folder', 'admin-redesign-exploration' ),
					]
				);
		}

		return null;
	}

	/**
	 * What a Page post shows as.
	 *
	 * The static homepage is a page, but it is the Homepage row. The posts page is a page too, but
	 * WordPress ignores its content and renders it with the posts template, so it is edited there.
	 *
	 * @param WP_Post $post Page.
	 *
	 * @return array<string, mixed>
	 */
	private static function page_fields( WP_Post $post ): array {
		$is_front = 'page' === get_option( 'show_on_front' ) && (int) get_option( 'page_on_front' ) === $post->ID;
		$is_posts = (int) get_option( 'page_for_posts' ) === $post->ID;
		$kind     = $is_front ? 'homepage' : ( $is_posts ? 'posts-page' : 'page' );
		$labels   = [
			'homepage'   => __( 'Homepage', 'admin-redesign-exploration' ),
			'posts-page' => __( 'Posts page', 'admin-redesign-exploration' ),
			'page'       => __( 'Page', 'admin-redesign-exploration' ),
		];
		$template = $is_posts ? self::template_edit_url( [ 'home', 'index' ] ) : '';
		$status   = get_post_status_object( $post->post_status );

		return [
			'id'          => $post->ID,
			'identity'    => $is_front ? 'dynamic:front' : 'page:' . $post->ID,
			'label'       => '' !== $post->post_title ? $post->post_title : __( '(no title)', 'admin-redesign-exploration' ),
			'url'         => (string) get_permalink( $post ),
			'previewUrl'  => 'publish' === $post->post_status ? (string) get_permalink( $post ) : (string) get_preview_post_link( $post ),
			'path'        => '/' . get_page_uri( $post ) . '/',
			'kind'        => $kind,
			'kindLabel'   => $labels[ $kind ],
			'status'      => $post->post_status,
			'statusLabel' => 'publish' === $post->post_status || ! $status ? '' : (string) $status->label,
			'parent'      => (int) $post->post_parent,
			'editUrl'     => $is_posts && $template ? $template : (string) get_edit_post_link( $post, 'raw' ),
			'templateUrl' => $template,
			'canEdit'     => current_user_can( 'edit_post', $post->ID ),
			'canDelete'   => current_user_can( 'delete_post', $post->ID ),
		];
	}

	/**
	 * What a dynamic page shows as, or null when it no longer exists.
	 *
	 * @param string $key Dynamic page key.
	 *
	 * @return array<string, mixed>|null
	 */
	private static function dynamic_fields( string $key ): ?array {
		if ( 'front' === $key ) {
			$front = (int) get_option( 'page_on_front' );

			if ( 'page' === get_option( 'show_on_front' ) && $front && get_post( $front ) instanceof WP_Post ) {
				return array_merge( self::page_fields( get_post( $front ) ), [ 'key' => 'front' ] );
			}

			$template = self::template_edit_url( [ 'front-page', 'home', 'index' ] );

			return [
				'key'         => 'front',
				'identity'    => 'dynamic:front',
				'label'       => __( 'Home', 'admin-redesign-exploration' ),
				'url'         => home_url( '/' ),
				'kind'        => 'homepage',
				'kindLabel'   => __( 'Homepage', 'admin-redesign-exploration' ),
				'editUrl'     => $template,
				'templateUrl' => $template,
				'canEdit'     => '' !== $template,
			];
		}

		if ( preg_match( '/^archive:(.+)$/', $key, $match ) ) {
			$type = get_post_type_object( $match[1] );
			if ( ! $type ) {
				return null;
			}

			// WooCommerce's shop is a page; everything else with an archive is a post type archive.
			$is_products = 'product' === $type->name;
			$template    = self::template_edit_url( [ 'archive-' . $type->name, 'archive', 'index' ] );

			return [
				'key'         => $key,
				'identity'    => 'dynamic:' . $key,
				'label'       => (string) $type->labels->name,
				'url'         => (string) get_post_type_archive_link( $type->name ),
				'kind'        => $is_products ? 'products-archive' : 'archive',
				'kindLabel'   => $is_products ? __( 'Products archive', 'admin-redesign-exploration' ) : __( 'Post type archive', 'admin-redesign-exploration' ),
				'editUrl'     => $template,
				'templateUrl' => $template,
				'canEdit'     => '' !== $template,
			];
		}

		if ( preg_match( '/^term:([^:]+):(\d+)$/', $key, $match ) ) {
			$term = get_term( (int) $match[2], $match[1] );
			if ( ! $term instanceof \WP_Term ) {
				return null;
			}

			$link = get_term_link( $term );

			if ( 'category' === $term->taxonomy ) {
				$kind       = 'category';
				$kind_label = __( 'Category', 'admin-redesign-exploration' );
				$candidates = [ 'category-' . $term->slug, 'category-' . $term->term_id, 'category', 'archive', 'index' ];
			} elseif ( 'post_tag' === $term->taxonomy ) {
				$kind       = 'tag';
				$kind_label = __( 'Tag', 'admin-redesign-exploration' );
				$candidates = [ 'tag-' . $term->slug, 'tag-' . $term->term_id, 'tag', 'archive', 'index' ];
			} else {
				$taxonomy   = get_taxonomy( $term->taxonomy );
				$kind       = 'term';
				$kind_label = $taxonomy ? (string) $taxonomy->labels->singular_name : __( 'Term', 'admin-redesign-exploration' );
				$candidates = [ 'taxonomy-' . $term->taxonomy . '-' . $term->slug, 'taxonomy-' . $term->taxonomy, 'taxonomy', 'archive', 'index' ];
			}

			$template = self::template_edit_url( $candidates );

			return [
				'key'         => $key,
				'identity'    => 'dynamic:' . $key,
				'label'       => $term->name,
				'url'         => is_wp_error( $link ) ? '' : $link,
				'kind'        => $kind,
				'kindLabel'   => $kind_label,
				'editUrl'     => $template,
				'templateUrl' => $template,
				'canEdit'     => '' !== $template,
			];
		}

		return null;
	}

	/**
	 * Published pages and dynamic pages that are not in the menu, as a flat list.
	 *
	 * Categories and tags are listed only while they are in the menu: a site can have thousands.
	 *
	 * @param array<string, bool> $placed Identities in the menu.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function not_in_menu( array $placed ): array {
		$items = [];

		$candidates = [
			[
				'type' => 'dynamic',
				'key'  => 'front',
			],
		];

		foreach ( get_post_types( [ 'public' => true ], 'objects' ) as $type ) {
			if ( $type->has_archive ) {
				$candidates[] = [
					'type' => 'dynamic',
					'key'  => 'archive:' . $type->name,
				];
			}
		}

		$pages = get_posts(
			[
				'post_type'              => 'page',
				'post_status'            => self::PAGE_STATUSES,
				'posts_per_page'         => 500,
				'orderby'                => [
					'menu_order' => 'ASC',
					'title'      => 'ASC',
				],
				'no_found_rows'          => true,
				'update_post_term_cache' => false,
			]
		);

		foreach ( $pages as $page ) {
			$candidates[] = [
				'type' => 'page',
				'id'   => $page->ID,
			];
		}

		foreach ( $candidates as $candidate ) {
			$node = self::resolve( $candidate );

			if ( null === $node || isset( $placed[ $node['identity'] ] ) ) {
				continue;
			}

			$placed[ $node['identity'] ] = true;
			// Stable keys, so a row keeps its focus and hover across a refetch.
			$node['uid'] = str_replace( ':', '-', $node['identity'] );
			$items[]     = $node;
		}

		return $items;
	}

	/**
	 * Search results and the 404 page.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function system_pages(): array {
		$search = self::template_edit_url( [ 'search', 'index' ] );
		$error  = self::template_edit_url( [ '404', 'index' ] );

		return [
			[
				'uid'         => 'system-search',
				'type'        => 'system',
				'key'         => 'search',
				'label'       => __( 'Search results', 'admin-redesign-exploration' ),
				'url'         => add_query_arg( 's', '', home_url( '/' ) ),
				'kind'        => 'system',
				'kindLabel'   => __( 'System', 'admin-redesign-exploration' ),
				'editUrl'     => $search,
				'templateUrl' => $search,
				'canEdit'     => '' !== $search,
				'exists'      => true,
				'children'    => [],
			],
			[
				'uid'         => 'system-404',
				'type'        => 'system',
				'key'         => '404',
				'label'       => __( 'Page not found', 'admin-redesign-exploration' ),
				'url'         => '',
				'previewUrl'  => home_url( '/a-page-that-does-not-exist/' ),
				'kind'        => 'system',
				'kindLabel'   => '404',
				'editUrl'     => $error,
				'templateUrl' => $error,
				'canEdit'     => '' !== $error,
				'exists'      => true,
				'children'    => [],
			],
		];
	}

	/**
	 * Site editor URL of the first template in a hierarchy the active theme has, or ''.
	 *
	 * Only block themes have templates to edit; on a classic theme dynamic pages have no editor.
	 *
	 * @param string[] $slugs Template slugs, most specific first.
	 *
	 * @return string
	 */
	public static function template_edit_url( array $slugs ): string {
		if ( ! wp_is_block_theme() || ! current_user_can( 'edit_theme_options' ) ) {
			return '';
		}

		foreach ( $slugs as $slug ) {
			$id = get_stylesheet() . '//' . $slug;

			if ( get_block_template( $id ) ) {
				return add_query_arg(
					[
						'p'      => '/wp_template/' . rawurlencode( $id ),
						'canvas' => 'edit',
					],
					admin_url( 'site-editor.php' )
				);
			}
		}

		return '';
	}
}
