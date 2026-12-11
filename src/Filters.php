<?php
/**
 * The provider filter contract.
 *
 * WordPress filters ARE this plugin's extension API — there is no provider class to
 * subclass and no registry to call into. A feature plugin that wants to add a column, a
 * filter, or an inline-editable field hooks the four filters named here and needs to know
 * nothing else about the shell.
 *
 * The constants exist so a typo is a fatal rather than a filter that silently never runs;
 * the string literals are stable public API and may be hooked directly.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

/**
 * Filter names consumed by the shell.
 *
 * @package AdminRedesign
 */
class Filters {

	/**
	 * Enrich one list row before it is returned to the client.
	 *
	 * Runs once per row of every list response, and again after a successful inline field
	 * write so the client can replace the row it just changed. Add keys; do not remove the
	 * ones the shell shipped, because the JavaScript fields read them by name.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_shape_row',
	 *     function ( array $row, WP_Post $post, string $post_type ): array {
	 *         if ( 'post' !== $post_type ) {
	 *             return $row;
	 *         }
	 *
	 *         $row['readingTime'] = (int) get_post_meta( $post->ID, 'reading_time', true );
	 *
	 *         return $row;
	 *     },
	 *     10,
	 *     3
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const SHAPE_ROW = 'admin_redesign_shape_row';

	/**
	 * Translate request parameters into `WP_Query` arguments.
	 *
	 * The shell has already mapped the parameters it owns (paging, search, status,
	 * author, order); this is where a provider reads its OWN request parameters — the ones
	 * its DataViews filter fields send — and turns them into query arguments. Fail closed:
	 * an unparseable filter should narrow the result set, never widen it.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_query_args',
	 *     function ( array $args, WP_REST_Request $request, string $post_type ): array {
	 *         $slug = sanitize_title( (string) $request->get_param( 'readingTime' ) );
	 *
	 *         if ( '' !== $slug ) {
	 *             $args['meta_key']   = 'reading_time'; // phpcs:ignore
	 *             $args['meta_value'] = $slug;          // phpcs:ignore
	 *         }
	 *
	 *         return $args;
	 *     },
	 *     10,
	 *     3
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const QUERY_ARGS = 'admin_redesign_query_args';

	/**
	 * Whether one list query goes to ElasticPress (Enterprise Search on VIP).
	 *
	 * Asked on every list query, after the providers have added their arguments. The default is
	 * true when the query is one MySQL answers slowly at scale (a search, a taxonomy or meta
	 * filter, or a sort other than date or ID) AND ElasticPress can answer it: the Protected Content
	 * feature is active (without it password-protected posts are not indexed), the post type, every
	 * queried status and every filtered taxonomy are indexed, the current user sees every row
	 * (ElasticPress ignores `perm`), and every argument is one ElasticPress translates. Meta queries
	 * count as untranslatable by default because which meta keys are indexed is a per-site decision
	 * (VIP indexes an allow list); return true for queries on those keys once they are, rather than
	 * true for every query. Returning true sets `ep_integrate` and `ep_skip_search_exclusion`; when
	 * ElasticPress is not active they do nothing. The filter can turn routing off for anyone, but it
	 * can only turn it on for users who see every row of the post type (`edit_others_posts` and
	 * `edit_private_posts`): everyone else stays on MySQL, where `perm` limits them to their own rows.
	 *
	 * ```php
	 * add_filter( 'admin_redesign_ep_integrate', '__return_false' );
	 * ```
	 *
	 * @var string
	 */
	public const EP_INTEGRATE = 'admin_redesign_ep_integrate';

	/**
	 * Whether a list offers only the date and ID sorts.
	 *
	 * Defaults to true for a list larger than `ListScreen::LARGE_LIST_ROWS` that ElasticPress
	 * cannot serve, because every other sort makes MySQL read and sort the whole list. Returning
	 * false there offers every sort again. A large list ElasticPress can serve never offers the
	 * author or meta sorts, which ElasticPress does not translate; see `ListScreen::get_sort_limit()`.
	 *
	 * ```php
	 * add_filter( 'admin_redesign_date_sort_only', '__return_false' );
	 * ```
	 *
	 * @var string
	 */
	public const DATE_SORT_ONLY = 'admin_redesign_date_sort_only';

	/**
	 * Shape the configuration payload printed for the list app.
	 *
	 * The return value becomes `window.adminRedesignList`. Everything the client
	 * needs that is not a row belongs here: element lists for filters, capability flags,
	 * feature probes. It is printed into a script tag, so it must be JSON-serializable and
	 * must not carry anything the current user may not see.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_config',
	 *     function ( array $config, string $post_type ): array {
	 *         $config['readingTimeBuckets'] = [
	 *             [ 'value' => 'short', 'label' => __( 'Under 3 minutes', 'my-plugin' ) ],
	 *             [ 'value' => 'long', 'label' => __( '3 minutes or more', 'my-plugin' ) ],
	 *         ];
	 *
	 *         return $config;
	 *     },
	 *     10,
	 *     2
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const CONFIG = 'admin_redesign_config';

	/**
	 * Handle an inline single-field write. First non-null result wins.
	 *
	 * The shell has already checked `edit_post` on the post before this runs. Return
	 * `true` when the write succeeded, a `WP_Error` when it failed for a reason the editor
	 * should see, and `null` — the incoming value — for any field this provider does not
	 * own, so the next provider gets a turn. A field no provider claims is a 404, which is
	 * how the client learns the field is not editable rather than silently discarding an
	 * edit.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_update_field',
	 *     function ( $result, int $post_id, string $field, $value, string $post_type ) {
	 *         if ( 'readingTime' !== $field ) {
	 *             return $result;
	 *         }
	 *
	 *         update_post_meta( $post_id, 'reading_time', absint( $value ) );
	 *
	 *         return true;
	 *     },
	 *     10,
	 *     5
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const UPDATE_FIELD = 'admin_redesign_update_field';

	/**
	 * The taxonomies a list exposes as columns and filters.
	 *
	 * Owned by Providers\TaxonomyProvider, which derives it from the post type's own
	 * REST-visible taxonomies. Hook it to drop a taxonomy, relabel one, or add one the
	 * derivation would have skipped.
	 *
	 * @var string
	 */
	public const TAXONOMIES = 'admin_redesign_taxonomies';

	/**
	 * The registered post meta a list exposes as columns, filters, sorts and inline edits.
	 *
	 * Owned by Providers\MetaProvider, which derives it from the meta core's own REST post
	 * controller would expose for the post type. Hook it to drop a key, relabel one, supply an
	 * element list its schema did not declare, or turn one read-only. Returning an empty array
	 * switches the provider off for that post type.
	 *
	 * @var string
	 */
	public const META_FIELDS = 'admin_redesign_meta_fields';

	/**
	 * Whether ONE registered meta key becomes a field at all.
	 *
	 * The gate in front of Providers\MetaProvider's derivation, and the cheapest place to add a key
	 * the default rule skipped or drop one it took. The default rule is deliberately narrow: a key
	 * needs a human `label` and must not be protected. Registering meta for REST is a decision
	 * about the API; giving it a LABEL is a decision that a person should read it.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_meta_field_enabled',
	 *     function ( bool $enabled, string $meta_key, array $args, string $post_type ): bool {
	 *         return '_hero_image_id' === $meta_key ? true : $enabled;
	 *     },
	 *     10,
	 *     4
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const META_FIELD_ENABLED = 'admin_redesign_meta_field_enabled';

	/**
	 * The field id whose image is the list's primary media, or null for the featured image.
	 *
	 * What a layout points `mediaField` at — so a post type whose real lead image lives in meta
	 * gets the grid's large treatment for it instead of an empty featured-image slot.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_primary_image_field',
	 *     function ( ?string $field_id, string $post_type, array $fields ): ?string {
	 *         return 'recipe' === $post_type ? 'meta_hero_image_id' : $field_id;
	 *     },
	 *     10,
	 *     3
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const PRIMARY_IMAGE_FIELD = 'admin_redesign_primary_image_field';

	/**
	 * Enrich one TERM row before it is returned to the client.
	 *
	 * The term screens' twin of `SHAPE_ROW`, and a separate filter rather than a third argument on
	 * that one: a callback written for posts should never have to test what kind of object it was
	 * handed, and a term row has no title, no status and no author to be mistaken for one.
	 *
	 * Runs once per row of every term-list response. Add keys; do not remove the ones the shell
	 * shipped, because the JavaScript fields read them by name.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_term_shape_row',
	 *     function ( array $row, WP_Term $term, string $taxonomy ): array {
	 *         if ( 'category' !== $taxonomy ) {
	 *             return $row;
	 *         }
	 *
	 *         $row['colour'] = (string) get_term_meta( $term->term_id, 'brand_colour', true );
	 *
	 *         return $row;
	 *     },
	 *     10,
	 *     3
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const TERM_SHAPE_ROW = 'admin_redesign_term_shape_row';

	/**
	 * Translate request parameters into `get_terms()` arguments.
	 *
	 * The shell has already mapped the parameters it owns (paging, search, ordering, parent); this
	 * is where a provider reads its OWN request parameters — the ones its DataViews filter fields
	 * send — and turns them into term-query arguments. Fail closed: an unparseable filter should
	 * narrow the result set, never widen it.
	 *
	 * The SAME arguments are used for the count query that produces `X-WP-Total`, minus paging, so
	 * a clause added here narrows the total as well as the page. That is the whole reason this is a
	 * filter on the arguments rather than a filter on the rows.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_term_query_args',
	 *     function ( array $args, WP_REST_Request $request, string $taxonomy ): array {
	 *         if ( 'featured' === $request->get_param( 'flag' ) ) {
	 *             $args['meta_key']   = 'is_featured'; // phpcs:ignore
	 *             $args['meta_value'] = '1';           // phpcs:ignore
	 *         }
	 *
	 *         return $args;
	 *     },
	 *     10,
	 *     3
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const TERM_QUERY_ARGS = 'admin_redesign_term_query_args';

	/**
	 * Shape the configuration payload printed for a term screen.
	 *
	 * The return value becomes `window.adminRedesignTerms`. Everything the client needs
	 * that is not a row belongs here: element lists for filters, capability flags, feature probes.
	 * It is printed into a script tag, so it must be JSON-serializable and must not carry anything
	 * the current user may not see.
	 *
	 * @var string
	 */
	public const TERM_CONFIG = 'admin_redesign_term_config';

	/**
	 * The registered TERM meta a term screen exposes as columns, filters, sorts and inline edits.
	 *
	 * Owned by Providers\TermMetaProvider, which derives it from the meta core's own REST term
	 * controller would expose for the taxonomy. Hook it to drop a key, relabel one, supply an
	 * element list its schema did not declare, or turn one read-only. Returning an empty array
	 * switches the provider off for that taxonomy.
	 *
	 * Separate from `META_FIELDS` for the same reason `TERM_SHAPE_ROW` is separate from
	 * `SHAPE_ROW`: a callback written to describe a post type's meta should never be handed a
	 * taxonomy and have to work out which it got.
	 *
	 * @var string
	 */
	public const TERM_META_FIELDS = 'admin_redesign_term_meta_fields';

	/**
	 * Whether ONE registered term meta key becomes a field at all.
	 *
	 * The gate in front of Providers\TermMetaProvider's derivation. The default rule is the post
	 * side's, one object type over: a key needs a human `label` and must not be protected —
	 * registering meta for REST is a decision about the API, giving it a LABEL is a decision that a
	 * person should read it.
	 *
	 * ```php
	 * add_filter(
	 *     'admin_redesign_term_meta_field_enabled',
	 *     function ( bool $enabled, string $meta_key, array $args, string $taxonomy ): bool {
	 *         return '_brand_logo_id' === $meta_key ? true : $enabled;
	 *     },
	 *     10,
	 *     4
	 * );
	 * ```
	 *
	 * @var string
	 */
	public const TERM_META_FIELD_ENABLED = 'admin_redesign_term_meta_field_enabled';

	/**
	 * Filters the icon URL per installed plugin on the Plugins screen.
	 *
	 * Receives the resolved map — wp.org's icon, else the plugin's bundled `assets/icon.svg`
	 * (`icon-256x256.png`, `icon-128x128.png`) — keyed
	 * by extension-less plugin file, plus `get_plugins()`. See `PluginIcons`.
	 *
	 * @var string
	 */
	public const PLUGIN_ICONS = 'admin_redesign_plugin_icons';

	/**
	 * Every filter the shell applies, keyed by short name.
	 *
	 * @return array<string, string>
	 */
	public static function all(): array {
		return [
			'shape_row'          => self::SHAPE_ROW,
			'query_args'         => self::QUERY_ARGS,
			'ep_integrate'       => self::EP_INTEGRATE,
			'date_sort_only'     => self::DATE_SORT_ONLY,
			'config'             => self::CONFIG,
			'update_field'       => self::UPDATE_FIELD,
			'taxonomies'         => self::TAXONOMIES,
			'meta_fields'        => self::META_FIELDS,
			'meta_field_enabled' => self::META_FIELD_ENABLED,
			'primary_image'      => self::PRIMARY_IMAGE_FIELD,
			'term_shape_row'     => self::TERM_SHAPE_ROW,
			'term_query_args'    => self::TERM_QUERY_ARGS,
			'term_config'        => self::TERM_CONFIG,
			'term_meta_fields'   => self::TERM_META_FIELDS,
			'term_meta_enabled'  => self::TERM_META_FIELD_ENABLED,
			'plugin_icons'       => self::PLUGIN_ICONS,
		];
	}
}
