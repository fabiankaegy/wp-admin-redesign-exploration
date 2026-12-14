<?php
/**
 * One taxonomy's DataViews term screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Admin\BootPreload;
use AdminRedesign\Constants;
use AdminRedesign\Filters;
use AdminRedesign\Providers\TaxonomyProvider;
use AdminRedesign\Providers\TermMetaProvider;
use AdminRedesign\TaxonomyDiscovery;
use WP_Taxonomy;
use WP_Term;

/**
 * TermsScreen.
 *
 * Instantiated once per registered term list by `Admin\TermScreenManager`, which is why this is NOT
 * a `ModuleInterface`: module auto-discovery builds exactly one instance of a class with no
 * constructor arguments, and this class needs one instance per taxonomy, each carrying its own
 * config. The screen manager is the module; these are its pages.
 *
 * Every instance shares ONE generated page (`assets/js/admin-pages/admin-redesign-terms/`,
 * registered by `dist/build.php`) and claims its own page slug for it — one bundle, N screens.
 *
 * Unlike a post type's list, a term screen can live under SEVERAL menus at once: core adds a
 * taxonomy's term item under every UI-visible post type it is attached to, so a shared `topic`
 * taxonomy appears under Posts and under Pages. This page registers itself under each of them,
 * which is what lets both items be repointed at the same screen instead of one of them being left
 * behind on the classic table. The page slug stays singular whichever parent the request came
 * through, so the slug alone says which screen to serve.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class TermsScreen {

	/**
	 * The page directory under `assets/js/admin-pages/`, shared by every taxonomy screen: one
	 * generated page (`dist/build.php`), served under each taxonomy screen's own slug.
	 *
	 * @var string
	 */
	public const PAGE_DIR = 'admin-redesign-terms';

	/**
	 * Handle of the generated page: hook prefix, script handle, mount id.
	 *
	 * @var string
	 */
	private const HANDLE = self::PAGE_DIR . '-wp-admin';

	/**
	 * Page sizes the screen offers (`PER_PAGE_SIZES` in `view-url.js`).
	 *
	 * @var int[]
	 */
	private const PER_PAGE_SIZES = [ 10, 20, 50, 100 ];

	/**
	 * Window global carrying the config payload.
	 *
	 * The same name on every term screen: only one is ever on screen at a time, and a per-taxonomy
	 * global would make the client's config reader depend on the taxonomy it is trying to read out
	 * of the config.
	 *
	 * @var string
	 */
	public const CONFIG_VAR = 'adminRedesignTerms';

	/**
	 * The term-list config this screen renders.
	 *
	 * @var array<string, mixed>
	 */
	private array $config;


	/**
	 * Constructor.
	 *
	 * @param array<string, mixed> $config Term-list config from the registry.
	 */
	public function __construct( array $config ) {
		$this->config = $config;
	}

	/**
	 * The taxonomy this screen lists.
	 *
	 * @return string
	 */
	public function get_taxonomy(): string {
		return (string) ( $this->config['taxonomy'] ?? '' );
	}

	/**
	 * The term-list config, as registered.
	 *
	 * @return array<string, mixed>
	 */
	public function get_config(): array {
		return $this->config;
	}

	/**
	 * The menu files this screen is registered under, in menu order.
	 *
	 * Falls back to the taxonomy's own derivation when a config supplied none, and to `edit.php`
	 * when even that finds nothing — a page with no parent at all would be unreachable, and the
	 * Posts menu is the one every install has.
	 *
	 * @param array<string, mixed> $config Term-list config.
	 *
	 * @return string[]
	 */
	public static function get_parent_slugs( array $config ): array {
		$parents = isset( $config['menuParents'] ) && is_array( $config['menuParents'] )
			? array_values( array_filter( array_map( 'strval', $config['menuParents'] ) ) )
			: [];

		if ( ! empty( $parents ) ) {
			return $parents;
		}

		$taxonomy_object = get_taxonomy( (string) ( $config['taxonomy'] ?? '' ) );

		if ( $taxonomy_object instanceof WP_Taxonomy ) {
			$parents = TaxonomyDiscovery::get_menu_parents( $taxonomy_object );
		}

		return ! empty( $parents ) ? $parents : [ 'edit.php' ];
	}

	/**
	 * The canonical menu file for this screen: the first one, which is the one core would have put
	 * the taxonomy's primary post type's item under.
	 *
	 * @param array<string, mixed> $config Term-list config.
	 *
	 * @return string
	 */
	public static function get_primary_parent_slug( array $config ): string {
		$parents = self::get_parent_slugs( $config );

		return (string) reset( $parents );
	}

	/**
	 * The classic destinations core's own term items point at, under one menu parent.
	 *
	 * Both spellings of the separator, because `wp-admin/menu.php` writes `&amp;` and anything else
	 * that rebuilds the same URL writes `&` — see `SubmenuRewriter::rewrite()`.
	 *
	 * The `post_type` argument is the one that makes this per-parent rather than per-taxonomy: core
	 * builds the term item's URL from the POST TYPE whose menu it is adding it to, so the same
	 * taxonomy has a different destination under Posts than it does under Pages.
	 *
	 * @param string $taxonomy    Taxonomy slug.
	 *                            .
	 * @param string $parent_slug Menu file the item lives under.
	 *
	 * @return string[]
	 */
	public static function get_classic_slugs( string $taxonomy, string $parent_slug ): array {
		$post_type = self::post_type_for_parent( $parent_slug );

		if ( '' === $post_type || 'post' === $post_type ) {
			// Core omits `post_type` entirely for the Posts menu.
			return [ 'edit-tags.php?taxonomy=' . $taxonomy ];
		}

		return [
			'edit-tags.php?taxonomy=' . $taxonomy . '&amp;post_type=' . $post_type,
			'edit-tags.php?taxonomy=' . $taxonomy . '&post_type=' . $post_type,
		];
	}

	/**
	 * The post type whose menu a parent slug is.
	 *
	 * `upload.php` is the Media Library, whose post type is `attachment` and whose menu file says
	 * nothing about it; everything else either names a post type in its query string or is the
	 * Posts menu. A parent a site moved somewhere else entirely (`show_in_menu => 'tools.php'`)
	 * yields an empty string, which is the honest answer: there is no post type in that menu file.
	 *
	 * @param string $parent_slug Menu file.
	 *
	 * @return string Post type slug, or an empty string.
	 */
	private static function post_type_for_parent( string $parent_slug ): string {
		if ( 'upload.php' === $parent_slug ) {
			return 'attachment';
		}

		if ( 'edit.php' === $parent_slug ) {
			return 'post';
		}

		$query = (string) wp_parse_url( $parent_slug, PHP_URL_QUERY );

		if ( '' === $query ) {
			return '';
		}

		$args = [];
		wp_parse_str( $query, $args );

		return isset( $args['post_type'] ) ? sanitize_key( (string) $args['post_type'] ) : '';
	}

	/**
	 * Admin URL of a registered term screen.
	 *
	 * @param array<string, mixed> $config Term-list config.
	 *
	 * @return string
	 */
	public static function get_page_url( array $config ): string {
		$parent    = self::get_primary_parent_slug( $config );
		$separator = str_contains( $parent, '?' ) ? '&' : '?';

		return admin_url( $parent . $separator . 'page=' . (string) ( $config['pageSlug'] ?? '' ) );
	}

	/**
	 * The classic term table with the escape hatch already on it.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	public static function get_classic_url( string $taxonomy ): string {
		$args = [
			'taxonomy' => $taxonomy,
			'classic'  => '1',
		];

		$post_type = self::get_primary_post_type( $taxonomy );

		if ( '' !== $post_type && 'post' !== $post_type ) {
			$args['post_type'] = $post_type;
		}

		return add_query_arg( $args, admin_url( 'edit-tags.php' ) );
	}

	/**
	 * The post type a taxonomy's screens speak for, or an empty string.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	public static function get_primary_post_type( string $taxonomy ): string {
		$taxonomy_object = get_taxonomy( $taxonomy );

		return $taxonomy_object instanceof WP_Taxonomy
			? TaxonomyDiscovery::get_primary_post_type( $taxonomy_object )
			: '';
	}

	/**
	 * The capability that gates a taxonomy's term screen, read from the taxonomy itself.
	 *
	 * `manage_terms`, which is exactly what core gates `edit-tags.php` and its own menu item on.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	public static function get_capability( string $taxonomy ): string {
		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->cap->manage_terms ) ) {
			return (string) $taxonomy_object->cap->manage_terms;
		}

		return 'manage_categories';
	}

	/**
	 * The taxonomy's core REST base, for the writes that go through core endpoints.
	 *
	 * Never derivable from the slug: `post_tag` is exposed as `tags` and `category` as
	 * `categories`.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	public static function get_rest_base( string $taxonomy ): string {
		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->rest_base ) ) {
			return (string) $taxonomy_object->rest_base;
		}

		return $taxonomy;
	}

	/**
	 * Register the submenu page under every menu parent, keeping the hook suffixes.
	 *
	 * @return string[] Hook suffixes core assigned, one per parent it accepted.
	 */
	public function add_menu_page(): array {
		$page_title = (string) $this->config['pageTitle'];
		$menu_title = (string) $this->config['menuTitle'];

		if ( '' === $page_title ) {
			$page_title = $menu_title;
		}

		if ( '' === $menu_title ) {
			$menu_title = $page_title;
		}

		$hook_suffixes = [];

		foreach ( self::get_parent_slugs( $this->config ) as $parent_slug ) {
			$hook_suffix = add_submenu_page(
				$parent_slug,
				$page_title,
				$menu_title,
				self::get_capability( $this->get_taxonomy() ),
				(string) $this->config['pageSlug'],
				[ $this, 'render_page' ]
			);

			if ( is_string( $hook_suffix ) && '' !== $hook_suffix ) {
				$hook_suffixes[] = $hook_suffix;
			}
		}

		return $hook_suffixes;
	}

	/**
	 * Make wp-admin's own media frame available, but only where something can open it.
	 *
	 * The term form's attachment control opens `wp.media` — the uploader every other admin screen
	 * uses — rather than shipping a second picker. `wp.media` is a classic script, not an importable
	 * package, so it is on the page only if this screen asks for it.
	 *
	 * Gated on the taxonomy actually having an attachment field, because the cost is real: the frame
	 * is the whole Backbone media stack, and a screen whose terms have no image meta has nothing to
	 * point it at.
	 *
	 * @return void
	 */
	private function enqueue_extra_assets(): void {
		if ( ! TermMetaProvider::has_attachment_field( $this->get_taxonomy() ) ) {
			return;
		}

		wp_enqueue_media();
	}

	/**
	 * Render the mount point, or an explanation on a build without the boot module.
	 *
	 * Unreachable in practice — the screen manager does not register the page at all without boot
	 * support — but a page whose render callback assumes its assets loaded is a page that renders a
	 * blank rectangle the day that assumption breaks.
	 *
	 * @return void
	 */
	public function render_page(): void {
		if ( ! function_exists( 'admin_redesign_admin_redesign_terms_wp_admin_render_page' ) ) {
			$this->render_unsupported_notice();
			return;
		}

		admin_redesign_admin_redesign_terms_wp_admin_render_page();
	}

	/**
	 * Explain the situation and point at the classic table, which is fully functional.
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
						'This screen needs the WordPress admin application framework, which this version of WordPress does not provide.',
						'admin-redesign-exploration'
					);
					?>
				</p>
				<p>
					<a href="<?php echo esc_url( self::get_classic_url( $this->get_taxonomy() ) ); ?>">
						<?php esc_html_e( 'Use the classic term table instead', 'admin-redesign-exploration' ); ?>
					</a>
				</p>
			</div>
		</div>
		<?php
	}

	/**
	 * Page slug for the boot machinery — unique per taxonomy.
	 *
	 * @return string
	 */
	protected function get_page_slug(): string {
		return (string) ( $this->config['pageSlug'] ?? Constants::TERMS_PAGE_SLUG_PREFIX . $this->get_taxonomy() );
	}

	/**
	 * The runtime configuration payload the term route reads.
	 *
	 * Everything the client needs that is not a row. Run through the config filter last, so a
	 * provider can add to it, override a derived value, or drop one it knows is wrong.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_app_config(): array {
		$taxonomy        = $this->get_taxonomy();
		$taxonomy_object = get_taxonomy( $taxonomy );
		$is_hierarchical = $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->hierarchical );
		// Resolved once: it is a count query and a term query, and the payload needs both the list
		// and the reason there is not one.
		$parent_options = $is_hierarchical
			? self::get_parent_options( $taxonomy )
			: [
				'elements' => [],
				'capped'   => false,
			];

		$config = [
			'taxonomy'             => $taxonomy,
			'pageSlug'             => (string) $this->config['pageSlug'],
			'pageTitle'            => (string) $this->config['pageTitle'],
			'menuTitle'            => (string) $this->config['menuTitle'],
			'singularLabel'        => $this->get_singular_label(),
			'pluralLabel'          => $this->get_plural_label(),
			'restPath'             => (string) ( $this->config['restPath'] ?? Constants::DEFAULT_TERMS_REST_PATH ),
			// The core term collection every write goes through: create, rename, reparent, delete.
			// `/wp/v2/{rest_base}` is fully writable for terms, unlike `/wp/v2/themes`, so this
			// plugin registers no term write routes of its own.
			'restBase'             => self::get_rest_base( $taxonomy ),
			'classicUrl'           => self::get_classic_url( $taxonomy ),
			'newUrl'               => ! empty( $this->config['newUrl'] ) ? (string) $this->config['newUrl'] : '',
			'hideDefaultNewButton' => ! empty( $this->config['hideDefaultNewButton'] ),
			'hierarchical'         => $is_hierarchical,
			// The parent select's options, or an empty list when the taxonomy is too large to embed
			// — in which case the form offers no parent control at all rather than a dead one.
			'parentElements'       => $parent_options['elements'],
			// True only when the taxonomy is too LARGE to embed, which the client explains. An empty
			// list on a taxonomy with no terms yet is not the same thing and needs no explanation.
			'parentElementsCapped' => $parent_options['capped'],
			// Filled in by Providers\TermLegacyColumnsProvider through the config filter.
			'legacyColumns'        => [],
			// Filled in by Providers\TermMetaProvider through the config filter.
			'meta'                 => [],
			'perPageDefault'       => Constants::PER_PAGE_DEFAULT,
			'perPageMax'           => Constants::PER_PAGE_MAX,
			'adminUrl'             => admin_url(),
			// WordPress 7.1's entity view configuration for this taxonomy, verbatim. Passed through
			// rather than translated here: the client validates every field id against the fields
			// actually registered on the screen, because core's own default configuration names
			// POST field ids (`author`, `status`) and a payload that looked pre-validated would
			// hide that.
			'viewConfig'           => self::get_view_config( $taxonomy ),
			'capabilities'         => [
				'manage' => current_user_can( self::get_capability( $taxonomy ) ),
				'edit'   => $taxonomy_object instanceof WP_Taxonomy
					&& ! empty( $taxonomy_object->cap->edit_terms )
					&& current_user_can( (string) $taxonomy_object->cap->edit_terms ),
				'delete' => $taxonomy_object instanceof WP_Taxonomy
					&& ! empty( $taxonomy_object->cap->delete_terms )
					&& current_user_can( (string) $taxonomy_object->cap->delete_terms ),
			],
		];

		/**
		 * Shape the configuration payload printed for a term screen.
		 *
		 * This filter is documented in src/Filters.php.
		 *
		 * @param array<string, mixed> $config   Config payload.
		 * @param string               $taxonomy Taxonomy slug.
		 */
		$filtered = apply_filters( Filters::TERM_CONFIG, $config, $taxonomy );

		return is_array( $filtered ) ? $filtered : $config;
	}

	/**
	 * WordPress 7.1's view configuration for this taxonomy, or null on older builds.
	 *
	 * `wp_get_entity_view_config()` is core's own answer to "how should this entity's list and form
	 * be laid out", shaped by the dynamic `get_entity_view_config_taxonomy_{$taxonomy}` filter.
	 * Embedding it means a plugin can configure OUR screens through the CORE filter, with no
	 * knowledge that this plugin exists.
	 *
	 * Core supplies no taxonomy-specific defaults of its own — the generic default names post
	 * fields and a `title` sort, none of which exist here — so in practice this carries whatever a
	 * site's own filter callback put there, and nothing at all otherwise.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>|null
	 */
	public static function get_view_config( string $taxonomy ): ?array {
		if ( ! function_exists( 'wp_get_entity_view_config' ) ) {
			return null;
		}

		$config = wp_get_entity_view_config( 'taxonomy', $taxonomy );

		return is_array( $config ) ? $config : null;
	}

	/**
	 * The parent select's options: every term, depth-prefixed, plus whether the cap swallowed them.
	 *
	 * Depth prefixes rather than a flat alphabetical list, because a parent select for a
	 * hierarchical taxonomy is a question about a TREE — the same reason
	 * `wp_dropdown_categories()` indents. The prefix is the em dash core uses, so the control reads
	 * the way the classic screen's does.
	 *
	 * Capped at the same ceiling `TaxonomyProvider` embeds term filters at, and for the same
	 * reason: serializing 40,000 term names into a page is a page-weight regression, not a control.
	 * Above the cap the list is empty and the form drops the parent field — the classic table is
	 * the escape hatch for reparenting a term on a taxonomy that large.
	 *
	 * `capped` is what distinguishes that from a taxonomy that simply has no terms yet. Both yield
	 * no options; only one of them is worth telling the actor about.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array{elements: array<int, array{value: string, label: string, parent: string}>, capped: bool}
	 */
	public static function get_parent_options( string $taxonomy ): array {
		$empty = [
			'elements' => [],
			'capped'   => false,
		];

		if ( ! taxonomy_exists( $taxonomy ) ) {
			return $empty;
		}

		$count = wp_count_terms(
			[
				'taxonomy'   => $taxonomy,
				'hide_empty' => false,
			]
		);

		if ( is_wp_error( $count ) ) {
			return $empty;
		}

		if ( (int) $count > TaxonomyProvider::MAX_TERM_ELEMENTS ) {
			return [
				'elements' => [],
				'capped'   => true,
			];
		}

		$terms = get_terms(
			[
				'taxonomy'   => $taxonomy,
				'hide_empty' => false,
				'orderby'    => 'name',
				'order'      => 'ASC',
				'number'     => TaxonomyProvider::MAX_TERM_ELEMENTS,
			]
		);

		if ( is_wp_error( $terms ) || empty( $terms ) ) {
			return $empty;
		}

		return [
			'elements' => self::build_parent_elements( $terms ),
			'capped'   => false,
		];
	}

	/**
	 * Walk a flat term list into depth-prefixed options, children under their parents.
	 *
	 * A term whose parent is outside the set — which the cap makes possible — is emitted at the top
	 * level rather than dropped: an option that cannot be chosen is worse than one whose indentation
	 * is a little off.
	 *
	 * @param WP_Term[] $terms Terms.
	 *
	 * @return array<int, array{value: string, label: string, parent: string}>
	 */
	private static function build_parent_elements( array $terms ): array {
		$children = [];
		$known    = [];

		foreach ( $terms as $term ) {
			if ( ! $term instanceof WP_Term ) {
				continue;
			}

			$known[ (int) $term->term_id ] = true;
		}

		foreach ( $terms as $term ) {
			if ( ! $term instanceof WP_Term ) {
				continue;
			}

			$parent = (int) $term->parent;
			$parent = isset( $known[ $parent ] ) ? $parent : 0;

			$children[ $parent ][] = $term;
		}

		return self::flatten_parent_elements( $children, 0, 0 );
	}

	/**
	 * The recursive half of `build_parent_elements()`.
	 *
	 * @param array<int, WP_Term[]> $children  Terms keyed by parent ID.
	 * @param int                   $parent_id Parent ID to emit the children of.
	 * @param int                   $depth     Current depth.
	 *
	 * @return array<int, array{value: string, label: string, parent: string}>
	 */
	private static function flatten_parent_elements( array $children, int $parent_id, int $depth ): array {
		if ( empty( $children[ $parent_id ] ) ) {
			return [];
		}

		$elements = [];

		foreach ( $children[ $parent_id ] as $term ) {
			$elements[] = [
				// The term ID as a string: core's REST term endpoint takes an integer `parent`, and
				// a select's value is a string either way — coerced back at the request boundary.
				'value'  => (string) (int) $term->term_id,
				'label'  => str_repeat( '— ', $depth ) . TaxonomyProvider::display_name( (string) $term->name ),
				// The element's own parent, so the form can drop the term being edited AND its
				// descendants from the parent control. Core's loop check would catch a cycle, but
				// it catches it by silently rewriting the parent, and an option that quietly does
				// something else is worse than an option that is not there.
				'parent' => (string) $parent_id,
			];

			$elements = array_merge(
				$elements,
				self::flatten_parent_elements( $children, (int) $term->term_id, $depth + 1 )
			);
		}

		return $elements;
	}

	/**
	 * Lowercased singular label, for sentence-cased UI strings.
	 *
	 * @return string
	 */
	private function get_singular_label(): string {
		$taxonomy_object = get_taxonomy( $this->get_taxonomy() );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->labels->singular_name ) ) {
			return strtolower( (string) $taxonomy_object->labels->singular_name );
		}

		return $this->get_taxonomy();
	}

	/**
	 * Lowercased plural label, for sentence-cased UI strings.
	 *
	 * @return string
	 */
	private function get_plural_label(): string {
		$taxonomy_object = get_taxonomy( $this->get_taxonomy() );

		if ( $taxonomy_object instanceof WP_Taxonomy && ! empty( $taxonomy_object->labels->name ) ) {
			return strtolower( (string) $taxonomy_object->labels->name );
		}

		return $this->get_taxonomy();
	}

	/**
	 * Whether the build's boot pages are loaded: `dist/build.php` was built and this PHP can
	 * run it.
	 *
	 * @return bool
	 */
	public static function is_boot_supported(): bool {
		return function_exists( 'admin_redesign_admin_redesign_terms_wp_admin_render_page' );
	}

	/**
	 * Serve this taxonomy screen from the shared generated page: claim its slug, and hand the page its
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
	 * Boot the shared page on this taxonomy screen's own screen.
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
	 * Hand the app this taxonomy screen's configuration as `window.' . self::CONFIG_VAR . '`, plus its
	 * extra assets. Runs on the shared page's `_init`, so only the requested taxonomy screen answers.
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

		$first_batch = self::first_batch_path( $config );

		if ( null !== $first_batch ) {
			add_filter(
				BootPreload::preload_filter( self::HANDLE ),
				static fn ( $paths ): array => array_merge( is_array( $paths ) ? $paths : [], [ $first_batch ] )
			);
		}

		$this->enqueue_extra_assets();
	}

	/**
	 * The terms path `useTerms()` asks for first, or null when the view is searched or filtered.
	 *
	 * Resolved the way `viewFromSearch()` / `getDefaultView()` in `view-url.js` resolve the view and
	 * `viewToQueryArgs()` in `use-terms.js` turns it into a request: page size and sort from the URL,
	 * then the actor's remembered view, then the entity view configuration, then the built-in
	 * default. A request a plugin changes through `adminRedesign.termQueryArgs` misses the preload
	 * and is asked for as before.
	 *
	 * @param array<string, mixed> $config The config payload the app reads.
	 *
	 * @return string|null
	 */
	private static function first_batch_path( array $config ): ?string {
		$search = InitialView::search();

		if ( InitialView::is_narrowed( $search ) ) {
			return null;
		}

		$remembered = InitialView::remembered( (string) ( $config['pageSlug'] ?: 'terms-' . $config['taxonomy'] ) );
		$configured = is_array( $config['viewConfig']['default_view'] ?? null ) ? $config['viewConfig']['default_view'] : [];
		$meta       = array_filter( (array) ( $config['meta'] ?? [] ), static fn ( $entry ): bool => is_array( $entry ) && true === ( $entry['sortable'] ?? false ) );
		$sortable   = array_merge( [ 'name', 'slug', 'count', 'description', 'id' ], array_column( $meta, 'fieldId' ) );
		$sort       = InitialView::remembered_sort( $remembered, $sortable );

		$per_page = InitialView::pick(
			self::PER_PAGE_SIZES,
			(int) $config['perPageDefault'],
			InitialView::int( $search['per_page'] ?? 0 ),
			InitialView::int( $remembered['perPage'] ?? 0 ),
			InitialView::int( $configured['perPage'] ?? 0 )
		);

		return add_query_arg(
			[
				'taxonomy' => $config['taxonomy'],
				'page'     => InitialView::page( $search ),
				'perPage'  => min( $per_page, (int) $config['perPageMax'] ),
				'orderby'  => InitialView::pick( $sortable, 'name', $search['orderby'] ?? '', $sort['field'] ?? '', $configured['sort']['field'] ?? '' ),
				'order'    => InitialView::pick( [ 'asc', 'desc' ], 'asc', $search['order'] ?? '', $sort['direction'] ?? '', $configured['sort']['direction'] ?? '' ),
			],
			(string) $config['restPath']
		);
	}
}
