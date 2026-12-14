<?php
/**
 * Plugins → Add Plugin as a boot page, rendered in place on `plugin-install.php`.
 *
 * The directory's lists (Featured, Popular, Recommended, Favorites), search by keyword, author or
 * tag, a plugin's details, and install, activate and update without leaving the page. The lists
 * and details come from `REST\PluginDirectoryController`, which asks `plugins_api()` as the
 * classic screen does. Installing and activating are core's `/wp/v2/plugins`.
 *
 * Uploading a zip is core's own: the dialog posts the same form, with the same field and nonce,
 * to `update.php?action=upload-plugin`, so core's progress screen, its "replace the installed
 * version?" step and its filesystem credentials form are untouched.
 *
 * What stays classic: the plugin information dialog other screens open in a thickbox
 * (`tab=plugin-information`), and any tab a plugin adds through `install_plugins_tabs`, which the
 * page links to.
 *
 * Not on multisite: there the site admin's screen redirects to the network admin.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\REST\PluginDirectoryController;

/**
 * PluginInstallScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class PluginInstallScreen extends AbstractInPlaceScreen {

	/**
	 * The tabs the page draws itself. Any other `tab` is the classic screen's.
	 *
	 * @var string[]
	 */
	private const OWN_TABS = [ ...PluginDirectoryController::BROWSE_TABS, 'favorites', 'search', 'upload' ];

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'plugin-install.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_PLUGIN_INSTALL;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Add Plugins' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-plugin-install';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignPluginInstall';
	}

	/**
	 * Under Plugins.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'plugins.php';
	}

	/**
	 * As the classic screen asks.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'install_plugins';
	}

	/**
	 * Single sites only; on a network, plugins are installed from the network admin.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ! is_multisite();
	}

	/**
	 * The lists, search and upload. The information dialog and plugins' own tabs stay classic.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : '';

		return '' === $tab || in_array( $tab, self::OWN_TABS, true );
	}

	/**
	 * The lists on offer, in the classic screen's order and through its filter.
	 *
	 * A list a plugin removed is not offered; a tab a plugin added is a link to the classic
	 * screen, where its `install_plugins_{$tab}` callback draws it.
	 *
	 * @return array<int, array{id: string, label: string, url?: string}>
	 */
	private static function get_tabs(): array {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		$tabs = [];

		if ( str_contains( get_bloginfo( 'version' ), '-' ) ) {
			$tabs['beta'] = _x( 'Beta Testing', 'Plugin Installer' );
		}

		$tabs['featured']    = _x( 'Featured', 'Plugin Installer' );
		$tabs['popular']     = _x( 'Popular', 'Plugin Installer' );
		$tabs['recommended'] = _x( 'Recommended', 'Plugin Installer' );
		$tabs['favorites']   = _x( 'Favorites', 'Plugin Installer' );
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		/** This filter is documented in wp-admin/includes/class-wp-plugin-install-list-table.php */
		$tabs = (array) apply_filters( 'install_plugins_tabs', $tabs ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.
		$list = [];

		foreach ( $tabs as $id => $label ) {
			$id = (string) $id;

			if ( in_array( $id, [ 'search', 'upload' ], true ) ) {
				continue;
			}

			$tab = [
				'id'    => $id,
				'label' => wp_strip_all_tags( (string) $label ),
			];

			if ( ! in_array( $id, self::OWN_TABS, true ) ) {
				$tab['url'] = admin_url( 'plugin-install.php?tab=' . rawurlencode( $id ) );
			}

			$list[] = $tab;
		}

		return $list;
	}

	/**
	 * Config.
	 *
	 * Nothing about the request: which list is showing is read from the URL by the app, so one
	 * config serves every view of the screen.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$can_upload = current_user_can( 'upload_plugins' );

		return [
			'title'         => $this->title(),
			'classicUrl'    => $this->get_classic_url(),
			'pluginsUrl'    => admin_url( 'plugins.php' ),
			'tabs'          => self::get_tabs(),
			'directoryPath' => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_PLUGIN_DIRECTORY,
			'updatePath'    => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_PLUGINS . '/update',
			'perPage'       => PluginDirectoryController::PER_PAGE,
			'favoritesUser' => (string) get_user_option( 'wporg_favorites' ),
			'upload'        => $can_upload
				? [
					'action' => self_admin_url( 'update.php?action=upload-plugin' ),
					'nonce'  => wp_create_nonce( 'plugin-upload' ),
				]
				: null,
		];
	}
}
