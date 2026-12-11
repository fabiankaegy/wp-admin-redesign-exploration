<?php
/**
 * Owns the list registry and the registration hook.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * Lists module.
 *
 * Builds the registry on `init` priority 20 — late enough that every post type registered
 * at the conventional `init` default priority already exists, so a config can derive its
 * titles from real labels, and early enough that `admin_menu`, `rest_api_init` and
 * `load-edit.php` all see a populated registry.
 *
 * @package AdminRedesign
 */
class Lists implements ModuleInterface {

	use Module;

	/**
	 * The one registry instance.
	 *
	 * Static rather than a module property because the REST controllers, the screen
	 * manager, and the providers all need it, and reaching it through
	 * `PluginCore::get_module()` on every row of every list would be a lookup for
	 * a value that never changes.
	 *
	 * @var ListRegistry|null
	 */
	private static ?ListRegistry $registry = null;

	/**
	 * The registry, created on first use.
	 *
	 * Safe to call before `init` — it returns an empty registry rather than null, so a
	 * caller can hold the instance and read it later.
	 *
	 * @return ListRegistry
	 */
	public static function registry(): ListRegistry {
		if ( null === self::$registry ) {
			self::$registry = new ListRegistry();
		}

		return self::$registry;
	}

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
		add_action( 'init', [ $this, 'register_lists' ], 20 );
	}

	/**
	 * Register a list for every discovered post type, then hand the registry to everyone else.
	 *
	 * Discovery first, action second, and the order is the compatibility story: a config
	 * registered through the action REPLACES the discovered one for the same post type, because
	 * `ListRegistry::register()` is keyed by post type. So a site that already registers `recipe`
	 * by hand keeps its own titles and its own `menuParent` — discovery only decides which post
	 * types have a list at all, never how an explicitly registered one is described.
	 *
	 * A site that wants a discovered list gone switches it off on the settings screen, or filters
	 * `admin_redesign_auto_register` — not by unhooking this, so the choice stays
	 * visible in the admin instead of buried in a theme.
	 *
	 * @return void
	 */
	public function register_lists(): void {
		$registry = self::registry();

		foreach ( PostTypeDiscovery::discover() as $post_type ) {
			$registry->register( PostTypeDiscovery::get_config( $post_type ) );
		}

		/**
		 * Register DataViews list screens, or re-describe a discovered one.
		 *
		 * Every UI-visible, REST-visible post type is already registered by the time this fires —
		 * see PostTypeDiscovery. What is left for this action is the cases discovery cannot
		 * answer: a post type that needs different wording, a different menu parent, or a list at
		 * all despite failing one of the discovery checks.
		 *
		 * Registering a post type that is already registered replaces its config, so this is also
		 * how a discovered list is re-described rather than duplicated.
		 *
		 * ```php
		 * add_action(
		 *     'admin_redesign_register_lists',
		 *     function ( \AdminRedesign\ListRegistry $registry ): void {
		 *         $registry->register(
		 *             [
		 *                 'postType'  => 'recipe',
		 *                 'menuTitle' => __( 'All Recipes', 'my-plugin' ),
		 *             ]
		 *         );
		 *     }
		 * );
		 * ```
		 *
		 * @param ListRegistry $registry The list registry.
		 */
		do_action( 'admin_redesign_register_lists', $registry );
	}
}
