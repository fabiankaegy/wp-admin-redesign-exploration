<?php
/**
 * Which post types get a DataViews list without anyone asking.
 *
 * A plain static class, deliberately not a module: it answers one question about the post types
 * WordPress already knows about and hooks nothing. `Lists` calls it on `init` priority 20 and
 * feeds the answer to the registry.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use WP_Post_Type;

/**
 * Post type discovery.
 *
 * The plugin used to ship `post` and `page` registered and leave every custom post type to an
 * opt-in action. That made the interesting case — a project's own content types, which is what a
 * DataViews list is actually FOR — the one that needed code, while the two post types most
 * projects barely use worked out of the box.
 *
 * So discovery is the default now, and the opt-in action still fires afterwards for anything
 * discovery would not have found or would have described differently.
 *
 * @package AdminRedesign
 */
class PostTypeDiscovery {

	/**
	 * The built-in post types eligible for a list.
	 *
	 * Every other `_builtin` post type is core infrastructure with a purpose-built screen of its
	 * own — `attachment` is the Media Library at `upload.php`, `wp_block` is the Patterns screen,
	 * `wp_template` / `wp_template_part` / `wp_navigation` / `wp_global_styles` belong to the Site
	 * Editor. None of them lists at `edit.php`, so there is no classic list for this plugin to
	 * replace and no menu item to repoint.
	 *
	 * An allow-list rather than a denylist of the `wp_*` types, because core keeps adding them:
	 * `wp_font_family` and `wp_font_face` arrived in 6.5, and a denylist written before that would
	 * have started listing fonts as content the day a site upgraded.
	 *
	 * @var string[]
	 */
	public const BUILT_IN = [ 'post', 'page' ];

	/**
	 * Every post type that should get a list, in registration order.
	 *
	 * @return string[] Post type slugs.
	 */
	public static function discover(): array {
		$discovered = [];

		foreach ( get_post_types( [], 'objects' ) as $post_type_object ) {
			if ( ! $post_type_object instanceof WP_Post_Type ) {
				continue;
			}

			if ( ! self::is_eligible( $post_type_object ) ) {
				continue;
			}

			$discovered[] = (string) $post_type_object->name;
		}

		return $discovered;
	}

	/**
	 * Whether one post type gets a list.
	 *
	 * Three properties have to hold, and each one is a promise this plugin's screens depend on:
	 *
	 * - **`show_ui`** — the site has decided editors may see this post type in wp-admin at all.
	 *   Without it there is no classic list to replace, and adding a screen for it would be this
	 *   plugin overruling that decision.
	 * - **`show_in_menu`** — there is a menu to hang the submenu page under. A post type with
	 *   `show_ui` but no menu is reached from somewhere else entirely (a parent post type's screen,
	 *   a custom page), and `add_submenu_page()` under a parent that is not in the menu produces a
	 *   page that exists at a URL and appears nowhere.
	 * - **`show_in_rest`** — the row actions and the quick-edit panel write through core's own
	 *   `/wp/v2/{rest_base}` endpoints. Without REST the list would render and then 404 on every
	 *   write, which is worse than not offering the screen.
	 *
	 * @param WP_Post_Type $post_type_object Post type object.
	 *
	 * @return bool
	 */
	public static function is_eligible( WP_Post_Type $post_type_object ): bool {
		$post_type = (string) $post_type_object->name;

		$eligible = ! empty( $post_type_object->show_ui )
			&& ! empty( $post_type_object->show_in_menu )
			&& ! empty( $post_type_object->show_in_rest )
			&& ( empty( $post_type_object->_builtin ) || in_array( $post_type, self::BUILT_IN, true ) );

		/**
		 * Whether a post type gets a DataViews list without being registered by hand.
		 *
		 * The programmatic half of the decision — the other half is the per-post-type toggle on
		 * the settings screen, which is where a site turns a discovered list off for editors to
		 * see. Use this filter when the answer belongs in code: a post type whose list should
		 * never exist on any environment, or one discovery skipped that should have one.
		 *
		 * ```php
		 * add_filter(
		 *     'admin_redesign_auto_register',
		 *     function ( bool $eligible, WP_Post_Type $post_type_object ): bool {
		 *         return 'deploy_log' === $post_type_object->name ? false : $eligible;
		 *     },
		 *     10,
		 *     2
		 * );
		 * ```
		 *
		 * Returning true for a post type with no admin menu, or no REST support, gets a list that
		 * cannot be reached or cannot be written to — the checks above are the reason, not a
		 * formality.
		 *
		 * @param bool         $eligible         Whether the post type gets a list.
		 * @param WP_Post_Type $post_type_object Post type object.
		 */
		return (bool) apply_filters( 'admin_redesign_auto_register', $eligible, $post_type_object );
	}

	/**
	 * The registry config for one discovered post type.
	 *
	 * Only the keys discovery can answer better than the registry's own defaults. Everything else
	 * — the titles, the page slug, the REST path — is derived from the post type's labels by
	 * `ListRegistry::register()`, and a site that wants different wording overrides it through the
	 * registration action.
	 *
	 * `menuParent` is the one that cannot be defaulted. A post type registered with
	 * `show_in_menu => 'tools.php'` has no top-level menu of its own: core puts its classic list
	 * in the Tools submenu, so that is where the DataViews page and the repointed "All X" item
	 * belong too. The registry's default — the post type's own `edit.php?post_type=…` menu — would
	 * be a parent that is not in the menu at all.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public static function get_config( string $post_type ): array {
		$config = [ 'postType' => $post_type ];

		$post_type_object = get_post_type_object( $post_type );

		if ( $post_type_object instanceof WP_Post_Type && is_string( $post_type_object->show_in_menu ) ) {
			$config['menuParent'] = (string) $post_type_object->show_in_menu;
		}

		return $config;
	}
}
