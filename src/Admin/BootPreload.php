<?php
/**
 * What every boot page preloads, and how early it asks for its route's code.
 *
 * Three fixes to the generated `@wordpress/boot` page, all measured on the list screens:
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
 * 3. **So are the chunks that module imports.** A modulepreload fetches only the module it names,
 *    not its static imports, and the shared chunks a content module pulls from `dist/assets/` are
 *    plain relative imports no Script Module registry knows about. Without this the browser only
 *    learns of them once the content module is parsed: a second round trip for most of the page's
 *    code. The graph comes from the Vite manifest, so nothing here names a chunk.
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
	 * The Vite build manifest, relative to the build directory.
	 *
	 * @var string
	 */
	private const MANIFEST = '.vite/manifest.json';

	/**
	 * Build-relative paths of the content modules this request promoted to `static`.
	 *
	 * @var string[]
	 */
	private array $content_files = [];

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

		// Right after core's own modulepreloads, so after the import map: some chunks import bare specifiers.
		add_action( 'admin_print_footer_scripts', [ $this, 'print_chunk_preloads' ] );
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
				$dependency['import']   = 'static';
				$this->content_files[] = self::content_file( (string) $dependency['id'] );
			}
		}
		unset( $dependency );

		return $dependencies;
	}

	/**
	 * The build-relative file of a content module: `<prefix>/routes/<slug>/<route>/content`
	 * is `modules/<slug>/content.js`, where `wpAdminPages` emits every page's single route.
	 *
	 * @param string $id Script Module id.
	 *
	 * @return string
	 */
	private static function content_file( string $id ): string {
		$parts = explode( '/', $id );

		return 'modules/' . ( $parts[ count( $parts ) - 3 ] ?? '' ) . '/content.js';
	}

	/**
	 * Print a `modulepreload` for every chunk the promoted content modules import statically.
	 *
	 * Dynamic imports (the list's preview editor, say) are left to load on demand.
	 *
	 * @return void
	 */
	public function print_chunk_preloads(): void {
		if ( empty( $this->content_files ) ) {
			return;
		}

		$manifest = self::manifest();
		$queue    = [];
		$chunks   = [];

		foreach ( $manifest as $key => $entry ) {
			if ( in_array( $entry['file'] ?? '', $this->content_files, true ) ) {
				$queue = array_merge( $queue, $entry['imports'] ?? [] );
			}
		}

		while ( $queue ) {
			$key = array_shift( $queue );

			if ( isset( $chunks[ $key ] ) || ! isset( $manifest[ $key ]['file'] ) ) {
				continue;
			}

			$chunks[ $key ] = $manifest[ $key ]['file'];
			$queue          = array_merge( $queue, $manifest[ $key ]['imports'] ?? [] );
		}

		foreach ( $chunks as $file ) {
			printf( "<link rel=\"modulepreload\" href=\"%s\">\n", esc_url( ADMIN_REDESIGN_DIST_URL . $file ) );
		}
	}

	/**
	 * The build's Vite manifest, keyed by chunk; empty when the build wrote none.
	 *
	 * @return array<string, array{file?: string, imports?: string[]}>
	 */
	private static function manifest(): array {
		$path = ADMIN_REDESIGN_DIST_PATH . self::MANIFEST;

		if ( ! is_readable( $path ) ) {
			return [];
		}

		$manifest = json_decode( (string) file_get_contents( $path ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- A local build file.

		return is_array( $manifest ) ? $manifest : [];
	}
}
