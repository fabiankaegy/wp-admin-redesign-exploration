<?php
/**
 * One JavaScript application across every boot screen.
 *
 * Each boot screen is its own document: clicking from Posts to Media throws the page away, and the
 * admin menu, the toolbar, React, the data stores and the screen all start again. This module
 * turns the boot screens into one application instead. A screen still answers its own URL with its
 * own document, so a reload, a bookmark and a new tab work as before, but the document boots the
 * shell (`assets/js/admin-pages/admin-redesign-shell`) in place of the screen's own bootstrap:
 *
 * - core's boot app is mounted once, with one route whose stage is the shell's. The shell renders
 *   whichever screen is current inside it;
 * - the admin menu is rendered by the shell from the server's markup, so the current item moves
 *   the moment something is clicked;
 * - a link to another boot screen is fetched in the background and only what that document has
 *   and this one lacks is applied: its styles and scripts, its config, its preloaded REST
 *   responses, the toolbar and the menu. Then the stage swaps. The data stores, and everything
 *   already loaded, stay.
 *
 * The server's part is small, because the screen's own request already says everything a
 * navigation needs. This module replaces the generated page's bootstrap with the shell's, makes
 * the shell's module part of every boot page's graph, and prints which screen the document is
 * (`#admin-redesign-shell-screen`) for the shell to read — out of this document on a load, and out
 * of a fetched one on a navigation.
 *
 * Screens that are not boot pages (the dashboard, the editor, another plugin's screens) are still
 * ordinary navigations.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Constants;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * Shell.
 *
 * @package AdminRedesign\Admin
 */
class Shell implements ModuleInterface {

	use Module;

	/**
	 * The shell's page directory under `assets/js/admin-pages/`.
	 *
	 * @var string
	 */
	private const SLUG = 'admin-redesign-shell';

	/**
	 * The shell's Script Module, named as the build names a page's content module.
	 *
	 * @var string
	 */
	private const MODULE = 'admin-redesign/routes/' . self::SLUG . '/index/content';

	/**
	 * Id of the element that says which screen a document is.
	 *
	 * @var string
	 */
	private const SCREEN_ID = 'admin-redesign-shell-screen';

	/**
	 * The generated registry of the build's pages.
	 *
	 * @var string
	 */
	private const PAGES_CLASS = '\\TenUp\\WpBoot\\AdminRedesign\\Pages';

	/**
	 * The handle of the boot page being rendered, once one initializes.
	 *
	 * @var string|null
	 */
	private ?string $handle = null;

	/**
	 * Only in single-site wp-admin, with the shell built and switched on.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && class_exists( self::PAGES_CLASS ) && null !== self::asset() && self::is_enabled();
	}

	/**
	 * Whether the boot screens run as one application.
	 *
	 * @return bool
	 */
	public static function is_enabled(): bool {
		/**
		 * Filters whether the boot screens run as one application, with the admin menu rendered
		 * in the browser and navigation between them done without loading a page.
		 *
		 * Default true. Return false for every screen to boot on its own, as a document.
		 *
		 * @param bool $enabled Whether the shell boots in place of each screen.
		 */
		return (bool) apply_filters( 'admin_redesign_app_shell', true );
	}

	/**
	 * Wait for a boot page to initialize: only then is this request one.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_init', [ $this, 'isolate_document' ] );

		foreach ( BootPreload::page_handles() as $handle ) {
			if ( BootPreload::handle( self::SLUG ) === $handle ) {
				continue;
			}

			add_action(
				$handle . '_init',
				function () use ( $handle ): void {
					$this->enable( $handle );
				}
			);

			// Before `BootPreload` promotes content modules to `static` and preloads their chunks.
			add_filter( $handle . '_boot_dependencies', [ $this, 'add_shell_module' ], 5 );
			add_filter( $handle . '_script_dependencies', [ $this, 'add_shell_scripts' ] );
		}
	}

	/**
	 * Send every boot screen as the kind of document the Media Library needs.
	 *
	 * The Media Library processes uploads in the browser, which takes a cross-origin isolated
	 * document, and isolation is decided when a document loads: a screen that needs it cannot be
	 * shown in a document that lacks it. So where the browser supports the header, every boot
	 * screen is sent with it, and the library is one more screen of the application rather than
	 * the one that reloads the page. Core's own flag for the request is left alone, so only the
	 * library loads the upload pipeline.
	 *
	 * @return void
	 */
	public function isolate_document(): void {
		if (
			headers_sent()
			|| ! function_exists( 'wp_is_client_side_media_processing_enabled' )
			|| ! function_exists( 'wp_is_document_isolation_policy_supported' )
			|| ! wp_is_client_side_media_processing_enabled()
			|| ! wp_is_document_isolation_policy_supported()
			|| ! $this->is_screen_request()
		) {
			return;
		}

		header( 'Document-Isolation-Policy: isolate-and-credentialless' );
	}

	/**
	 * Whether this request is for a boot screen, going by its URL: the test the shell makes in
	 * the browser before it has a document to ask (`urls.js`).
	 *
	 * @return bool
	 */
	private function is_screen_request(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading which screen this is.
		$page = isset( $_GET['page'] ) && is_string( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		if ( '' !== $page ) {
			return str_starts_with( $page, Constants::PAGE_SLUG_PREFIX );
		}

		return in_array( $GLOBALS['pagenow'] ?? '', self::files(), true );
	}

	/**
	 * The wp-admin files a boot screen draws in place.
	 *
	 * @return string[]
	 */
	private static function files(): array {
		/**
		 * Filters the wp-admin files a boot screen draws in place (`users.php`), which the
		 * shell navigates to without loading a page.
		 *
		 * @param string[] $files File names.
		 */
		return array_values( array_unique( (array) apply_filters( 'admin_redesign_shell_files', [] ) ) );
	}

	/**
	 * Boot the shell on this page.
	 *
	 * @param string $handle Page handle.
	 *
	 * @return void
	 */
	private function enable( string $handle ): void {
		if ( null !== $this->handle ) {
			return;
		}

		$this->handle = $handle;
		$asset        = self::asset() ?? [];
		$version      = $asset['version'] ?? ADMIN_REDESIGN_VERSION;

		wp_register_script_module( self::MODULE, self::url( 'content.js' ), $this->module_dependencies( $asset ), $version );

		if ( file_exists( self::path( 'content.css' ) ) ) {
			wp_enqueue_style( self::SLUG, self::url( 'content.css' ), [], $version );
		}

		// After the generated page has added its own bootstrap, at the default priority.
		add_action( 'admin_enqueue_scripts', [ $this, 'replace_bootstrap' ], 15 );
		add_action( 'in_admin_header', [ $this, 'print_body_classes' ], 0 );
		add_action( 'admin_footer', [ $this, 'print_screen' ] );
		add_action( 'admin_print_footer_scripts', [ $this, 'print_loose_ids' ], PHP_INT_MAX );
	}

	/**
	 * Note which elements the server printed straight into the body and the admin wrapper, at the
	 * end of the document, before the scripts that wait for it to be ready have run.
	 *
	 * Plugins print markup there (a modal, a debug panel) and scripts create more of it at
	 * runtime. Moving to another screen takes the server's away with the screen and has to leave
	 * a script's alone.
	 *
	 * @return void
	 */
	public function print_loose_ids(): void {
		echo '<script id="admin-redesign-shell-loose">window.adminRedesignShellLoose = Array.from( document.querySelectorAll( "body > [id], #wpwrap > [id]" ), function ( node ) { return node.id; } );</script>';
	}

	/**
	 * Note the body's classes as the server printed them, before any script in the body has run.
	 *
	 * Moving to another screen swaps the server's classes for that screen's and has to leave
	 * alone the ones scripts added since (Elementor's, for one). By the time the shell starts
	 * the two can no longer be told apart.
	 *
	 * @return void
	 */
	public function print_body_classes(): void {
		echo '<script id="admin-redesign-shell-body">window.adminRedesignShellBody = document.body.className;</script>';
	}

	/**
	 * Make the shell part of the page's module graph: in the import map, and preloaded.
	 *
	 * @param array $dependencies Boot dependencies, `[ 'id' => …, 'import' => 'static'|'dynamic' ]`.
	 *
	 * @return array
	 */
	public function add_shell_module( $dependencies ): array {
		$dependencies   = is_array( $dependencies ) ? $dependencies : [];
		$dependencies[] = [
			'id'     => self::MODULE,
			'import' => 'dynamic',
		];

		return $dependencies;
	}

	/**
	 * Load the classic scripts the shell reads off `window`, with the page's own.
	 *
	 * @param string[] $handles Script handles.
	 *
	 * @return string[]
	 */
	public function add_shell_scripts( $handles ): array {
		$asset = self::asset() ?? [];

		return array_values( array_unique( array_merge( is_array( $handles ) ? $handles : [], $asset['dependencies'] ?? [] ) ) );
	}

	/**
	 * Swap the page's bootstrap, which mounts the screen on its own, for the shell's.
	 *
	 * The generated page adds its bootstrap as the one inline script of its prerequisites handle;
	 * there is no filter on it.
	 *
	 * @return void
	 */
	public function replace_bootstrap(): void {
		$carrier = $this->handle . '-prerequisites';
		$after   = wp_scripts()->get_data( $carrier, 'after' );

		if ( ! is_array( $after ) ) {
			return;
		}

		$bootstrap = <<<'JS'
		( ( id ) => {
			const run = () => import( id ).then( ( shell ) => shell.start() );
			if ( document.readyState === "loading" ) {
				document.addEventListener( "DOMContentLoaded", run );
			} else {
				run();
			}
		} )( %s );
		JS;

		foreach ( $after as $index => $script ) {
			if ( is_string( $script ) && str_contains( $script, 'initSinglePage' ) ) {
				$after[ $index ] = sprintf( $bootstrap, wp_json_encode( self::MODULE ) );
			}
		}

		wp_scripts()->add_data( $carrier, 'after', $after );
	}

	/**
	 * Print which screen this document is, and what the shell needs to know about the others.
	 *
	 * @return void
	 */
	public function print_screen(): void {
		$page = call_user_func( [ self::PAGES_CLASS, 'get' ], $this->handle );

		$screen = [
			'mountId' => $this->handle . '-app',
			'routes'  => $page->routes(),
			'shell'   => [
				'module'     => self::MODULE,
				'adminUrl'   => admin_url(),
				'pagePrefix' => Constants::PAGE_SLUG_PREFIX,
				'files'      => self::files(),
				'ready'      => BootSnapshot::READY,
			],
		];

		printf(
			'<script type="application/json" id="%1$s">%2$s</script>',
			esc_attr( self::SCREEN_ID ),
			wp_json_encode( $screen, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON for a script.
		);
	}

	/**
	 * The shell's module dependencies, plus every page's: a screen's module is imported by URL
	 * from a fetched document, and the specifiers it imports have to be in THIS document's import
	 * map, which cannot grow after load.
	 *
	 * @param array<string, mixed> $asset The shell's `.asset.php` sidecar.
	 *
	 * @return array<int, array{id: string, import: string}>
	 */
	private function module_dependencies( array $asset ): array {
		$dependencies = [];

		foreach ( $asset['module_dependencies'] ?? [] as $dependency ) {
			$dependencies[ $dependency['id'] ] = $dependency;
		}

		$sidecars = glob( ADMIN_REDESIGN_DIST_PATH . 'modules/*/*.asset.php' );

		foreach ( is_array( $sidecars ) ? $sidecars : [] as $sidecar ) {
			$page = require $sidecar;

			foreach ( is_array( $page ) ? ( $page['module_dependencies'] ?? [] ) : [] as $dependency ) {
				$dependencies[ $dependency['id'] ] ??= [
					'id'     => $dependency['id'],
					'import' => 'dynamic',
				];
			}
		}

		return array_values( $dependencies );
	}

	/**
	 * The shell's `.asset.php` sidecar, or null when the build has no shell.
	 *
	 * @return array<string, mixed>|null
	 */
	private static function asset(): ?array {
		$file = self::path( 'content.asset.php' );

		if ( ! is_readable( $file ) ) {
			return null;
		}

		$asset = require $file;

		return is_array( $asset ) ? $asset : null;
	}

	/**
	 * Path of one of the shell's built files.
	 *
	 * @param string $file File name.
	 *
	 * @return string
	 */
	private static function path( string $file ): string {
		return ADMIN_REDESIGN_DIST_PATH . 'modules/' . self::SLUG . '/' . $file;
	}

	/**
	 * URL of one of the shell's built files.
	 *
	 * @param string $file File name.
	 *
	 * @return string
	 */
	private static function url( string $file ): string {
		return ADMIN_REDESIGN_DIST_URL . 'modules/' . self::SLUG . '/' . $file;
	}
}
