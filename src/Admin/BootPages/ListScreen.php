<?php
/**
 * One post type's DataViews list screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\BootPreload;
use AdminRedesign\Constants;
use AdminRedesign\Filters;
use AdminRedesign\Providers\MetaProvider;
use AdminRedesign\REST\EnterpriseSearch;
use AdminRedesign\REST\SavedFilters;
use WP_Post_Type;

/**
 * ListScreen.
 *
 * Instantiated once per registered list by Admin\ScreenManager, which is why this is NOT a
 * `ModuleInterface`: module auto-discovery builds exactly one instance of a class with no
 * constructor arguments, and this class needs one instance per post type, each carrying its
 * own config. The screen manager is the module; these are its pages.
 *
 * Every instance shares ONE generated page (`assets/js/admin-pages/admin-redesign-list/`,
 * registered by `dist/build.php`) and claims its own page slug for it — one bundle, N screens.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ListScreen {

	/**
	 * The page directory under `assets/js/admin-pages/`, shared by every list: one
	 * generated page (`dist/build.php`), served under each list's own slug.
	 *
	 * @var string
	 */
	public const PAGE_DIR = 'admin-redesign-list';

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = self::PAGE_DIR . '-wp-admin';

	/**
	 * Window global carrying the config payload.
	 *
	 * The same name on every list screen: only one list is ever on screen at a time, and a
	 * per-post-type global would make the client's config reader depend on the post type it
	 * is trying to read out of the config.
	 *
	 * @var string
	 */
	public const CONFIG_VAR = 'adminRedesignList';

	/**
	 * Window global carrying the preview canvas's block-editor settings, printed only alongside
	 * the editor stack (see `enqueue_editor_stack()`), so a table never pays for computing them.
	 *
	 * @var string
	 */
	public const PREVIEW_SETTINGS_VAR = 'adminRedesignListPreviewSettings';

	/**
	 * Query arg that asks for the editor stack on this request whatever the layout.
	 *
	 * The client fetches its own URL with it when a view first needs a preview and the page did
	 * not load the stack, then adds the scripts and styles that response has and the page lacks
	 * (`assets/js/admin-pages/admin-redesign-list/editor-stack.js`).
	 *
	 * @var string
	 */
	public const EDITOR_STACK_ARG = 'admin_redesign_editor';

	/**
	 * The most authors embedded in the config payload.
	 *
	 * The taxonomy provider's cap, one object type over and for the same reason: above it the
	 * author filter still offers "Mine", which is the value the classic list's own affordance
	 * carried and the one an editor reaches for.
	 *
	 * @var int
	 */
	public const MAX_AUTHOR_ELEMENTS = 250;

	/**
	 * Rows above which a list offers only the sorts an index serves (see `get_sort_limit()`).
	 *
	 * Every other sort (title, modified, author, menu order, a meta key) is outside the
	 * `type_status_date` index, so MySQL reads and sorts every row of the list to show the first
	 * twenty. On a few thousand rows nobody notices; at a few million the query runs past the
	 * database's time limit and the list comes back empty.
	 *
	 * @var int
	 */
	public const LARGE_LIST_ROWS = 100000;

	/**
	 * Page sizes the list offers (`PER_PAGE_SIZES` in `view-url.js`).
	 *
	 * @var int[]
	 */
	private const PER_PAGE_SIZES = [ 10, 20, 50, 100 ];

	/**
	 * The list config this screen renders.
	 *
	 * @var array<string, mixed>
	 */
	private array $config;

	/**
	 * Constructor.
	 *
	 * @param array<string, mixed> $config List config from the registry.
	 */
	public function __construct( array $config ) {
		$this->config = $config;
	}

	/**
	 * The post type this screen lists.
	 *
	 * @return string
	 */
	public function get_post_type(): string {
		return (string) ( $this->config['postType'] ?? 'post' );
	}

	/**
	 * The list config, as registered.
	 *
	 * @return array<string, mixed>
	 */
	public function get_config(): array {
		return $this->config;
	}

	/**
	 * Parent menu slug for a post type's list.
	 *
	 * A config may override it; otherwise the DataViews page hangs off the post type's own
	 * top-level menu, which is what makes it feel like a replacement for the classic list
	 * rather than a second place to look.
	 *
	 * @param string                    $post_type Post type slug.
	 * @param array<string, mixed>|null $config    Optional list config.
	 *
	 * @return string
	 */
	public static function get_parent_slug( string $post_type, ?array $config = null ): string {
		if ( ! empty( $config['menuParent'] ) ) {
			return (string) $config['menuParent'];
		}

		return 'post' === $post_type ? 'edit.php' : 'edit.php?post_type=' . $post_type;
	}

	/**
	 * Admin URL of a registered list's DataViews page.
	 *
	 * @param array<string, mixed> $config List config.
	 *
	 * @return string
	 */
	public static function get_page_url( array $config ): string {
		$post_type = (string) ( $config['postType'] ?? 'post' );
		$parent    = self::get_parent_slug( $post_type, $config );
		$separator = str_contains( $parent, '?' ) ? '&' : '?';

		return admin_url( $parent . $separator . 'page=' . (string) ( $config['pageSlug'] ?? '' ) );
	}

	/**
	 * The classic list URL with the escape hatch already on it.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function get_classic_url( string $post_type ): string {
		if ( 'post' === $post_type ) {
			return admin_url( 'edit.php?classic=1' );
		}

		return admin_url( 'edit.php?post_type=' . $post_type . '&classic=1' );
	}

	/**
	 * The capability that gates a post type's list, read from the post type itself.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function get_capability( string $post_type ): string {
		$post_type_object = get_post_type_object( $post_type );

		if ( $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->cap->edit_posts ) ) {
			return (string) $post_type_object->cap->edit_posts;
		}

		return 'edit_posts';
	}

	/**
	 * The post type's core REST base, for the actions that write through core endpoints.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function get_rest_base( string $post_type ): string {
		$post_type_object = get_post_type_object( $post_type );

		if ( $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->rest_base ) ) {
			return (string) $post_type_object->rest_base;
		}

		return $post_type;
	}

	/**
	 * Register the submenu page, returning the hook suffix core assigned it.
	 *
	 * @return string Hook suffix, or an empty string when the registration was filtered away.
	 */
	public function add_menu_page(): string {
		$page_title = (string) $this->config['pageTitle'];
		$menu_title = (string) $this->config['menuTitle'];

		if ( '' === $page_title ) {
			$page_title = $menu_title;
		}

		if ( '' === $menu_title ) {
			$menu_title = $page_title;
		}

		$hook_suffix = add_submenu_page(
			self::get_parent_slug( $this->get_post_type(), $this->config ),
			$page_title,
			$menu_title,
			self::get_capability( $this->get_post_type() ),
			(string) $this->config['pageSlug'],
			[ $this, 'render_page' ]
		);

		return is_string( $hook_suffix ) ? $hook_suffix : '';
	}

	/**
	 * Render the mount point, or an explanation on a build without the boot module.
	 *
	 * Unreachable in practice — the screen manager does not register the page at all
	 * without boot support — but a page whose render callback assumes its assets loaded is
	 * a page that renders a blank rectangle the day that assumption breaks.
	 *
	 * @return void
	 */
	public function render_page(): void {
		if ( ! function_exists( 'admin_redesign_admin_redesign_list_wp_admin_render_page' ) ) {
			$this->render_unsupported_notice();
			return;
		}

		admin_redesign_admin_redesign_list_wp_admin_render_page();
	}

	/**
	 * Explain the situation and point at the classic list, which is fully functional.
	 *
	 * @return void
	 */
	private function render_unsupported_notice(): void {
		?>
		<div class="wrap">
			<h1><?php echo esc_html( (string) $this->config['pageTitle'] ); ?></h1>
			<div class="notice notice-warning inline">
				<p>
					<?php
					esc_html_e(
						'This list needs the WordPress admin application framework, which this version of WordPress does not provide.',
						'admin-redesign-exploration'
					);
					?>
				</p>
				<p>
					<a href="<?php echo esc_url( self::get_classic_url( $this->get_post_type() ) ); ?>">
						<?php esc_html_e( 'Use the classic list instead', 'admin-redesign-exploration' ); ?>
					</a>
				</p>
			</div>
		</div>
		<?php
	}

	/**
	 * Page slug for the boot machinery — unique per list.
	 *
	 * @return string
	 */
	protected function get_page_slug(): string {
		return (string) ( $this->config['pageSlug'] ?? Constants::PAGE_SLUG_PREFIX . $this->get_post_type() );
	}

	/**
	 * The runtime configuration payload the list route reads.
	 *
	 * Everything the client needs that is not a row. Run through the config filter last, so
	 * a provider can add to it, override a derived value, or drop one it knows is wrong.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$post_type        = $this->get_post_type();
		$post_type_object = get_post_type_object( $post_type );

		$config = [
			'postType'             => $post_type,
			'pageSlug'             => (string) $this->config['pageSlug'],
			'pageTitle'            => (string) $this->config['pageTitle'],
			'menuTitle'            => (string) $this->config['menuTitle'],
			'singularLabel'        => $this->get_singular_label(),
			// Core's collection route: the rows are core records (see `REST\CoreListBridge`).
			'restPath'             => '/wp/v2/' . self::get_rest_base( $post_type ),
			'savedFiltersPath'     => '/' . Constants::REST_NAMESPACE . '/' . Constants::REST_ROUTE_SAVED_FILTERS,
			// The core collection endpoint the trash action writes through.
			'restBase'             => self::get_rest_base( $post_type ),
			'classicUrl'           => self::get_classic_url( $post_type ),
			'newUrl'               => $this->get_new_url(),
			'hideDefaultNewButton' => ! empty( $this->config['hideDefaultNewButton'] ),
			'statuses'             => self::get_status_elements(),
			'authors'              => self::get_author_elements( $post_type ),
			// The views row above the list: whose "Mine" it is, and how many rows each status holds.
			'currentUserId'        => (string) get_current_user_id(),
			'statusCounts'         => self::get_status_counts( $post_type ),
			// Filled in by Providers\TaxonomyProvider through the config filter.
			'taxonomies'           => [],
			// Filled in by Providers\LegacyColumnsProvider through the config filter.
			'legacyColumns'        => [],
			// Filled in by Providers\DateProvider through the config filter.
			'dates'                => [],
			// Both filled in by Providers\PostAttributesProvider through the config filter.
			'supportsSticky'       => false,
			'supportsComments'     => false,
			'hierarchical'         => is_post_type_hierarchical( $post_type ),
			'supportsThumbnail'    => post_type_supports( $post_type, 'thumbnail' ),
			'perPageDefault'       => Constants::PER_PAGE_DEFAULT,
			'perPageMax'           => Constants::PER_PAGE_MAX,
			// A large list offers only the sorts an index serves; see get_sort_limit().
			'sortLimit'            => self::get_sort_limit( $post_type ),
			// The first page of saved sets rides along, so the shelf has content without a
			// request on mount; the hook re-reads from REST after any write.
			'savedFilters'         => SavedFilters::get_for_post_type( get_current_user_id(), $post_type ),
			'adminUrl'             => admin_url(),
			// WordPress 7.1's entity view configuration, verbatim — see get_view_config().
			'viewConfig'           => self::get_view_config( $post_type ),

			/*
			 * The split view's preview canvas. A block theme is what makes a TEMPLATE-wrapped
			 * preview possible at all — on a classic theme there is no `wp_template` to resolve,
			 * so the canvas falls back to previewing the content on its own.
			 */
			'isBlockTheme'         => function_exists( 'wp_is_block_theme' ) && wp_is_block_theme(),

			/*
			 * The two pages whose template is decided by a site option rather than by the
			 * template hierarchy. Core's own resolver reads them through private core-data
			 * selectors; they are two `get_option()` calls here, so the client can reproduce the
			 * same answer with public selectors only.
			 */
			'frontPageId'          => 'page' === get_option( 'show_on_front' ) ? (int) get_option( 'page_on_front' ) : 0,
			'postsPageId'          => (int) get_option( 'page_for_posts' ),
			'capabilities'         => [
				'edit'   => current_user_can( self::get_capability( $post_type ) ),
				'delete' => $post_type_object instanceof WP_Post_Type
					&& ! empty( $post_type_object->cap->delete_posts )
					&& current_user_can( (string) $post_type_object->cap->delete_posts ),
			],
		];

		/** This filter is documented in src/Filters.php */
		$filtered = apply_filters( Filters::CONFIG, $config, $post_type );

		return is_array( $filtered ) ? $filtered : $config;
	}

	/**
	 * The block-editor settings the split view's preview canvas needs, and nothing else.
	 *
	 * `get_block_editor_settings()` is a large payload — block patterns, categories, allowed
	 * block types, the lot — and printing all of it into a list screen would be a page-weight
	 * regression for a feature that only draws a preview. Four keys carry the whole visual
	 * result: `styles` is what `BlockPreview` renders inside its iframe, `__experimentalFeatures`
	 * is the theme.json feature set block supports read, `__unstableResolvedAssets` is the
	 * registered blocks' own stylesheets, which is what stops the canvas rendering unstyled, and
	 * `__experimentalBlockBindingsSupportedAttributes` is which attributes a block binding may
	 * fill: without it no binding applies, and a Post Date draws today instead of the post's date.
	 *
	 * @return array<string, mixed>
	 */
	private static function get_preview_settings(): array {
		if ( ! function_exists( 'get_block_editor_settings' ) || ! class_exists( 'WP_Block_Editor_Context' ) ) {
			return [];
		}

		// The site-editor context, because that is the canvas this preview is imitating: it is
		// what resolves global styles into `styles` rather than post-editor-scoped styles.
		$settings = get_block_editor_settings( [], new \WP_Block_Editor_Context( [ 'name' => 'core/edit-site' ] ) );

		return array_intersect_key(
			$settings,
			array_flip( [ 'styles', '__experimentalFeatures', '__unstableResolvedAssets', '__experimentalBlockBindingsSupportedAttributes' ] )
		);
	}

	/**
	 * Load what a preview canvas needs: the block editor, the registered blocks and their editor
	 * assets, and the canvas's settings. Only on a request that previews (`wants_editor_stack()`).
	 *
	 * It registers the block types in JavaScript too, so the canvas can render them.
	 * Enqueuing `wp-block-library` is NOT enough, and the failure is silent. The handle only
	 * DEFINES the block types — `wp.blockLibrary.registerCoreBlocks` is a function nobody calls
	 * unless the screen calls it, because every screen that normally wants it (the post editor,
	 * the site editor) calls it from its own bootstrap. On a screen that just depends on the
	 * handle, `wp.blocks.getBlockTypes()` stays empty, and `parse()` then drops every node it
	 * cannot resolve: `createBlockWithFallback()` needs either a registered type or an
	 * unregistered-type handler, and with neither it returns nothing. So 1,800 characters of
	 * perfectly valid block markup parse to `[]` and the canvas reports "no content to preview".
	 *
	 * The inline script goes on `wp-block-library` in the `after` position rather than on our own
	 * carrier handle, because position in the dependency graph is the point: it runs the instant
	 * that handle evaluates, which is BEFORE any plugin bundle that depends on it. Those bundles
	 * call `registerBlockStyle( 'core/button', … )` at load time, and against an empty registry
	 * that warns "Block type not found" and silently drops the style — so registering here is
	 * also what makes third-party block styles apply inside the preview.
	 *
	 * `registerCoreBlocks()` additionally calls `setUnregisteredTypeHandlerName( 'core/missing' )`,
	 * which is what turns a block this screen genuinely does not have from a dropped node into a
	 * visible placeholder. Losing content silently is the worse failure of the two.
	 *
	 * @return void
	 */
	private function enqueue_editor_stack(): void {
		if ( ! function_exists( 'get_block_editor_settings' ) || ! class_exists( 'WP_Block_Editor_Context' ) ) {
			return;
		}

		wp_enqueue_script( 'wp-block-library' );

		/*
		 * The canvas's settings ride with the stack rather than in the config payload, so a list
		 * that never previews never runs `get_block_editor_settings()`. Their own handle, so a
		 * page that fetches the stack later picks them up with it.
		 */
		wp_register_script( self::HANDLE . '-preview-settings', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			self::HANDLE . '-preview-settings',
			'window.' . self::PREVIEW_SETTINGS_VAR . ' = ' . wp_json_encode( self::get_preview_settings(), JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-preview-settings' );

		/*
		 * Guarded on `core/paragraph` rather than on a flag of our own: any other screen or
		 * plugin that already registered the core blocks has necessarily registered that one, and
		 * re-registering warns on every block.
		 */
		wp_add_inline_script(
			'wp-block-library',
			'( function() {
				if ( ! window.wp || ! wp.blocks || ! wp.blockLibrary || ! wp.blockLibrary.registerCoreBlocks ) {
					return;
				}
				if ( wp.blocks.getBlockType( \'core/paragraph\' ) ) {
					return;
				}
				wp.blockLibrary.registerCoreBlocks();
			} )();',
			'after'
		);

		/*
		 * `.block-editor-block-preview__container` / `__content` come from here — the scaled,
		 * clipped wrapper `BlockPreview` renders its iframe inside. Without it the canvas has no
		 * dimensions. Exempt from `filter_style_dependencies()` on purpose: that list is about
		 * stylesheets bundling a SECOND copy of the DataViews CSS, and `wp-block-editor` has no
		 * DataViews rules at all (`wp-editor` and the two edit-* handles are the ones that do).
		 */
		wp_enqueue_style( 'wp-block-editor' );

		/*
		 * Fired deliberately on a screen that is not the block editor: the preview canvas IS a
		 * block editor render, and without this a project's own blocks are missing from it. The
		 * stylesheets it pulls in are why `filter_style_dependencies()` exists and why this page's own
		 * CSS matches upstream specificity rather than relying on load order.
		 *
		 * Wrapped so registered blocks' OWN editor scripts and styles (a theme's own header or
		 * footer blocks inside its template parts) enqueue too — see
		 * `with_full_block_assets()` for why two core gates, not one, stand in the way of that.
		 */
		$this->with_full_block_assets(
			static function (): void {
				do_action( 'enqueue_block_editor_assets' );
			}
		);
	}

	/**
	 * Make wp-admin's own media frame available, but only where something can open it.
	 *
	 * The quick-edit panel's attachment control opens `wp.media` — the uploader every other admin
	 * screen uses — rather than shipping a second picker or a bespoke REST upload path. `wp.media`
	 * is a classic script, not an importable package, so it is on the page only if this screen asks
	 * for it.
	 *
	 * Gated on the post type actually having an attachment field, because the cost is real: the
	 * frame is the whole Backbone media stack — models, views, plupload, underscore — and a list of
	 * posts with no image meta has nothing to point it at. `wp_enqueue_media()` is itself a no-op
	 * when the frame is already enqueued, so the guard is about screens that would otherwise pay
	 * for it, not about calling twice.
	 *
	 * @return void
	 */
	private function enqueue_media_frame(): void {
		if ( ! MetaProvider::has_attachment_field( $this->get_post_type() ) ) {
			return;
		}

		wp_enqueue_media();
	}

	/**
	 * Run a callback with core's on-demand block-asset gates lifted, so every registered block's
	 * OWN editor script and style enqueue for the duration of the call — not just core's.
	 *
	 * Two separate core checks stand between a registered block's `editorScript` and this screen,
	 * both read inside `wp_enqueue_registered_block_scripts_and_styles()` (hooked to
	 * `enqueue_block_editor_assets` since WordPress 5.0):
	 *
	 * 1. `wp_should_load_block_assets_on_demand()` — true by default on a block theme since
	 *    WordPress 6.8, which makes that function return before enqueuing ANYTHING, editor or
	 *    front-end, the moment it is true. This is the gate the plugin's readme originally
	 *    documented as the whole fix.
	 * 2. `wp_should_load_block_editor_scripts_and_styles()` — gates the EDITOR half specifically
	 *    (`editor_script_handles` / `editor_style_handles`, which is where a block with only an
	 *    `editorScript` keeps its script). It reads
	 *    `$current_screen->is_block_editor()`, which core only sets true for `post.php` /
	 *    `post-new.php` and the Site Editor — never for an ordinary submenu page. Lifting gate 1
	 *    alone is not enough on this screen: `wp_enqueue_registered_block_scripts_and_styles()`
	 *    would stop early-returning, but `$load_editor_scripts_and_styles` would still evaluate
	 *    false, and every block whose ONLY script is `editorScript` — which is how block-theme
	 *    template-part blocks are typically built — would keep rendering as `core/missing`.
	 *
	 * Both are lifted for the duration of `$callback` only, via `try`/`finally` rather than a
	 * bare pair of add/remove calls, so a callback that throws cannot leave either gate open for
	 * the rest of the request.
	 *
	 * @param callable $callback Runs with both gates lifted. Takes no arguments.
	 *
	 * @return void
	 */
	private function with_full_block_assets( callable $callback ): void {
		/**
		 * Whether this screen's preview canvas loads every registered block's editor script and
		 * style, rather than only the ones core would load outside a real editor screen.
		 *
		 * Defaults to true: without it, a template part built from custom blocks (a site header,
		 * a footer) renders as a "doesn't include support for this block" placeholder instead of
		 * its actual content. Filter to `false` to fall back to WordPress's normal on-demand
		 * loading — the trade this plugin's readme originally documented as opt-in, at the cost
		 * of the placeholder returning for any block whose only script is `editorScript`.
		 *
		 * @param bool $load_all_block_assets Whether to load every registered block's assets on
		 *                                    this plugin's list screens. Default true.
		 */
		if ( ! apply_filters( 'admin_redesign_load_all_block_assets', true ) ) {
			$callback();
			return;
		}

		$force_assets_now   = '__return_false';
		$force_editor_scope = '__return_true';

		add_filter( 'should_load_block_assets_on_demand', $force_assets_now );
		add_filter( 'should_load_block_editor_scripts_and_styles', $force_editor_scope );

		try {
			$callback();
		} finally {
			remove_filter( 'should_load_block_assets_on_demand', $force_assets_now );
			remove_filter( 'should_load_block_editor_scripts_and_styles', $force_editor_scope );
		}
	}

	/**
	 * WordPress 7.1's view configuration for this post type, or null on older builds.
	 *
	 * `wp_get_entity_view_config()` is core's own answer to "how should this entity's list and
	 * form be laid out", shaped by the dynamic `get_entity_view_config_posttype_{$post_type}`
	 * filter. Embedding it means a plugin can configure OUR screens through the CORE filter,
	 * with no knowledge that this plugin exists — the default layout, the resting sort and page
	 * size, and the quick-edit form layout all come from one place a site already has a reason
	 * to hook.
	 *
	 * Passed through verbatim rather than translated here: the client validates every field id
	 * against the fields actually registered on the screen, because core's own configuration
	 * names core's field ids (`featured_media`, not our `featuredImage`) and a payload that
	 * looked pre-validated would hide that.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, mixed>|null
	 */
	public static function get_view_config( string $post_type ): ?array {
		if ( ! function_exists( 'wp_get_entity_view_config' ) ) {
			return null;
		}

		$config = wp_get_entity_view_config( 'postType', $post_type );

		return is_array( $config ) ? $config : null;
	}

	/**
	 * The "Add New" destination: the config's override, or core's own.
	 *
	 * @return string
	 */
	private function get_new_url(): string {
		if ( ! empty( $this->config['newUrl'] ) ) {
			return (string) $this->config['newUrl'];
		}

		$post_type = $this->get_post_type();

		return 'post' === $post_type
			? admin_url( 'post-new.php' )
			: admin_url( 'post-new.php?post_type=' . $post_type );
	}

	/**
	 * Lowercased singular label, for sentence-cased UI strings.
	 *
	 * @return string
	 */
	private function get_singular_label(): string {
		$post_type_object = get_post_type_object( $this->get_post_type() );

		if ( $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->labels->singular_name ) ) {
			return strtolower( (string) $post_type_object->labels->singular_name );
		}

		return $this->get_post_type();
	}

	/**
	 * Post statuses as DataViews filter elements.
	 *
	 * Read from `get_post_stati()` rather than hardcoded, so a custom status registered
	 * with `show_in_admin_status_list` appears in the filter automatically — the same
	 * contract that puts it in the classic list's status links.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	public static function get_status_elements(): array {
		$statuses = get_post_stati( [ 'show_in_admin_status_list' => true ], 'objects' );
		$elements = [];

		foreach ( $statuses as $status ) {
			$label = (string) $status->label;

			$elements[] = [
				'value' => (string) $status->name,
				'label' => '' !== $label ? $label : (string) $status->name,
			];
		}

		return $elements;
	}

	/**
	 * Rows per status, for the counts in the views row.
	 *
	 * Core's cached counts cover every author's rows, so they are only sent to someone who sees
	 * every row; anyone else gets the views without numbers rather than numbers the list would
	 * not match.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, int> Status => rows. Empty when the counts would mislead.
	 */
	public static function get_status_counts( string $post_type ): array {
		if ( ! self::can_see_every_row( $post_type ) ) {
			return [];
		}

		$counts = [];

		foreach ( array_column( self::get_status_elements(), 'value' ) as $status ) {
			$counts[ (string) $status ] = self::count_rows( $post_type, [ (string) $status ] );
		}

		return $counts;
	}

	/**
	 * Whether the current user sees every row of this post type that `perm => editable` could show.
	 *
	 * True when they may edit other people's posts and private posts. For them the list query's
	 * `perm` adds nothing, so a stored per-status count totals exactly the rows `WP_Query` would
	 * return. Anyone else gets the per-author narrowing only `WP_Query` applies.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return bool
	 */
	public static function can_see_every_row( string $post_type ): bool {
		$object = get_post_type_object( $post_type );

		return $object instanceof WP_Post_Type
			&& current_user_can( (string) $object->cap->edit_others_posts )
			&& current_user_can( (string) $object->cap->edit_private_posts );
	}

	/**
	 * How many rows of a post type sit in the given statuses, from core's cached status counts.
	 *
	 * `wp_count_posts()` is one index-only `GROUP BY post_status`, kept in the object cache and
	 * cleared by core on every status change, which is what lets the list report an exact total
	 * without counting the rows it matched.
	 *
	 * @param string   $post_type Post type slug.
	 * @param string[] $statuses  Statuses to add up.
	 *
	 * @return int
	 */
	public static function count_rows( string $post_type, array $statuses ): int {
		$counts = (array) wp_count_posts( $post_type );
		$total  = 0;

		foreach ( $statuses as $status ) {
			$total += (int) ( $counts[ $status ] ?? 0 );
		}

		return $total;
	}

	/**
	 * Which sorts this list offers: `all`, `search` or `date`.
	 *
	 * Below `LARGE_LIST_ROWS` every sort is offered. Above it a sort has to come from an index:
	 * `date` (date and ID only) when Enterprise Search cannot serve the list, because MySQL reads
	 * and sorts the whole list for any other order; `search` (date, ID, title, modified and menu
	 * order, the orders ElasticPress sorts by) when it can, so author and meta sorts, which
	 * ElasticPress does not translate and MySQL cannot serve at that size, are left out. The client
	 * hides the other sorts and `REST\ListQuery` falls back to date for a request that asks
	 * for one anyway.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return string
	 */
	public static function get_sort_limit( string $post_type ): string {
		$statuses  = self::get_default_statuses();
		$large     = self::count_rows( $post_type, $statuses ) > self::LARGE_LIST_ROWS;
		$can_serve = $large && EnterpriseSearch::can_serve( $post_type, $statuses );

		/** This filter is documented in src/Filters.php */
		if ( (bool) apply_filters( Filters::DATE_SORT_ONLY, $large && ! $can_serve, $post_type ) ) {
			return 'date';
		}

		return $can_serve ? 'search' : 'all';
	}

	/**
	 * Whether this list sorts by an order, given its sort limit.
	 *
	 * @param string $post_type Post type slug.
	 * @param string $orderby   A `WP_Query` orderby value.
	 *
	 * @return bool
	 */
	public static function allows_sort( string $post_type, string $orderby ): bool {
		switch ( self::get_sort_limit( $post_type ) ) {
			case 'date':
				return in_array( $orderby, [ 'date', 'ID' ], true );
			case 'search':
				return in_array( $orderby, EnterpriseSearch::TRANSLATED_ORDERS, true );
			default:
				return true;
		}
	}

	/**
	 * Authors as DataViews filter elements, with the current user first as "Mine".
	 *
	 * "Mine" is the classic list's own affordance — the link above the table that narrows to your
	 * own posts — and it is the reason this element list is never empty. Everything else here is
	 * capped and can therefore be absent; the actor's own ID is one value they always want and
	 * always fits, so it is added first and unconditionally.
	 *
	 * It carries the current user's ID as its value rather than a `mine` sentinel: the query layer
	 * takes author IDs, a sentinel would need translating on both sides, and a saved filter set or
	 * a shared URL holding `mine` would silently mean somebody else once it left the actor's
	 * browser.
	 *
	 * The rest are derived the way the classic dropdown derives its own — the users whose ROLE
	 * grants this post type's `edit_posts` capability. A post type whose custom capabilities are
	 * granted per user rather than through a role therefore ships only "Mine"; so does a site with
	 * more authors than `MAX_AUTHOR_ELEMENTS`, because serializing four thousand display names
	 * into a script tag is a page-weight regression, not a filter. Either way the config filter is
	 * where a site supplies its own list.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	public static function get_author_elements( string $post_type ): array {
		$elements = [];
		$current  = get_current_user_id();

		if ( $current > 0 ) {
			$elements[] = [
				'value' => (string) $current,
				'label' => __( 'Mine', 'admin-redesign-exploration' ),
			];
		}

		$post_type_object = get_post_type_object( $post_type );
		$capability       = $post_type_object instanceof WP_Post_Type && ! empty( $post_type_object->cap->edit_posts )
			? (string) $post_type_object->cap->edit_posts
			: 'edit_posts';

		$users = get_users(
			[
				'capability' => [ $capability ],
				'orderby'    => 'display_name',
				'order'      => 'ASC',
				// One over the cap, so "too many to embed" is answerable without a second count.
				'number'     => self::MAX_AUTHOR_ELEMENTS + 1,
				'fields'     => [ 'ID', 'display_name' ],
			]
		);

		if ( ! is_array( $users ) || count( $users ) > self::MAX_AUTHOR_ELEMENTS ) {
			return $elements;
		}

		foreach ( $users as $user ) {
			if ( (int) $user->ID === $current ) {
				continue;
			}

			$elements[] = [
				'value' => (string) (int) $user->ID,
				'label' => (string) ( '' !== $user->display_name ? $user->display_name : $user->ID ),
			];
		}

		return $elements;
	}

	/**
	 * The statuses a list queries when no status filter is applied.
	 *
	 * Trash is deliberately absent: the classic list keeps trashed posts behind their own
	 * link, and a default view that mixes them in reads as "these are still here".
	 *
	 * @return string[]
	 */
	public static function get_default_statuses(): array {
		return array_values(
			array_filter(
				array_column( self::get_status_elements(), 'value' ),
				static function ( string $status ): bool {
					return 'trash' !== $status;
				}
			)
		);
	}

	/**
	 * Whether the build's boot pages are loaded: `dist/build.php` was built and this PHP can
	 * run it.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( 'admin_redesign_admin_redesign_list_wp_admin_render_page' );
	}

	/**
	 * Serve this list from the shared generated page: claim its slug, and hand the page its
	 * config and assets when it is the one requested. Called once the menu entry exists.
	 *
	 * @return void
	 */
	public function hook_into_page(): void {
		add_filter( self::HANDLE . '_is_current_page', [ $this, 'is_current_page' ], 10, 2 );
		add_filter( self::HANDLE . '_style_dependencies', [ $this, 'filter_style_dependencies' ] );
		add_action( self::HANDLE . '_init', [ $this, 'init_page' ] );
	}

	/**
	 * Boot the shared page on this list's own screen.
	 *
	 * @param bool   $is_ours   Whether the request is already the page's.
	 * @param string $requested The `?page=` query arg.
	 *
	 * @return bool
	 */
	public function is_current_page( bool $is_ours, string $requested ): bool {
		return $is_ours || $this->get_page_slug() === $requested;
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
	 * Hand the app this list's configuration as `window.' . self::CONFIG_VAR . '`, plus its
	 * extra assets. Runs on the shared page's `_init`, so only the requested list answers.
	 *
	 * @return void
	 */
	public function init_page(): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading which screen this is.
		$requested = isset( $_GET['page'] ) && is_string( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		if ( $this->get_page_slug() !== $requested ) {
			return;
		}

		$config = $this->get_app_config();

		wp_register_script( self::HANDLE . '-config', false, [], null, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- no file to cache, only an inline script
		wp_add_inline_script(
			self::HANDLE . '-config',
			'window.' . self::CONFIG_VAR . ' = ' . wp_json_encode( $config, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) . ';'
		);
		wp_enqueue_script( self::HANDLE . '-config' );

		$this->add_rest_preloads( $config );
		$this->enqueue_media_frame();

		if ( $this->wants_editor_stack() ) {
			$this->enqueue_editor_stack();
			return;
		}

		/*
		 * A table draws no preview, so it stops here. `wp-editor` and `wp-block-editor` stay
		 * (core's boot renders `UnsavedChangesWarning` and the save panel from them), but the
		 * rest of a preview's cost waits until a view needs one: the core block library and its
		 * registration, `enqueue_block_editor_assets` (every block's editor script and style,
		 * `wp-format-library`, `wp-block-directory`, every plugin's editor bundle) and
		 * `get_block_editor_settings()` on the server.
		 */
	}

	/**
	 * Preload what the list asks for before its first row: the post type's registered fields and
	 * actions (the stage renders once they are in), the post type collection core-data resolves
	 * before it can build the records URL, and the first page of records itself. Each is a REST
	 * round trip otherwise, one after the other.
	 *
	 * @param array<string, mixed> $config The config payload the app reads.
	 *
	 * @return void
	 */
	private function add_rest_preloads( array $config ): void {
		$post_type   = $this->get_post_type();
		$first_batch = $this->first_batch_path( $config );

		add_filter(
			BootPreload::preload_filter( self::HANDLE ),
			static function ( $paths ) use ( $post_type, $first_batch ): array {
				$paths   = is_array( $paths ) ? $paths : [];
				$paths[] = '/wp/v2/entity-fields?kind=postType&name=' . $post_type;
				$paths[] = '/wp/v2/entity-actions?kind=postType&name=' . $post_type;
				$paths[] = '/wp/v2/types?context=view';

				if ( null !== $first_batch ) {
					$paths[] = $first_batch;
				}

				return $paths;
			}
		);
	}

	/**
	 * The records path core-data asks for first, or null when the view is searched or filtered.
	 *
	 * Resolved the way `viewFromSearch()` / `getDefaultView()` in `view-url.js` resolve the view and
	 * `viewToRecordsQuery()` in `use-posts.js` turns it into a query: each of page size, sort and
	 * layout from the URL, then the actor's remembered view, then the entity view configuration,
	 * then the built-in default. apiFetch sorts a path's query args before it compares them, so
	 * their order here does not matter.
	 *
	 * A miss costs the query run here and nothing else: the app asks the server as it would have.
	 * That is what happens to a layout or sort only a plugin registers in the browser, or a request
	 * a plugin changes through `adminRedesign.queryArgs`.
	 *
	 * @param array<string, mixed> $config The config payload the app reads.
	 *
	 * @return string|null
	 */
	private function first_batch_path( array $config ): ?string {
		$search = InitialView::search();

		if ( InitialView::is_narrowed( $search ) ) {
			return null;
		}

		$hierarchical = ! empty( $config['hierarchical'] );
		$remembered   = InitialView::remembered( $this->get_page_slug() . ':2' );
		$configured   = is_array( $config['viewConfig']['default_view'] ?? null ) ? $config['viewConfig']['default_view'] : [];
		$sortable     = self::sortable( $config );
		$sort         = InitialView::remembered_sort( $remembered, $sortable );
		$built_in     = $hierarchical ? [ 'menu_order', 'asc' ] : [ 'date', 'desc' ];
		$layouts      = [ 'table', 'grid', 'list' ];

		$per_page = InitialView::pick(
			self::PER_PAGE_SIZES,
			(int) $config['perPageDefault'],
			InitialView::int( $search['per_page'] ?? 0 ),
			InitialView::int( $remembered['perPage'] ?? 0 ),
			InitialView::int( $configured['perPage'] ?? 0 )
		);
		$orderby  = InitialView::pick( $sortable, $built_in[0], $search['orderby'] ?? '', $sort['field'] ?? '', $configured['sort']['field'] ?? '' );
		$order    = InitialView::pick( [ 'asc', 'desc' ], $built_in[1], $search['order'] ?? '', $sort['direction'] ?? '', $configured['sort']['direction'] ?? '' );

		// A configured `list` opens as the table; see `getViewConfig()`.
		$configured_type = 'list' === ( $configured['type'] ?? '' ) ? 'table' : ( $configured['type'] ?? 'table' );
		$remembered_type = in_array( $remembered['type'] ?? null, $layouts, true ) ? $remembered['type'] : null;
		$type            = InitialView::pick( $layouts, 'table', $search['layout'] ?? '', $remembered_type, $configured_type );

		$args = [
			'orderby' => $orderby,
			'order'   => $order,
		];

		/*
		 * `withLevels()`: the tree is drawn on a hierarchical table unless `showLevels` was turned
		 * off, and sorting by `menu_order` turns it back on. The remembered and configured views
		 * only count in the layout they were written for.
		 */
		if ( $hierarchical && 'table' === $type ) {
			$show_levels = null;

			if ( null === $remembered_type || $type === $remembered_type ) {
				$show_levels = is_bool( $remembered['showLevels'] ?? null ) ? $remembered['showLevels'] : null;
			}

			if ( null === $show_levels && $type === $configured_type && is_bool( $configured['showLevels'] ?? null ) ) {
				$show_levels = $configured['showLevels'];
			}

			if ( false !== $show_levels || 'menu_order' === $orderby ) {
				$args['hierarchy'] = 1;
			}
		}

		return add_query_arg(
			[
				'context'        => 'edit',
				'_embed'         => 'author,wp:featuredmedia',
				'page'           => InitialView::page( $search ),
				'per_page'       => min( $per_page, (int) $config['perPageMax'] ),
				'admin_redesign' => $args,
			],
			(string) $config['restPath']
		);
	}

	/**
	 * Fields the list sorts by (`SORTABLE` in `view-url.js`), given its sort limit.
	 *
	 * @param array<string, mixed> $config The config payload the app reads.
	 *
	 * @return string[]
	 */
	private static function sortable( array $config ): array {
		$search = array_merge( [ 'title', 'date', 'modified', 'id' ], empty( $config['hierarchical'] ) ? [] : [ 'menu_order' ] );

		switch ( $config['sortLimit'] ?? 'all' ) {
			case 'date':
				return [ 'date', 'id' ];
			case 'search':
				return $search;
		}

		$meta = array_filter( (array) ( $config['meta'] ?? [] ), static fn ( $entry ): bool => is_array( $entry ) && true === ( $entry['sortable'] ?? false ) );

		return array_merge( $search, [ 'author', 'slug' ], array_column( $meta, 'fieldId' ) );
	}

	/**
	 * Whether this request loads the editor stack up front: when the view the list opens on
	 * draws a preview, or when the client asked for it (`EDITOR_STACK_ARG`).
	 *
	 * @return bool
	 */
	private function wants_editor_stack(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading which assets to print.
		if ( isset( $_GET[ self::EDITOR_STACK_ARG ] ) ) {
			return true;
		}

		/**
		 * Filters whether a list screen loads the block editor on page load.
		 *
		 * By default only a list that opens on a layout with a preview (anything but the table)
		 * does; a table loads it the first time the view switches to one.
		 *
		 * @param bool   $eager     Whether to load it on page load.
		 * @param string $layout    The layout the list opens on.
		 * @param string $post_type Post type.
		 */
		return (bool) apply_filters( 'admin_redesign_list_eager_editor_stack', 'table' !== $this->initial_layout(), $this->initial_layout(), $this->get_post_type() );
	}

	/**
	 * The layout the list opens on, resolved the way the client resolves it
	 * (`viewFromSearch()` / `getDefaultView()` in `view-url.js`): the URL's `layout`, then the
	 * actor's remembered layout, then the site's configured default, then the table.
	 *
	 * Erring towards "not the table" only costs the old behavior, so an unknown value counts.
	 *
	 * @return string
	 */
	private function initial_layout(): string {
		$search = InitialView::search();

		if ( ! empty( $search['layout'] ) && is_string( $search['layout'] ) ) {
			return sanitize_key( $search['layout'] );
		}

		// The key is the JS side's `PREFERENCE_KEY`.
		$remembered = InitialView::remembered( $this->get_page_slug() . ':2' )['type'] ?? null;

		if ( is_string( $remembered ) && '' !== $remembered ) {
			return sanitize_key( $remembered );
		}

		// A configured `list` opens as the table; see `getViewConfig()`.
		$configured = self::get_view_config( $this->get_post_type() )['default_view']['type'] ?? null;

		if ( is_string( $configured ) && '' !== $configured && 'list' !== $configured ) {
			return sanitize_key( $configured );
		}

		return 'table';
	}

}
