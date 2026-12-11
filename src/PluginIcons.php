<?php
/**
 * An icon for every installed plugin that has one to find.
 *
 * `/wp/v2/plugins` carries no icon at all, and core's only other source is the `update_plugins`
 * transient — which only knows plugins api.wordpress.org hosts. Everything else (private plugins,
 * GitHub-only plugins, vendored copies with updates switched off) would show no icon.
 *
 * Resolution, first match wins:
 *
 * 1. The `admin_redesign_plugin_icons` filter — a plugin declaring its own icon in code.
 * 2. api.wordpress.org's icon, from the `update_plugins` transient.
 * 3. A file the plugin bundles: `assets/icon.svg`, `assets/icon-256x256.png` or
 *    `assets/icon-128x128.png` — wp.org's own asset names. Zero code.
 *
 * Keys are the EXTENSION-LESS plugin file (`akismet/akismet`), matching the `plugin` property of a
 * `/wp/v2/plugins` item, so a client can look an icon up by the row's own id.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use AdminRedesign\Admin\BootPages\PluginsScreen;

/**
 * Resolves plugin icon URLs.
 */
final class PluginIcons {

	/**
	 * File names a plugin can bundle in its own `assets/` folder, best first.
	 */
	private const BUNDLED_NAMES = [ 'icon.svg', 'icon-256x256.png', 'icon-128x128.png' ];

	/**
	 * Icon URLs for every installed plugin that has one.
	 *
	 * @return array<string, string> Icon URL per extension-less plugin file.
	 */
	public static function all(): array {
		if ( ! function_exists( 'get_plugins' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}

		$plugins = get_plugins();
		$icons   = self::from_wporg() + self::from_plugin_folders( $plugins );

		/**
		 * Filters the plugin icons the Plugins screen shows.
		 *
		 * The way for a plugin to declare its icon in code — when it has no folder of its own, keeps
		 * the file somewhere other than `assets/icon.svg`, or wants a different icon than wp.org's:
		 *
		 *     add_filter( 'admin_redesign_plugin_icons', function ( $icons ) {
		 *         $icons['my-plugin/my-plugin'] = plugins_url( 'images/mark.svg', __FILE__ );
		 *         return $icons;
		 *     } );
		 *
		 * A plugin that only needs an icon should prefer bundling `assets/icon.svg`: no code, and
		 * nothing that depends on this plugin being active.
		 *
		 * @param array<string, string>               $icons   Icon URL per extension-less plugin file
		 *                                                     (`my-plugin/my-plugin`).
		 * @param array<string, array<string, mixed>> $plugins `get_plugins()`, keyed by plugin file.
		 */
		$filtered = apply_filters( Filters::PLUGIN_ICONS, $icons, $plugins );

		return is_array( $filtered )
			? array_filter( array_map( 'esc_url_raw', array_filter( $filtered, 'is_string' ) ) )
			: $icons;
	}

	/**
	 * Icons api.wordpress.org knows, read out of the `update_plugins` site transient.
	 *
	 * From `response` AND `no_update`: `response` only holds plugins with an update pending, and
	 * reading it alone would give an icon to a stale plugin and none to a current one.
	 *
	 * @return array<string, string>
	 */
	private static function from_wporg(): array {
		$transient = get_site_transient( 'update_plugins' );

		if ( ! is_object( $transient ) ) {
			return [];
		}

		$current = is_array( $transient->no_update ?? null ) ? $transient->no_update : [];
		$pending = is_array( $transient->response ?? null ) ? $transient->response : [];
		$icons   = [];

		foreach ( array_merge( $current, $pending ) as $file => $data ) {
			$icon = self::pick( is_object( $data ) && is_array( $data->icons ?? null ) ? $data->icons : [] );

			if ( '' !== $icon ) {
				$icons[ PluginsScreen::plugin_key( (string) $file ) ] = $icon;
			}
		}

		return $icons;
	}

	/**
	 * Icons found in each plugin's own folder.
	 *
	 * A single-file plugin (`hello.php`) has no folder of its own, and is skipped.
	 *
	 * @param array<string, array<string, mixed>> $plugins `get_plugins()`.
	 *
	 * @return array<string, string>
	 */
	private static function from_plugin_folders( array $plugins ): array {
		$icons = [];

		foreach ( array_keys( $plugins ) as $file ) {
			$file = (string) $file;
			$dir  = dirname( $file );

			if ( '.' === $dir ) {
				continue;
			}

			foreach ( self::BUNDLED_NAMES as $name ) {
				if ( file_exists( WP_PLUGIN_DIR . "/{$dir}/assets/{$name}" ) ) {
					$icons[ PluginsScreen::plugin_key( $file ) ] = plugins_url( "assets/{$name}", WP_PLUGIN_DIR . "/{$file}" );
					continue 2;
				}
			}
		}

		return $icons;
	}

	/**
	 * The best of an update payload's icon URLs.
	 *
	 * SVG first because it is resolution-independent, then the 2x raster, then the 1x, then
	 * `default` — on wp.org a generic placeholder, so last.
	 *
	 * @param array<string, mixed> $icons Icon map from the update transient.
	 *
	 * @return string
	 */
	private static function pick( array $icons ): string {
		foreach ( [ 'svg', '2x', '1x', 'default' ] as $size ) {
			if ( ! empty( $icons[ $size ] ) && is_string( $icons[ $size ] ) ) {
				return esc_url_raw( $icons[ $size ] );
			}
		}

		return '';
	}
}
