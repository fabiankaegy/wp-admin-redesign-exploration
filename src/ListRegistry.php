<?php
/**
 * Registry of the post types that have a DataViews list screen.
 *
 * A plain class, deliberately not a module: it holds state and answers questions, it hooks
 * nothing. `Lists` owns the one instance the plugin uses, and everything else reads it
 * through `Lists::registry()`.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use WP_Post_Type;

/**
 * Holds list configs keyed by post type.
 *
 * @package AdminRedesign
 */
class ListRegistry {

	/**
	 * Registered configs, keyed by post type.
	 *
	 * @var array<string, array<string, mixed>>
	 */
	private array $lists = [];

	/**
	 * Register (or replace) the list config for one post type.
	 *
	 * Only `postType` is required; every other key has a default, and the two keys that
	 * identify the list — the post type and the page slug — are re-applied after the merge
	 * so a caller cannot smuggle an unsanitized value past the defaults.
	 *
	 * A config for a post type that does not exist is still stored: post types register on
	 * `init` at whatever priority they like, and refusing an unknown one here would make
	 * registration order load-order-sensitive. The screens and the REST controller resolve
	 * the post type object at request time, where it either exists or the list is skipped.
	 *
	 * @param array<string, mixed> $config List config.
	 *
	 * @return void
	 */
	public function register( array $config ): void {
		$post_type = isset( $config['postType'] ) ? sanitize_key( (string) $config['postType'] ) : '';

		if ( '' === $post_type ) {
			return;
		}

		$page_slug = isset( $config['pageSlug'] ) ? sanitize_key( (string) $config['pageSlug'] ) : '';

		if ( '' === $page_slug ) {
			$page_slug = Constants::PAGE_SLUG_PREFIX . $post_type;
		}

		$this->lists[ $post_type ] = array_merge(
			[
				'menuTitle'            => self::derive_menu_title( $post_type ),
				'pageTitle'            => self::derive_page_title( $post_type ),
				'restPath'             => Constants::DEFAULT_REST_PATH,
				'hideDefaultNewButton' => false,
				'menuParent'           => null,
				'newUrl'               => null,
			],
			$config,
			[
				'postType' => $post_type,
				'pageSlug' => $page_slug,
			]
		);

		/*
		 * The support flag is the public "this post type has a DataViews list" probe, so it
		 * is added here rather than in the caller: every registration path gets it, including
		 * the ones that come in through the action hook.
		 */
		add_post_type_support( $post_type, Constants::POST_TYPE_SUPPORT );
	}

	/**
	 * The config for one post type, or null when it has no list.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, mixed>|null
	 */
	public function get( string $post_type ): ?array {
		return $this->lists[ sanitize_key( $post_type ) ] ?? null;
	}

	/**
	 * Every registered config, including the ones a site has switched off.
	 *
	 * The settings screen enumerates this: a post type whose toggle is off must still be
	 * listed, or there would be no way to switch it back on.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public function all(): array {
		return $this->lists;
	}

	/**
	 * Every config whose post type is switched on for this site.
	 *
	 * This is the list the admin screens and the menu rewriting iterate — `all()` is for
	 * the settings screen only.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public function enabled(): array {
		return array_filter(
			$this->lists,
			static function ( array $config ): bool {
				return Settings::is_enabled( (string) $config['postType'] );
			}
		);
	}

	/**
	 * The config whose admin page slug matches, or null.
	 *
	 * Used by the menu-highlighting filters, which only know the `page` query arg.
	 *
	 * @param string $page_slug Admin page slug.
	 *
	 * @return array<string, mixed>|null
	 */
	public function get_by_page_slug( string $page_slug ): ?array {
		$page_slug = sanitize_key( $page_slug );

		if ( '' === $page_slug ) {
			return null;
		}

		foreach ( $this->lists as $config ) {
			if ( ( $config['pageSlug'] ?? '' ) === $page_slug ) {
				return $config;
			}
		}

		return null;
	}

	/**
	 * Default menu title: the post type's own "All Items" label.
	 *
	 * The DataViews page replaces the native "All X" submenu item, so it inherits that
	 * item's wording rather than inventing a second name for the same destination.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	private static function derive_menu_title( string $post_type ): string {
		$post_type_object = get_post_type_object( $post_type );

		if ( $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->labels->all_items ) ) {
			return (string) $post_type_object->labels->all_items;
		}

		return $post_type;
	}

	/**
	 * Default page title: the post type's plural name.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	private static function derive_page_title( string $post_type ): string {
		$post_type_object = get_post_type_object( $post_type );

		if ( $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->labels->name ) ) {
			return (string) $post_type_object->labels->name;
		}

		return $post_type;
	}
}
