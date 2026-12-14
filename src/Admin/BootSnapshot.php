<?php
/**
 * A boot screen's last frame, painted while the screen boots.
 *
 * A boot screen's HTML is an empty mount, so navigating to one cross-fades (core's admin view
 * transition) into an empty content area and then builds the screen up in front of the person:
 * frame, toolbar, rows, preview. Each screen keeps a copy of what it drew last time, per screen in
 * the browser's local storage, and paints it on its first frame until its own content is on
 * screen. See `assets/js/boot-snapshot.js` for the browser half.
 *
 * Copies hold what the screen listed, so they are filed under a scope that changes with the
 * build, the user and the login session, and the login page — where logging out and an expired
 * session both land — deletes them all.
 *
 * Printed on `all_admin_notices`, the last output core makes inside `#wpbody-content` before the
 * page callback prints the mount, so the copy sits right before the mount and shares its
 * containing block. Its host is a custom element because the generated page hides every other
 * `div` in `#wpbody-content`; a render-blocking `<link rel="expect">` holds the page's first
 * frame until the host has been parsed and filled, so the view transition crosses into the copy
 * rather than into an empty page.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * BootSnapshot.
 *
 * @package AdminRedesign\Admin
 */
class BootSnapshot implements ModuleInterface {

	use Module;

	/**
	 * The host element's id, which the `expect` link waits for.
	 *
	 * @var string
	 */
	private const HOST_ID = 'admin-redesign-snapshot';

	/**
	 * The prefix of every key the copies are stored under; the script's `PREFIX`.
	 *
	 * @var string
	 */
	private const STORAGE_PREFIX = 'adminRedesignSnapshot:';

	/**
	 * What means a screen has drawn its content: rows, cards, list items, an empty result, a form.
	 *
	 * @var string
	 */
	private const READY = '.dataviews-view-table tbody tr, .dataviews-view-grid__card, .dataviews-view-list__item, .dataviews-view-picker-grid__card, .dataviews-no-results, .dataforms-layouts-regular__field, .dataforms-layouts-panel__field';

	/**
	 * The handle of the boot page being rendered, once one initializes.
	 *
	 * @var string|null
	 */
	private ?string $handle = null;

	/**
	 * In single-site wp-admin, where the boot pages render, and on the login page, which forgets
	 * their copies.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ( is_admin() && ! is_network_admin() ) || 'wp-login.php' === ( $GLOBALS['pagenow'] ?? '' );
	}

	/**
	 * Wait for a boot page to initialize: only then is this request one.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'login_head', [ $this, 'print_forget' ] );

		if ( ! is_admin() ) {
			return;
		}

		foreach ( BootPreload::page_handles() as $handle ) {
			add_action(
				$handle . '_init',
				function () use ( $handle ): void {
					$this->enable( $handle );
				}
			);
		}
	}

	/**
	 * Print the snapshot on this page.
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

		add_action( 'admin_head', [ $this, 'print_head' ] );
		add_action( 'all_admin_notices', [ $this, 'print_host' ], PHP_INT_MAX );
	}

	/**
	 * Hold the first frame for the copy, and style its host.
	 *
	 * @return void
	 */
	public function print_head(): void {
		?>
		<link rel="expect" href="#<?php echo esc_attr( self::HOST_ID ); ?>" blocking="render">
		<style id="admin-redesign-snapshot-css">
			/*
			 * Over the mount, in the same containing block (#wpbody), so the copy's own absolutely
			 * positioned layout lands exactly where the live one will. A picture: nothing in it
			 * takes a pointer.
			 */
			#<?php echo esc_attr( self::HOST_ID ); ?> {
				display: block;
				inset: 0;
				pointer-events: none;
				position: absolute;
				z-index: 10;
			}

			#<?php echo esc_attr( self::HOST_ID ); ?>.is-leaving {
				opacity: 0;
				transition: opacity 150ms cubic-bezier(0.32, 0.72, 0, 1);
			}

			/*
			 * Boot names parts of its layout for its own view transitions, and the copy carries
			 * those classes. Named, they would leave core's page cross-fade as groups of their
			 * own that only fade in, over an empty content area; unnamed, the copy is part of the
			 * page the cross-fade arrives at.
			 */
			#<?php echo esc_attr( self::HOST_ID ); ?> * {
				view-transition-name: none !important;
			}
		</style>
		<?php
	}

	/**
	 * Print the host and the script that fills it, right before the page callback prints the mount.
	 *
	 * The host carries the mount's class, so the copy matches every rule scoped to
	 * `.boot-layout-container` — the stage's colour in a dark scheme, the Media screen's panels —
	 * as the live screen does. Nothing styles that class itself.
	 *
	 * @return void
	 */
	public function print_host(): void {
		$script = file_get_contents( ADMIN_REDESIGN_PATH . 'assets/js/boot-snapshot.js' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents

		if ( ! is_string( $script ) || null === $this->handle ) {
			return;
		}

		$config = [
			'scope' => $this->scope(),
			'ready' => self::READY,
		];

		printf(
			'<admin-redesign-snapshot id="%1$s" class="boot-layout-container" inert aria-hidden="true"><script>%2$s(%3$s);</script></admin-redesign-snapshot>',
			esc_attr( self::HOST_ID ),
			rtrim( $script, "; \n" ), // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own script.
			wp_json_encode( $config ) // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON for a script.
		);
	}

	/**
	 * Delete every copy: whoever logs in next starts without the last session's screens.
	 *
	 * @return void
	 */
	public function print_forget(): void {
		printf(
			'<script>try{Object.keys(localStorage).forEach(function(k){if(0===k.indexOf(%1$s)){localStorage.removeItem(k);}});}catch(e){}</script>',
			wp_json_encode( self::STORAGE_PREFIX ) // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON for a script.
		);
	}

	/**
	 * What the copies are filed under: the build, the user and the login session, hashed so the
	 * key says nothing about any of them. A copy from another build doesn't fit its hashed class
	 * names; one from another user or session isn't theirs to see.
	 *
	 * @return string
	 */
	private function scope(): string {
		return substr( wp_hash( $this->version() . '|' . get_current_user_id() . '|' . wp_get_session_token() ), 0, 12 );
	}

	/**
	 * The build's fingerprint. Boot's runtime CSS uses hashed class names, so a copy only fits the
	 * build that made it: the plugin's build, and the WordPress whose boot packages rendered it.
	 *
	 * @return string
	 */
	private function version(): string {
		$built = (string) filemtime( ADMIN_REDESIGN_DIST_PATH . 'build.php' );

		return ADMIN_REDESIGN_VERSION . '-' . $built . '-' . get_bloginfo( 'version' );
	}
}
