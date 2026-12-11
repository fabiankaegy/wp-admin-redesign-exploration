<?php
/**
 * Owns the term-list registry and its registration hook.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * TermLists module.
 *
 * The taxonomy twin of `Lists`, and separate from it for the same reason `TermListRegistry` is
 * separate from `ListRegistry`: the two registries are keyed by different objects, and a single
 * registry keyed by "slug" would collide the moment a site has a `topic` post type and a `topic`
 * taxonomy — which is a perfectly ordinary thing to have.
 *
 * Builds the registry on `init` priority 20 — late enough that every taxonomy registered at the
 * conventional `init` default priority already exists, so a config can derive its titles from real
 * labels, and early enough that `admin_menu`, `rest_api_init` and `load-edit-tags.php` all see a
 * populated registry.
 *
 * @package AdminRedesign
 */
class TermLists implements ModuleInterface {

	use Module;

	/**
	 * The one registry instance.
	 *
	 * Static rather than a module property because the REST controller, the screen manager and the
	 * providers all need it, and reaching it through `PluginCore::get_module()` on every
	 * row of every screen would be a lookup for a value that never changes.
	 *
	 * @var TermListRegistry|null
	 */
	private static ?TermListRegistry $registry = null;

	/**
	 * The registry, created on first use.
	 *
	 * Safe to call before `init` — it returns an empty registry rather than null, so a caller can
	 * hold the instance and read it later.
	 *
	 * @return TermListRegistry
	 */
	public static function registry(): TermListRegistry {
		if ( null === self::$registry ) {
			self::$registry = new TermListRegistry();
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
		add_action( 'init', [ $this, 'register_term_lists' ], 20 );
	}

	/**
	 * Register a term screen for every discovered taxonomy, then hand the registry to everyone else.
	 *
	 * Discovery first, action second, and the order is the compatibility story: a config registered
	 * through the action REPLACES the discovered one for the same taxonomy, because
	 * `TermListRegistry::register()` is keyed by taxonomy. So a site that already registers `topic`
	 * by hand keeps its own titles and its own `menuParents` — discovery only decides which
	 * taxonomies have a screen at all, never how an explicitly registered one is described.
	 *
	 * @return void
	 */
	public function register_term_lists(): void {
		$registry = self::registry();

		foreach ( TaxonomyDiscovery::discover() as $taxonomy ) {
			$registry->register( TaxonomyDiscovery::get_config( $taxonomy ) );
		}

		/**
		 * Register DataViews term screens, or re-describe a discovered one.
		 *
		 * Every UI-visible, REST-visible taxonomy with a menu is already registered by the time
		 * this fires — see `TaxonomyDiscovery`. What is left for this action is the cases discovery
		 * cannot answer: a taxonomy that needs different wording, different menu parents, or a
		 * screen at all despite failing one of the discovery checks.
		 *
		 * Registering a taxonomy that is already registered replaces its config, so this is also
		 * how a discovered screen is re-described rather than duplicated.
		 *
		 * ```php
		 * add_action(
		 *     'admin_redesign_register_term_lists',
		 *     function ( \AdminRedesign\TermListRegistry $registry ): void {
		 *         $registry->register(
		 *             [
		 *                 'taxonomy'    => 'ingredient',
		 *                 'menuTitle'   => __( 'Ingredients', 'my-plugin' ),
		 *                 'menuParents' => [ 'edit.php?post_type=recipe' ],
		 *             ]
		 *         );
		 *     }
		 * );
		 * ```
		 *
		 * @param TermListRegistry $registry The term-list registry.
		 */
		do_action( 'admin_redesign_register_term_lists', $registry );
	}
}
