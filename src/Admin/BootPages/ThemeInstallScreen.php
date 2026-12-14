<?php
/**
 * Appearance → Add Theme as a boot page, rendered in place on `theme-install.php`.
 *
 * The directory's lists (Popular, Latest, Block Themes, Favorites), search by keyword, author or
 * tag, the Feature Filter, a theme's details, and install and activate without leaving the page.
 * The lists, the details and the install come from `REST\ThemeDirectoryController`, which asks
 * `themes_api()` and `Theme_Upgrader` as the classic screen's ajax handlers do. Activating is
 * `REST\ThemesController`'s route, shared with the Themes screen.
 *
 * Uploading a zip is core's own: the dialog posts the same form, with the same field and nonce,
 * to `update.php?action=upload-theme`, so core's progress screen, its "replace the installed
 * version?" step and its filesystem credentials form are untouched.
 *
 * What stays classic: any tab a plugin adds through `install_themes_tabs`, which core draws on
 * `theme-install.php?tab=…`.
 *
 * Not on multisite: there the site admin's screen redirects to the network admin.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\REST\ThemeDirectoryController;

/**
 * ThemeInstallScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ThemeInstallScreen extends AbstractInPlaceScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'theme-install.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_THEME_INSTALL;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Add Themes' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-theme-install';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignThemeInstall';
	}

	/**
	 * Under Appearance.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'themes.php';
	}

	/**
	 * As the classic screen asks.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'install_themes';
	}

	/**
	 * Single sites only; on a network, themes are installed from the network admin.
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return ! is_multisite();
	}

	/**
	 * The directory and the upload form. A tab a plugin added stays classic.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : '';

		return '' === $tab || 'upload' === $tab;
	}

	/**
	 * The lists on offer, in the classic screen's order, then any tab a plugin added.
	 *
	 * Core's filter only ever held `upload` and plugins' own tabs: the lists are fixed in the
	 * classic screen's markup. A plugin's tab is a link to the classic screen, where its
	 * `install_themes_{$tab}` callback draws it.
	 *
	 * @return array<int, array{id: string, label: string, url?: string}>
	 */
	private static function get_tabs(): array {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		$list = [
			[
				'id'    => 'popular',
				'label' => _x( 'Popular', 'themes' ),
			],
			[
				'id'    => 'new',
				'label' => _x( 'Latest', 'themes' ),
			],
			[
				'id'    => 'block-themes',
				'label' => _x( 'Block Themes', 'themes' ),
			],
			[
				'id'    => 'favorites',
				'label' => _x( 'Favorites', 'themes' ),
			],
		];

		/** This filter is documented in wp-admin/theme-install.php */
		$tabs = (array) apply_filters( 'install_themes_tabs', [ 'upload' => __( 'Upload Theme' ) ] ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		foreach ( $tabs as $id => $label ) {
			if ( 'upload' === $id ) {
				continue;
			}

			$list[] = [
				'id'    => (string) $id,
				'label' => wp_strip_all_tags( (string) $label ),
				'url'   => admin_url( 'theme-install.php?tab=' . rawurlencode( (string) $id ) ),
			];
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
		/** This filter is documented in wp-admin/theme-install.php */
		$tabs       = (array) apply_filters( 'install_themes_tabs', [ 'upload' => true ] ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.
		$can_upload = ! empty( $tabs['upload'] ) && current_user_can( 'upload_themes' );

		return [
			'title'         => $this->title(),
			'classicUrl'    => $this->get_classic_url(),
			'themesUrl'     => admin_url( 'themes.php' ),
			'tabs'          => self::get_tabs(),
			'features'      => ThemeDirectoryController::feature_groups(),
			'directoryPath' => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_THEME_DIRECTORY,
			'activatePath'  => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_THEMES . '/activate',
			'perPage'       => ThemeDirectoryController::PER_PAGE,
			'favoritesUser' => (string) get_user_option( 'wporg_favorites' ),
			'upload'        => $can_upload
				? [
					'action' => self_admin_url( 'update.php?action=upload-theme' ),
					'nonce'  => wp_create_nonce( 'theme-upload' ),
				]
				: null,
		];
	}
}
