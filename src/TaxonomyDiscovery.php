<?php
/**
 * Which taxonomies get a DataViews term screen without anyone asking.
 *
 * A plain static class, deliberately not a module: it answers one question about the taxonomies
 * WordPress already knows about and hooks nothing. `TermLists` calls it on `init` priority 20 and
 * feeds the answer to the registry.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use WP_Post_Type;
use WP_Taxonomy;

/**
 * Taxonomy discovery.
 *
 * The same contract `PostTypeDiscovery` works to, one object type over: every taxonomy an editor
 * can already see in wp-admin gets a DataViews term screen, and the registration action still fires
 * afterwards for anything discovery would not have found or would have described differently.
 *
 * @package AdminRedesign
 */
class TaxonomyDiscovery {

	/**
	 * Taxonomies that are excluded no matter how they are registered.
	 *
	 * `link_category` belongs to the Link Manager, which core disabled in 3.5 and only surfaces
	 * again behind the `pre_option_link_manager_enabled` filter. Its terms are listed at
	 * `edit-tags.php?taxonomy=link_category` under a top-level menu that does not exist on a normal
	 * install, and the counts, the row actions and the "view" link on this plugin's screens are all
	 * about POSTS — so a screen for it would be a screen whose every column is wrong.
	 *
	 * An explicit denylist rather than a check on `object_type`, because `link_category` is
	 * registered with no object type at all and so is anything else a plugin registers for its own
	 * non-post objects. Those are caught by `has_menu_parents()` instead; this constant is for the
	 * one core ships.
	 *
	 * @var string[]
	 */
	public const EXCLUDED = [ 'link_category' ];

	/**
	 * Every taxonomy that should get a term screen, in registration order.
	 *
	 * @return string[] Taxonomy slugs.
	 */
	public static function discover(): array {
		$discovered = [];

		foreach ( get_taxonomies( [], 'objects' ) as $taxonomy_object ) {
			if ( ! $taxonomy_object instanceof WP_Taxonomy ) {
				continue;
			}

			if ( ! self::is_eligible( $taxonomy_object ) ) {
				continue;
			}

			$discovered[] = (string) $taxonomy_object->name;
		}

		return $discovered;
	}

	/**
	 * Whether one taxonomy gets a term screen.
	 *
	 * Four conditions, and each one is a promise this plugin's screens depend on:
	 *
	 * - **`show_ui`** — the site has decided editors may manage this taxonomy's terms in wp-admin.
	 *   Without it there is no `edit-tags.php` screen to replace, and adding one would be this
	 *   plugin overruling that decision.
	 * - **`show_in_menu`** — there is a menu item to repoint. A taxonomy with `show_ui` but no menu
	 *   is reached from somewhere else entirely, and `add_submenu_page()` under a parent that is not
	 *   in the menu produces a page that exists at a URL and appears nowhere.
	 * - **`show_in_rest`** — every write on these screens (create, rename, reparent, delete) goes
	 *   through core's own `/wp/v2/{rest_base}` term endpoints. Without REST the list would render
	 *   and then 404 on every write, which is worse than not offering the screen.
	 * - **a menu parent** — see `has_menu_parents()`. A taxonomy attached to no UI-visible post type
	 *   has nowhere to hang.
	 *
	 * @param WP_Taxonomy $taxonomy_object Taxonomy object.
	 *
	 * @return bool
	 */
	public static function is_eligible( WP_Taxonomy $taxonomy_object ): bool {
		$eligible = ! in_array( (string) $taxonomy_object->name, self::EXCLUDED, true )
			&& ! empty( $taxonomy_object->show_ui )
			&& ! empty( $taxonomy_object->show_in_menu )
			&& ! empty( $taxonomy_object->show_in_rest )
			&& ! empty( self::get_menu_parents( $taxonomy_object ) );

		/**
		 * Whether a taxonomy gets a DataViews term screen without being registered by hand.
		 *
		 * The programmatic half of the decision — the other half is the per-taxonomy toggle on the
		 * settings screen, which is where a site turns a discovered screen off for editors to see.
		 * Use this filter when the answer belongs in code: a taxonomy whose screen should never
		 * exist on any environment, or one discovery skipped that should have one.
		 *
		 * ```php
		 * add_filter(
		 *     'admin_redesign_auto_register_taxonomy',
		 *     function ( bool $eligible, WP_Taxonomy $taxonomy_object ): bool {
		 *         return 'wp_pattern_category' === $taxonomy_object->name ? false : $eligible;
		 *     },
		 *     10,
		 *     2
		 * );
		 * ```
		 *
		 * Returning true for a taxonomy with no menu, or no REST support, gets a screen that cannot
		 * be reached or cannot be written to — the checks above are the reason, not a formality.
		 *
		 * @param bool        $eligible        Whether the taxonomy gets a term screen.
		 * @param WP_Taxonomy $taxonomy_object Taxonomy object.
		 */
		return (bool) apply_filters( 'admin_redesign_auto_register_taxonomy', $eligible, $taxonomy_object );
	}

	/**
	 * The registry config for one discovered taxonomy.
	 *
	 * Only the keys discovery can answer better than the registry's own defaults. The titles, the
	 * page slug and the REST path are all derived from the taxonomy's labels by
	 * `TermListRegistry::register()`.
	 *
	 * `menuParents` is the one that cannot be defaulted, and it is a LIST because a taxonomy is
	 * attached to as many post types as it likes and core puts a menu item under every one of them
	 * (`wp-admin/menu.php` loops the post types and adds a term item per attached taxonomy). A
	 * screen registered under only the first would leave the others' items pointing at the classic
	 * table.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public static function get_config( string $taxonomy ): array {
		$config = [ 'taxonomy' => $taxonomy ];

		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy ) {
			$config['menuParents'] = self::get_menu_parents( $taxonomy_object );
		}

		return $config;
	}

	/**
	 * Whether a taxonomy has at least one menu to hang a term screen under.
	 *
	 * @param WP_Taxonomy $taxonomy_object Taxonomy object.
	 *
	 * @return bool
	 */
	public static function has_menu_parents( WP_Taxonomy $taxonomy_object ): bool {
		return ! empty( self::get_menu_parents( $taxonomy_object ) );
	}

	/**
	 * The admin menu files a taxonomy's term item appears under, in core's own order.
	 *
	 * Reproduces `wp-admin/menu.php`, which is the only place that mapping is written down:
	 *
	 * - A taxonomy attached to `attachment` gets an item under **`upload.php`**, because the Media
	 *   Library has no `edit.php` menu of its own.
	 * - Every other attached post type contributes its own menu file — `edit.php` for `post`,
	 *   `edit.php?post_type=X` otherwise — and a post type whose `show_in_menu` is a STRING
	 *   contributes that page instead, because core put its whole menu there.
	 *
	 * A post type without `show_ui` contributes nothing: core skips it when building the menu, so
	 * there is no item there to repoint and no parent to register under.
	 *
	 * @param WP_Taxonomy $taxonomy_object Taxonomy object.
	 *
	 * @return string[] Admin menu files, deduplicated, in menu order.
	 */
	public static function get_menu_parents( WP_Taxonomy $taxonomy_object ): array {
		$parents = [];

		foreach ( (array) $taxonomy_object->object_type as $post_type ) {
			$post_type_object = get_post_type_object( (string) $post_type );

			if ( ! $post_type_object instanceof WP_Post_Type || empty( $post_type_object->show_ui ) ) {
				continue;
			}

			if ( 'attachment' === (string) $post_type ) {
				$parents[] = 'upload.php';
				continue;
			}

			if ( empty( $post_type_object->show_in_menu ) ) {
				continue;
			}

			if ( is_string( $post_type_object->show_in_menu ) ) {
				$parents[] = (string) $post_type_object->show_in_menu;
				continue;
			}

			$parents[] = 'post' === (string) $post_type
				? 'edit.php'
				: 'edit.php?post_type=' . (string) $post_type;
		}

		return array_values( array_unique( $parents ) );
	}

	/**
	 * The post type a term screen speaks for: the first attached one that has a menu.
	 *
	 * The screens need one, and only for two things — the "Add new" and count links point at
	 * `edit.php?taxonomy=…&term=…&post_type=…`, and the classic escape hatch has to reproduce the
	 * URL core's own menu item used. Both want the taxonomy's primary post type rather than "all of
	 * them", and core's answer to that question is simply the first one in `object_type`.
	 *
	 * Empty for a taxonomy attached to nothing UI-visible, which discovery has already excluded.
	 *
	 * @param WP_Taxonomy $taxonomy_object Taxonomy object.
	 *
	 * @return string Post type slug, or an empty string.
	 */
	public static function get_primary_post_type( WP_Taxonomy $taxonomy_object ): string {
		foreach ( (array) $taxonomy_object->object_type as $post_type ) {
			$post_type_object = get_post_type_object( (string) $post_type );

			if ( ! $post_type_object instanceof WP_Post_Type || empty( $post_type_object->show_ui ) ) {
				continue;
			}

			if ( 'attachment' !== (string) $post_type && empty( $post_type_object->show_in_menu ) ) {
				continue;
			}

			return (string) $post_type;
		}

		return '';
	}
}
