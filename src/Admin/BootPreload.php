<?php
/**
 * What every boot page preloads, and how early it asks for its route's code.
 *
 * Two fixes to the generated `@wordpress/boot` page, both measured on the list screens:
 *
 * 1. **The page's own REST preloads are never dropped.** Core's boot route loader awaits the
 *    site entity (`/?_fields=…`) before it renders a route, and core-data cannot resolve ANY
 *    root entity until `OPTIONS /wp/v2/settings` has answered. The generated page preloads both
 *    by default, but a `page.json` that declares `restPreload` replaces that default rather than
 *    adding to it, and every page here declares one. So each screen opened with two REST round
 *    trips in a row before boot would render anything. This puts them back on every page.
 * 2. **The route's content module is modulepreloaded.** Boot imports it only once the route
 *    loader resolves, after DOMContentLoaded; declared `static`, core prints a
 *    `<link rel="modulepreload">` for it, so the browser has fetched and compiled it by then.
 *    It still only RUNS when boot imports it.
 *
 * Screens add their own preloads on the same filter (`ListScreen`, for one, preloads its post
 * type's entity fields, actions and the post type collection core-data needs before it can build
 * the records URL).
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * BootPreload.
 *
 * @package AdminRedesign\Admin
 */
class BootPreload implements ModuleInterface {

	use Module;

	/**
	 * The generated page class, which knows the site-entity path for the running WordPress.
	 *
	 * @var string
	 */
	private const PAGE_CLASS = '\\TenUp\\WpBoot\\AdminRedesign\\Page';

	/**
	 * Only where the build is present: without it there are no boot pages to preload for.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && class_exists( self::PAGE_CLASS );
	}

	/**
	 * Hook every built page's preload and boot-dependency filters.
	 *
	 * @return void
	 */
	public function register(): void {
		foreach ( self::page_handles() as $handle ) {
			add_filter( self::preload_filter( $handle ), [ $this, 'add_core_preloads' ], 1 );
			add_filter( $handle . '_boot_dependencies', [ $this, 'preload_content_modules' ] );
		}
	}

	/**
	 * The `_preload_paths` filter of one page, named as the generated page names it.
	 *
	 * @param string $handle Page handle, e.g. `admin-redesign-list-wp-admin`.
	 *
	 * @return string
	 */
	public static function preload_filter( string $handle ): string {
		return str_replace( '-', '_', 'admin-redesign_' . $handle ) . '_preload_paths';
	}

	/**
	 * The page handle of the list screens' shared page, for screens that add their own preloads.
	 *
	 * @param string $slug Page directory slug, e.g. `admin-redesign-list`.
	 *
	 * @return string
	 */
	public static function handle( string $slug ): string {
		return $slug . '-wp-admin';
	}

	/**
	 * Every page the build emitted, read from the build itself so a new page needs no entry here.
	 *
	 * @return string[]
	 */
	private static function page_handles(): array {
		$loaders = glob( ADMIN_REDESIGN_DIST_PATH . 'modules/*/loader.js' );

		return array_map(
			static fn ( string $loader ): string => self::handle( basename( dirname( $loader ) ) ),
			is_array( $loaders ) ? $loaders : []
		);
	}

	/**
	 * Put core boot's own preloads back in front of the page's.
	 *
	 * @param array $paths Paths the page declared (`restPreload`).
	 *
	 * @return array
	 */
	public function add_core_preloads( $paths ): array {
		$core = [
			call_user_func( [ self::PAGE_CLASS, 'site_preload_path' ] ),
			[ '/wp/v2/settings', 'OPTIONS' ],
		];

		return array_values( array_unique( array_merge( $core, is_array( $paths ) ? $paths : [] ), SORT_REGULAR ) );
	}

	/**
	 * Declare every route's content module `static`, so core modulepreloads it.
	 *
	 * @param array $dependencies Boot dependencies, `[ 'id' => …, 'import' => 'static'|'dynamic' ]`.
	 *
	 * @return array
	 */
	public function preload_content_modules( $dependencies ): array {
		if ( ! is_array( $dependencies ) ) {
			return [];
		}

		foreach ( $dependencies as &$dependency ) {
			if ( isset( $dependency['id'], $dependency['import'] ) && 'dynamic' === $dependency['import'] && str_ends_with( (string) $dependency['id'], '/content' ) ) {
				$dependency['import'] = 'static';
			}
		}
		unset( $dependency );

		return $dependencies;
	}
}
