<?php
/**
 * The Media screen: a DataViews library over the site's attachments.
 *
 * Replaces the `upload.php` Media Library. One screen per site, so this is its own module rather
 * than a list in the post type registry: an attachment is a post, but nothing else about the
 * screen is a post list. It uploads, it previews, and its rows are files.
 *
 * Reads and writes go through core's own `/wp/v2/media`, and the fields and actions come from
 * core's entity registries, so a field or action another plugin registers for attachments shows up
 * here with no code. Uploads go through `@wordpress/upload-media`, the same client-side queue the
 * block editor uses, which is why this screen is cross-origin isolated when the browser allows it.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\BootPreload;
use AdminRedesign\Admin\SubmenuRewriter;
use AdminRedesign\Constants;
use AdminRedesign\Settings;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use AdminRedesign\Providers\MetaSchema;
use WP_Taxonomy;

/**
 * MediaScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class MediaScreen implements ModuleInterface {

	use Module;

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = Constants::MEDIA_PAGE_SLUG . '-wp-admin';

	/**
	 * Window global carrying the config payload.
	 *
	 * @var string
	 */
	public const CONFIG_VAR = 'adminRedesignMedia';

	/**
	 * Parent menu this page hangs off: core's own Media menu.
	 *
	 * @var string
	 */
	public const PARENT_SLUG = 'upload.php';

	/**
	 * The capability that gates the whole screen, matching core's Media menu.
	 *
	 * @var string
	 */
	public const CAPABILITY = 'upload_files';

	/**
	 * Query args on `upload.php` that mean the request is not a plain library view.
	 *
	 * `mode` asks for the classic grid or list by name, and `item` deep-links the classic grid's
	 * attachment overlay. The rest are the classic list table's bulk actions, their results, and
	 * its filters, all of which only that table can answer.
	 *
	 * @var string[]
	 */
	private const CLASSIC_OPERATION_ARGS = [
		'mode',
		'item',
		'action',
		'action2',
		'delete_all',
		'media',
		'_wpnonce',
		'deleted',
		'trashed',
		'untrashed',
		'attached',
		'detached',
		'message',
		'posted',
		'found_post_id',
		'attachment-filter',
		'post_mime_type',
		'filter_action',
		'm',
		's',
		'paged',
		'orderby',
		'order',
		'author',
	];

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return is_admin() && ! is_network_admin() && self::is_boot_supported();
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		if ( ! Settings::is_enabled( Constants::SCREEN_MEDIA ) ) {
			return;
		}

		// @phpstan-ignore return.void (the method also serves direct callers that use its return value; the action discards it)
		add_action( 'admin_menu', [ $this, 'add_menu_page' ] );
		add_action( 'admin_menu', [ $this, 'rewrite_menu_destination' ], 1000 );
		add_action( 'load-upload.php', [ $this, 'redirect_classic_list' ] );
		add_filter( 'submenu_file', [ $this, 'filter_submenu_file' ] );
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ], 10, 2 );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'enqueue_config' ] );
		add_filter( BootPreload::preload_filter( self::HANDLE ), [ $this, 'preload_first_batch' ] );
	}

	/**
	 * Register the submenu page, returning the hook suffix core assigned it.
	 *
	 * @return string Hook suffix, or an empty string when the registration did not happen.
	 */
	public function add_menu_page(): string {
		$hook_suffix = add_submenu_page(
			self::PARENT_SLUG,
			__( 'Media Library', 'admin-redesign-exploration' ),
			__( 'Library', 'admin-redesign-exploration' ),
			self::CAPABILITY,
			Constants::MEDIA_PAGE_SLUG,
			[ $this, 'render_page' ]
		);

		if ( ! is_string( $hook_suffix ) ) {
			return '';
		}

		// Headers have to go out before the page renders, and `load-{hook}` is the last hook
		// that is both this page's own and early enough.
		add_action( 'load-' . $hook_suffix, [ $this, 'set_up_cross_origin_isolation' ] );

		return $hook_suffix;
	}

	/**
	 * Point core's "Library" submenu item at this screen.
	 *
	 * @return void
	 */
	public function rewrite_menu_destination(): void {
		SubmenuRewriter::rewrite(
			self::PARENT_SLUG,
			self::PARENT_SLUG,
			[
				'pageSlug'  => Constants::MEDIA_PAGE_SLUG,
				'menuTitle' => __( 'Library', 'admin-redesign-exploration' ),
				'pageTitle' => __( 'Media Library', 'admin-redesign-exploration' ),
			]
		);
	}

	/**
	 * Keep the repointed "Library" item highlighted while this page is showing.
	 *
	 * @param string $submenu_file Submenu file core resolved.
	 *
	 * @return string
	 */
	public function filter_submenu_file( $submenu_file ) {
		return $this->is_requested() ? Constants::MEDIA_PAGE_SLUG : $submenu_file;
	}

	/**
	 * Send classic `upload.php` traffic to this screen.
	 *
	 * @see PluginsScreen::redirect_classic_list() For the shape of the guard set, which is the same.
	 *
	 * @return void
	 */
	public function redirect_classic_list(): void {
		// WP-CLI can load the admin side (`context: admin`), which fires this hook. A redirect
		// there ends the command without a word.
		if ( defined( 'WP_CLI' ) && WP_CLI ) {
			return;
		}

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- reading, not writing; a redirect off a GET needs no nonce.
		if ( isset( $_SERVER['REQUEST_METHOD'] ) && 'POST' === strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) ) {
			return;
		}

		if ( ! empty( $_GET['page'] ) ) {
			return;
		}

		if ( isset( $_GET['classic'] ) && '1' === sanitize_key( wp_unslash( $_GET['classic'] ) ) ) {
			return;
		}

		foreach ( self::CLASSIC_OPERATION_ARGS as $arg ) {
			if ( isset( $_GET[ $arg ] ) ) {
				return;
			}
		}
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		if ( ! current_user_can( self::CAPABILITY ) ) {
			return;
		}

		wp_safe_redirect( self::get_page_url() );
		exit;
	}

	/**
	 * Make the page cross-origin isolated, so uploads can be processed in the browser.
	 *
	 * Client-side media processing runs libvips as WebAssembly, which needs `SharedArrayBuffer`,
	 * which needs an isolated page. Core sends the header for its own media screens by screen
	 * id, and this page is not one of them, so it asks for the same header itself. Where the
	 * browser does not honour it (anything but Chromium 137+), nothing is sent and uploads are
	 * processed on the server as they always were.
	 *
	 * @return void
	 */
	public function set_up_cross_origin_isolation(): void {
		if ( ! self::is_client_side_processing_available() || ! current_user_can( self::CAPABILITY ) ) {
			return;
		}

		wp_send_document_isolation_policy_header();
	}

	/**
	 * Whether this WordPress and this request can process media in the browser at all.
	 *
	 * @return bool
	 */
	private static function is_client_side_processing_available(): bool {
		return function_exists( 'wp_is_client_side_media_processing_enabled' )
			&& function_exists( 'wp_send_document_isolation_policy_header' )
			&& wp_is_client_side_media_processing_enabled();
	}

	/**
	 * Admin URL of this screen.
	 *
	 * @return string
	 */
	public static function get_page_url(): string {
		return admin_url( self::PARENT_SLUG . '?page=' . Constants::MEDIA_PAGE_SLUG );
	}

	/**
	 * The classic library with the escape hatch already on it.
	 *
	 * @return string
	 */
	public static function get_classic_url(): string {
		return admin_url( 'upload.php?classic=1' );
	}

	/**
	 * Render the mount point, or an explanation on a build without the boot module.
	 *
	 * @return void
	 */
	public function render_page(): void {
		if ( ! self::is_boot_supported() ) {
			$this->render_unsupported_notice();
			return;
		}

		admin_redesign_admin_redesign_media_wp_admin_render_page();
	}

	/**
	 * Explain the situation and point at the classic library, which is fully functional.
	 *
	 * @return void
	 */
	private function render_unsupported_notice(): void {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Media Library', 'admin-redesign-exploration' ); ?></h1>
			<div class="notice notice-warning inline">
				<p>
					<?php
					esc_html_e(
						'This screen needs the WordPress admin application framework, which this version of WordPress does not provide.',
						'admin-redesign-exploration'
					);
					?>
				</p>
				<p>
					<a href="<?php echo esc_url( self::get_classic_url() ); ?>">
						<?php esc_html_e( 'Use the classic media library instead', 'admin-redesign-exploration' ); ?>
					</a>
				</p>
			</div>
		</div>
		<?php
	}

	/**
	 * Whether the current request is this page.
	 *
	 * @return bool
	 */
	private function is_requested(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the current screen's own page slug.
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		return Constants::MEDIA_PAGE_SLUG === $page;
	}

	/**
	 * The runtime configuration payload the app reads.
	 *
	 * Nothing row-shaped: attachments come from core-data over REST. What is here is what that
	 * response cannot carry: how to upload, which kinds of file exist, and what else is
	 * registered on attachments that the screen should offer.
	 *
	 * @return array<string, mixed>
	 */
	private function get_app_config(): array {
		return [
			'pageSlug'      => Constants::MEDIA_PAGE_SLUG,
			'pageTitle'     => __( 'Media Library', 'admin-redesign-exploration' ),
			'classicUrl'    => self::get_classic_url(),
			'adminUrl'      => admin_url(),
			'perPageMax'    => Constants::PER_PAGE_MAX,
			'currentUserId' => get_current_user_id(),
			'kinds'         => self::get_kinds(),
			'taxonomies'    => self::get_taxonomies(),
			'meta'          => self::get_meta_entries(),
			'upload'        => self::get_upload_settings(),
			'capabilities'  => [
				'upload' => current_user_can( self::CAPABILITY ),
			],
		];
	}

	/**
	 * The kinds of file the library can be narrowed to, as DataViews filter elements.
	 *
	 * Core's own grouping, from `get_post_mime_types()`: the same six the classic library's
	 * dropdown offers. Each carries the MIME types it stands for, because the REST route filters
	 * by MIME type and has no notion of "a document".
	 *
	 * @return array<int, array{value: string, label: string, mimeTypes: string[]}>
	 */
	public static function get_kinds(): array {
		$slugs = [ 'image', 'audio', 'video', 'document', 'spreadsheet', 'archive' ];
		$kinds = [];

		foreach ( array_values( get_post_mime_types() ) as $index => $labels ) {
			$pattern = (string) array_keys( get_post_mime_types() )[ $index ];
			$slug    = $slugs[ $index ] ?? sanitize_key( $pattern );

			$kinds[] = [
				'value'     => $slug,
				'label'     => (string) ( $labels[0] ?? $slug ),
				'mimeTypes' => self::expand_mime_pattern( $pattern ),
			];
		}

		return $kinds;
	}

	/**
	 * Turn one `get_post_mime_types()` key into the allowed MIME types it covers.
	 *
	 * A key is either a top-level type (`image`) or a comma-separated list of full types. The
	 * REST route only accepts types the site allows uploading, so anything else is dropped here
	 * rather than sent and silently ignored.
	 *
	 * @param string $pattern A `get_post_mime_types()` key.
	 *
	 * @return string[]
	 */
	private static function expand_mime_pattern( string $pattern ): array {
		$allowed = array_values( array_unique( get_allowed_mime_types() ) );

		if ( ! str_contains( $pattern, '/' ) ) {
			return array_values(
				array_filter( $allowed, static fn ( string $mime ): bool => str_starts_with( $mime, $pattern . '/' ) )
			);
		}

		return array_values( array_intersect( array_map( 'trim', explode( ',', $pattern ) ), $allowed ) );
	}

	/**
	 * Taxonomies registered on attachments, for a column, a filter and a form control each.
	 *
	 * Core registers none, so this is empty on a stock site. A site that registers a media
	 * category or tag gets it here with no further wiring, as long as it is in REST, which is
	 * where both the filter and the write go.
	 *
	 * @return array<int, array{slug: string, restBase: string, label: string, hierarchical: bool}>
	 */
	public static function get_taxonomies(): array {
		$taxonomies = [];

		foreach ( get_object_taxonomies( 'attachment', 'objects' ) as $taxonomy ) {
			if ( ! $taxonomy instanceof WP_Taxonomy || ! $taxonomy->show_in_rest || ! $taxonomy->show_ui ) {
				continue;
			}

			$taxonomies[] = [
				'slug'         => $taxonomy->name,
				'restBase'     => (string) ( $taxonomy->rest_base ?: $taxonomy->name ),
				'label'        => (string) $taxonomy->label,
				'hierarchical' => (bool) $taxonomy->hierarchical,
				'canAssign'    => current_user_can( $taxonomy->cap->assign_terms ),
			];
		}

		return $taxonomies;
	}

	/**
	 * Labelled, REST-visible attachment meta, for a column and a form control each.
	 *
	 * The same derivation the post lists use, so a photo credit registered with
	 * `register_post_meta( 'attachment', … )` becomes an editable field beside the caption.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function get_meta_entries(): array {
		$entries = [];

		foreach ( get_registered_meta_keys( 'post', 'attachment' ) as $meta_key => $args ) {
			$entry = MetaSchema::describe(
				(string) $meta_key,
				$args,
				static fn ( string $key, array $registration, array $schema ): bool =>
					! is_protected_meta( $key, 'post' ) && MetaSchema::has_label( $registration, $schema )
			);

			if ( null === $entry ) {
				continue;
			}

			$entries[] = MetaSchema::publish( $entry['fieldId'], $entry );

			if ( count( $entries ) >= MetaSchema::MAX_FIELDS ) {
				break;
			}
		}

		return $entries;
	}

	/**
	 * Everything the upload queue needs to know before the first file is dropped.
	 *
	 * `clientSide` is whether the page was actually isolated, not whether it could have been:
	 * the queue only resizes in the browser on a page where `SharedArrayBuffer` exists.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_upload_settings(): array {
		$settings = function_exists( 'wp_get_media_library_upload_settings' )
			? wp_get_media_library_upload_settings()
			: [
				'maxUploadFileSize' => max( 0, (int) wp_max_upload_size() ),
				'allowedMimeTypes'  => get_allowed_mime_types(),
			];

		$settings['clientSide'] = function_exists( 'wp_is_cross_origin_isolated_request' ) && wp_is_cross_origin_isolated_request();

		return $settings;
	}

	/**
	 * Whether the build's page for this screen is loaded.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( 'admin_redesign_admin_redesign_media_wp_admin_render_page' );
	}

	/**
	 * Boot the page on its own screen.
	 *
	 * @param bool   $is_ours   Whether the request is already the page's.
	 * @param string $requested The `?page=` query arg.
	 *
	 * @return bool
	 */
	public function is_current_page( bool $is_ours, string $requested ): bool {
		return $is_ours || Constants::MEDIA_PAGE_SLUG === $requested;
	}

	/**
	 * Drop core stylesheets that carry their own copy of DataViews' CSS, so the copy this
	 * page bundles is the only one.
	 *
	 * @param string[] $handles Style handles loaded ahead of the page's own.
	 *
	 * @return string[]
	 */
	public function filter_style_dependencies( array $handles ): array {
		return array_values( array_diff( $handles, [ 'wp-editor', 'wp-dataviews', 'wp-edit-post', 'wp-edit-site', 'wp-block-editor' ] ) );
	}

	/**
	 * Router search params that narrow the library. A view with any of them is not preloaded.
	 *
	 * @var string[]
	 */
	private const NARROWING_PARAMS = [ 's', 'kind', 'attached', 'author', 'author_exclude', 'after', 'before', 'modified_after', 'modified_before' ];

	/**
	 * Page sizes the screen offers (`PER_PAGE_SIZES` in `view-url.js`), the default first.
	 *
	 * @var int[]
	 */
	private const PER_PAGE_SIZES = [ 48, 24, 96 ];

	/**
	 * Fields `/wp/v2/media` can order by (`SORTABLE` in `view-url.js`), the default first.
	 *
	 * @var string[]
	 */
	private const SORTABLE = [ 'date', 'title', 'modified', 'author' ];

	/**
	 * Preload the library's first batch, so the first tiles do not wait for a request of their own.
	 *
	 * It was the last REST round trip before anything showed, and the only one left after the
	 * fields, actions and post types were preloaded. The path has to be the one core-data asks for,
	 * so this resolves the view the way `viewFromSearch()` and `viewToQuery()` in the app do: the
	 * URL's page size and sort, then the actor's remembered ones, then the defaults. apiFetch sorts
	 * a path's query args before it compares them, so their order here does not matter.
	 *
	 * Only the plain library is preloaded. A search or a filter is a smaller, rarer view, and a
	 * miss costs nothing but the work done here: the app asks the server as it would have. A
	 * plugin that changes the query through `adminRedesign.mediaQuery` misses the same way.
	 *
	 * @param array $paths Paths the page preloads.
	 *
	 * @return array
	 */
	public function preload_first_batch( $paths ): array {
		global $wpdb;

		$paths = is_array( $paths ) ? $paths : [];

		// Router search params live inside boot's `p` query arg: `p=/?orderby=title`.
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the requested view.
		$route = isset( $_GET['p'] ) && is_string( $_GET['p'] ) ? wp_unslash( $_GET['p'] ) : '';
		parse_str( (string) wp_parse_url( $route, PHP_URL_QUERY ), $search );

		foreach ( $search as $param => $value ) {
			if ( in_array( $param, self::NARROWING_PARAMS, true ) || str_starts_with( (string) $param, 'tax_' ) ) {
				return $paths;
			}
		}

		// `@wordpress/preferences` keeps every scope in one user meta row (see `ListScreen`).
		$preferences = get_user_meta( get_current_user_id(), $wpdb->get_blog_prefix() . 'persisted_preferences', true );
		$remembered  = is_array( $preferences ) ? ( $preferences['admin-redesign/dataviews'][ Constants::MEDIA_PAGE_SLUG ] ?? [] ) : [];
		$remembered  = is_array( $remembered ) ? $remembered : [];
		$sort        = is_array( $remembered['sort'] ?? null ) ? $remembered['sort'] : [];

		$per_page = self::pick( (int) ( $search['per_page'] ?? 0 ), (int) ( $remembered['perPage'] ?? 0 ), self::PER_PAGE_SIZES );
		$orderby  = self::pick( $search['orderby'] ?? '', $sort['field'] ?? '', self::SORTABLE );
		$order    = self::pick( $search['order'] ?? '', $sort['direction'] ?? '', [ 'desc', 'asc' ] );

		$paths[] = add_query_arg(
			[
				'context'  => 'edit',
				'_embed'   => 'author,wp:attached-to',
				'per_page' => min( $per_page, Constants::PER_PAGE_MAX ),
				'orderby'  => $orderby,
				'order'    => $order,
				'page'     => 1,
			],
			'/wp/v2/media'
		);

		return $paths;
	}

	/**
	 * The URL's value when it is allowed, then the remembered one, then the default.
	 *
	 * @param mixed $requested From the URL.
	 * @param mixed $stored    From the actor's preferences.
	 * @param array $allowed   Allowed values, the default first.
	 *
	 * @return mixed
	 */
	private static function pick( $requested, $stored, array $allowed ) {
		foreach ( [ $requested, $stored ] as $value ) {
			if ( in_array( $value, $allowed, true ) ) {
				return $value;
			}
		}

		return $allowed[0];
	}

	/**
	 * Hand the app its configuration as `window.adminRedesignMedia`. Runs on the page's `_init`.
	 *
	 * @return void
	 */
	public function enqueue_config(): void {
		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script

		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.' . self::CONFIG_VAR . ' = ' . wp_json_encode( $this->get_app_config(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);

		wp_enqueue_script( self::HANDLE . '-config' );
	}
}
