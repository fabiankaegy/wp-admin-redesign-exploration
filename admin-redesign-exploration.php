<?php
/**
 * Plugin Name:       Admin Redesign Exploration
 * Plugin URI:        https://github.com/fabiankaegy/wp-admin-redesign-exploration
 * Description:       An exploration of what wp-admin could feel like on the WordPress design system: DataViews screens for posts, pages, terms, media, plugins and themes, and a matching skin for the classic screens, toolbar and admin menu.
 * Version:           0.4.1
 * Author:            Fabian Kägy
 * Author URI:        https://fabian-kaegy.com
 * Text Domain:       admin-redesign-exploration
 * Domain Path:       /languages
 * Requires PHP:      8.2
 * Requires at least: 7.1
 * License:           GPL-2.0-or-later
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'ADMIN_REDESIGN_VERSION', '0.4.1' );
define( 'ADMIN_REDESIGN_URL', plugin_dir_url( __FILE__ ) );
define( 'ADMIN_REDESIGN_PATH', plugin_dir_path( __FILE__ ) );
define( 'ADMIN_REDESIGN_INC', ADMIN_REDESIGN_PATH . 'src/' );
define( 'ADMIN_REDESIGN_DIST_URL', ADMIN_REDESIGN_URL . 'dist/' );
define( 'ADMIN_REDESIGN_DIST_PATH', ADMIN_REDESIGN_PATH . 'dist/' );

// PSR-4 for `AdminRedesign\` → `src/`. The plugin has no PHP dependencies, so no Composer.
spl_autoload_register(
	static function ( string $class_name ): void {
		$prefix = __NAMESPACE__ . '\\';

		if ( ! str_starts_with( $class_name, $prefix ) ) {
			return;
		}

		$file = ADMIN_REDESIGN_INC . str_replace( '\\', '/', substr( $class_name, strlen( $prefix ) ) ) . '.php';

		if ( is_readable( $file ) ) {
			require $file;
		}
	}
);

// The boot admin pages: dist/build.php registers them from the build (each page's page.json).
if ( file_exists( ADMIN_REDESIGN_DIST_PATH . 'build.php' ) ) {
	require_once ADMIN_REDESIGN_DIST_PATH . 'build.php';
}

$plugin_core = new Core\PluginCore();

register_activation_hook( __FILE__, [ $plugin_core, 'activate' ] );
register_deactivation_hook( __FILE__, [ $plugin_core, 'deactivate' ] );

$plugin_core->setup();
