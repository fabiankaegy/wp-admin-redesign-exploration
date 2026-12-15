<?php
/**
 * Tools → Import as a boot page, rendered in place on `import.php`.
 *
 * The same importers the classic screen lists, worked out the same way: everything registered
 * with `register_importer()`, plus the popular importers from WordPress.org (`wp_get_popular_importers()`,
 * cached by core) that are not registered yet. Each is a card with the one thing to do next:
 * install it, or run it. Installing is core's `POST /wp/v2/plugins`; running an importer that is
 * installed but not active activates it through `/wp/v2/plugins/<plugin>` first, then opens
 * `admin.php?import=<id>`, as the classic screen's "Run Importer" link does.
 *
 * The importers themselves (`admin.php?import=<id>`) are the plugins' own screens and stay
 * classic; `ImporterFrame` gives them a way back here. What plugins print on `import_filters` is
 * adopted under the cards.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use AdminRedesign\Settings;

/**
 * ImportScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ImportScreen extends AbstractInPlaceScreen {

	/**
	 * Id of the element holding what plugins print on `import_filters`.
	 *
	 * @var string
	 */
	public const LEGACY_ELEMENT_ID = 'admin-redesign-import-filters';

	/**
	 * Transient caching the importers' icons from WordPress.org, by plugin slug.
	 *
	 * @var string
	 */
	private const ICONS_TRANSIENT = 'admin_redesign_importer_icons';

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'import.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_IMPORT;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Import' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Boot page.
	 *
	 * @return string
	 */
	protected function page_slug(): string {
		return 'admin-redesign-import';
	}

	/**
	 * Config global.
	 *
	 * @return string
	 */
	protected function config_var(): string {
		return 'adminRedesignImport';
	}

	/**
	 * Under Tools.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'tools.php';
	}

	/**
	 * As the classic screen asks.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'import';
	}

	/**
	 * Send a link to a popular importer by its plugin's name to the id it registers under
	 * (`movabletype` is registered as `mt`), as the classic screen does before it prints anything.
	 *
	 * @return void
	 */
	public function take_over(): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$invalid = isset( $_GET['invalid'] ) ? sanitize_key( wp_unslash( $_GET['invalid'] ) ) : '';

		if ( '' !== $invalid && $this->should_take_over() && current_user_can( 'install_plugins' ) ) {
			$popular = wp_get_popular_importers();
			$id      = (string) ( $popular[ $invalid ]['importer-id'] ?? '' );

			if ( '' !== $id && $id !== $invalid ) {
				wp_safe_redirect( admin_url( 'admin.php?import=' . $id ) );
				exit;
			}
		}

		parent::take_over();
	}

	/**
	 * What plugins print at the end of the classic screen.
	 *
	 * @return void
	 */
	protected function render_server_markup(): void {
		ob_start();
		/** This action is documented in wp-admin/import.php */
		do_action( 'import_filters' ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core's own hook.
		$output = (string) ob_get_clean();

		if ( '' === trim( $output ) ) {
			return;
		}
		?>
		<div id="<?php echo esc_attr( self::LEGACY_ELEMENT_ID ); ?>" class="admin-redesign-legacy-settings" hidden>
			<?php LegacySection::render_split( $output, __( 'More import options', 'admin-redesign-exploration' ) ); ?>
		</div>
		<?php
	}

	/**
	 * Where a plugin's details open: the Add Plugins screen's drawer, over a search for importers,
	 * or the plugin's page on WordPress.org when that screen is classic.
	 *
	 * @param string $slug Directory slug.
	 *
	 * @return string
	 */
	private static function details_url( string $slug ): string {
		if ( ! Settings::is_enabled( Constants::SCREEN_PLUGIN_INSTALL ) || is_multisite() ) {
			return 'https://wordpress.org/plugins/' . rawurlencode( $slug ) . '/';
		}

		return add_query_arg(
			'p',
			rawurlencode( '/?tab=search&s=importer&type=tag&plugin=' . rawurlencode( $slug ) ),
			admin_url( 'plugin-install.php' )
		);
	}

	/**
	 * Icon URLs for the importer plugins on WordPress.org, by slug.
	 *
	 * The popular-importers feed carries no icons, so they come from the plugin directory. Core's
	 * importers are all published by `wordpressdotorg`, so one `query_plugins` request covers them;
	 * any other slug is asked for on its own. Cached for a week, like core caches the feed itself.
	 * A failed request is cached for an hour and the cards keep their initials tiles meanwhile.
	 *
	 * @param string[] $slugs Plugin slugs.
	 *
	 * @return array<string, string>
	 */
	private static function get_icons( array $slugs ): array {
		$slugs  = array_values( array_unique( array_filter( $slugs ) ) );
		$cached = get_site_transient( self::ICONS_TRANSIENT );
		$cached = is_array( $cached ) ? $cached : [];

		if ( empty( $slugs ) || ! array_diff( $slugs, array_keys( $cached ) ) ) {
			return $cached;
		}

		require_once ABSPATH . 'wp-admin/includes/plugin-install.php';

		$args  = [
			'per_page' => 100,
			'fields'   => [
				'icons'             => true,
				'short_description' => false,
				'description'       => false,
				'sections'          => false,
				'tested'            => false,
				'requires'          => false,
				'rating'            => false,
				'ratings'           => false,
				'downloaded'        => false,
				'last_updated'      => false,
				'homepage'          => false,
				'tags'              => false,
			],
		];
		$icons = [];
		$found = false;
		$batch = plugins_api( 'query_plugins', [ 'author' => 'wordpressdotorg' ] + $args );

		if ( ! is_wp_error( $batch ) ) {
			$found = true;

			foreach ( (array) ( $batch->plugins ?? [] ) as $plugin ) {
				$plugin = (array) $plugin;

				if ( ! empty( $plugin['slug'] ) ) {
					$icons[ $plugin['slug'] ] = self::pick_icon( (array) ( $plugin['icons'] ?? [] ) );
				}
			}
		}

		foreach ( array_diff( $slugs, array_keys( $icons ) ) as $slug ) {
			$info = plugins_api( 'plugin_information', [ 'slug' => $slug ] + $args );

			if ( ! is_wp_error( $info ) ) {
				$found          = true;
				$icons[ $slug ] = self::pick_icon( (array) ( $info->icons ?? [] ) );
			}
		}

		if ( ! $found ) {
			set_site_transient( self::ICONS_TRANSIENT, $cached, HOUR_IN_SECONDS );
			return $cached;
		}

		// Remember every slug asked for, so one without an icon is not asked for again.
		$icons += array_fill_keys( $slugs, '' );
		set_site_transient( self::ICONS_TRANSIENT, $icons, WEEK_IN_SECONDS );

		return $icons;
	}

	/**
	 * The sharpest icon the directory has: SVG, then 2x, then 1x. Not the generated pattern a
	 * plugin without an icon gets: the initials tile reads better beside real icons.
	 *
	 * @param array<string, string> $icons The directory's `icons` field.
	 *
	 * @return string
	 */
	private static function pick_icon( array $icons ): string {
		return (string) ( $icons['svg'] ?? $icons['2x'] ?? $icons['1x'] ?? '' );
	}

	/**
	 * The importers, as the classic screen lists them, alphabetically.
	 *
	 * `state` is what can happen next: `run` (registered, so its screen exists), `activate`
	 * (installed, not active: running it activates it first) or `install`.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function get_importers(): array {
		$popular = current_user_can( 'install_plugins' ) ? wp_get_popular_importers() : [];
		$items   = [];
		// Core prints both as HTML; the cards show text.
		$text = static fn ( $value ): string => html_entity_decode( wp_strip_all_tags( (string) $value ), ENT_QUOTES, get_bloginfo( 'charset' ) );

		// Null until something registers an importer.
		// The plugin behind each importer id, for the icons (the feed knows it for core's own).
		$slug_by_id = [];
		foreach ( wp_get_popular_importers() as $key => $data ) {
			$slug = (string) ( $data['plugin-slug'] ?? '' );

			$slug_by_id[ (string) $key ] = $slug;
			$slug_by_id[ (string) ( $data['importer-id'] ?? $key ) ] = $slug;
		}

		foreach ( (array) get_importers() as $id => $data ) {
			$items[ (string) $id ] = [
				'id'          => (string) $id,
				'name'        => $text( $data[0] ?? $id ),
				'description' => $text( $data[1] ?? '' ),
				'state'       => 'run',
				'slug'        => $slug_by_id[ (string) $id ] ?? '',
				'plugin'      => '',
			];
		}

		foreach ( $popular as $key => $data ) {
			$id   = (string) ( $data['importer-id'] ?? $key );
			$slug = (string) ( $data['plugin-slug'] ?? '' );

			if ( isset( $items[ (string) $key ] ) || isset( $items[ $id ] ) || '' === $slug ) {
				continue;
			}

			$plugin = '';

			// Installed, not active: what the classic screen checks for its activate link.
			if ( file_exists( WP_PLUGIN_DIR . '/' . $slug ) ) {
				$files = get_plugins( '/' . $slug );

				if ( ! empty( $files ) ) {
					$plugin = $slug . '/' . array_key_first( $files );
				}
			}

			$items[ $id ] = [
				'id'          => $id,
				'name'        => $text( $data['name'] ?? $id ),
				'description' => $text( $data['description'] ?? '' ),
				'state'       => '' !== $plugin ? 'activate' : 'install',
				'slug'        => $slug,
				// The REST API names a plugin by its file, without `.php`.
				'plugin'      => '' !== $plugin ? substr( $plugin, 0, -4 ) : '',
				'detailsUrl'  => '' === $plugin ? self::details_url( $slug ) : '',
			];
		}

		uasort( $items, static fn ( array $a, array $b ): int => strnatcasecmp( $a['name'], $b['name'] ) );

		$icons = self::get_icons( array_column( $items, 'slug' ) );

		foreach ( $items as $id => &$item ) {
			$item['runUrl'] = add_query_arg( 'import', $id, admin_url( 'admin.php' ) );
			$item['icon']   = $icons[ $item['slug'] ] ?? '';
		}
		unset( $item );

		return array_values( $items );
	}

	/**
	 * Config.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading, not writing.
		$invalid     = isset( $_GET['invalid'] ) ? sanitize_key( wp_unslash( $_GET['invalid'] ) ) : '';
		$can_install = current_user_can( 'install_plugins' ) && is_main_site();

		return [
			'title'             => $this->title(),
			'description'       => __( 'Bring posts, pages, comments and media in from another WordPress site or another platform. Pick the system your content is in.', 'admin-redesign-exploration' ),
			'docs'              => 'https://wordpress.org/documentation/article/tools-import-screen/',
			'classicUrl'        => $this->get_classic_url(),
			'importers'         => self::get_importers(),
			'canInstall'        => $can_install,
			'canActivate'       => current_user_can( 'activate_plugins' ),
			// On a network's other sites the classic screen sends people to the main site to install.
			'mainSiteUrl'       => is_multisite() && ! is_main_site() ? get_admin_url( get_main_site_id(), 'import.php' ) : '',
			'searchUrl'         => current_user_can( 'install_plugins' ) ? network_admin_url( 'plugin-install.php?tab=search&type=tag&s=importer' ) : '',
			'invalid'           => $invalid,
			'legacyElementId'   => self::LEGACY_ELEMENT_ID,
			'hasLegacySections' => (bool) has_action( 'import_filters' ),
		];
	}
}
