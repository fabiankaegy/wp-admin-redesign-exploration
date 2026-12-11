<?php
/**
 * Registry of the taxonomies that have a DataViews term screen.
 *
 * A plain class, deliberately not a module: it holds state and answers questions, it hooks
 * nothing. `TermLists` owns the one instance the plugin uses, and everything else reads it through
 * `TermLists::registry()`.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use WP_Taxonomy;

/**
 * Holds term-list configs keyed by taxonomy.
 *
 * @package AdminRedesign
 */
class TermListRegistry {

	/**
	 * Registered configs, keyed by taxonomy.
	 *
	 * @var array<string, array<string, mixed>>
	 */
	private array $lists = [];

	/**
	 * Register (or replace) the term-screen config for one taxonomy.
	 *
	 * Only `taxonomy` is required; every other key has a default, and the two keys that identify
	 * the screen — the taxonomy and the page slug — are re-applied after the merge so a caller
	 * cannot smuggle an unsanitized value past the defaults.
	 *
	 * A config for a taxonomy that does not exist is still stored: taxonomies register on `init` at
	 * whatever priority they like, and refusing an unknown one here would make registration order
	 * load-order-sensitive. The screens and the REST controller resolve the taxonomy at request
	 * time, where it either exists or the screen is skipped.
	 *
	 * @param array<string, mixed> $config Term-list config.
	 *
	 * @return void
	 */
	public function register( array $config ): void {
		$taxonomy = isset( $config['taxonomy'] ) ? sanitize_key( (string) $config['taxonomy'] ) : '';

		if ( '' === $taxonomy ) {
			return;
		}

		$page_slug = isset( $config['pageSlug'] ) ? sanitize_key( (string) $config['pageSlug'] ) : '';

		if ( '' === $page_slug ) {
			$page_slug = Constants::TERMS_PAGE_SLUG_PREFIX . $taxonomy;
		}

		$menu_parents = isset( $config['menuParents'] ) && is_array( $config['menuParents'] )
			? array_values( array_unique( array_filter( array_map( 'strval', $config['menuParents'] ) ) ) )
			: [];

		$this->lists[ $taxonomy ] = array_merge(
			[
				'menuTitle'            => self::derive_menu_title( $taxonomy ),
				'pageTitle'            => self::derive_page_title( $taxonomy ),
				'restPath'             => Constants::DEFAULT_TERMS_REST_PATH,
				'hideDefaultNewButton' => false,
				'newUrl'               => null,
			],
			$config,
			[
				'taxonomy'    => $taxonomy,
				'pageSlug'    => $page_slug,
				'menuParents' => $menu_parents,
			]
		);
	}

	/**
	 * The config for one taxonomy, or null when it has no term screen.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>|null
	 */
	public function get( string $taxonomy ): ?array {
		return $this->lists[ sanitize_key( $taxonomy ) ] ?? null;
	}

	/**
	 * Every registered config, including the ones a site has switched off.
	 *
	 * The settings screen enumerates this: a taxonomy whose toggle is off must still be listed, or
	 * there would be no way to switch it back on.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public function all(): array {
		return $this->lists;
	}

	/**
	 * Every config whose taxonomy is switched on for this site.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public function enabled(): array {
		return array_filter(
			$this->lists,
			static function ( array $config ): bool {
				return Settings::is_enabled( Settings::taxonomy_key( (string) $config['taxonomy'] ) );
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
	 * Default menu title: the taxonomy's own menu label.
	 *
	 * The DataViews page replaces the native term item, so it inherits that item's wording rather
	 * than inventing a second name for the same destination — `menu_name`, which is exactly what
	 * `wp-admin/menu.php` puts there.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	private static function derive_menu_title( string $taxonomy ): string {
		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->labels->menu_name ) ) {
			return (string) $taxonomy_object->labels->menu_name;
		}

		return $taxonomy;
	}

	/**
	 * Default page title: the taxonomy's plural name.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	private static function derive_page_title( string $taxonomy ): string {
		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->labels->name ) ) {
			return (string) $taxonomy_object->labels->name;
		}

		return $taxonomy;
	}
}
