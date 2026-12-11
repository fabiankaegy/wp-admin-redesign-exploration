<?php
/**
 * Taxonomy columns, filters, and term elements.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Post;
use WP_REST_Request;
use WP_Taxonomy;

/**
 * TaxonomyProvider module.
 *
 * Derived, never enumerated: the taxonomies a list exposes are the post type's own, filtered
 * to the ones that are already visible in the admin and through REST. A site that adds a
 * taxonomy gets a column and a filter for it without touching this plugin, and a taxonomy that
 * is deliberately hidden stays hidden.
 *
 * The two visibility flags are both load-bearing. `show_ui` false means the site has decided
 * editors should not see this taxonomy, and `show_in_rest` false usually means the terms carry
 * something the site does not consider client-safe — either one is a reason not to serialize
 * every term name into a script tag.
 *
 * @package AdminRedesign\Providers
 */
class TaxonomyProvider implements ModuleInterface {

	use Module;

	/**
	 * The most terms embedded in the config payload for one taxonomy.
	 *
	 * A filter that has to serialize 40,000 tag names into the page is not a filter, it is a
	 * page-weight regression. Above the cap the field still exists as a column; it simply
	 * offers no element list, so it renders values without claiming to be filterable.
	 *
	 * @var int
	 */
	public const MAX_TERM_ELEMENTS = 250;

	/**
	 * Can this module be registered?
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return true;
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_filter( Filters::CONFIG, [ $this, 'add_taxonomies_to_config' ], 10, 2 );
		add_filter( Filters::QUERY_ARGS, [ $this, 'add_tax_query' ], 10, 3 );
		add_filter( Filters::SHAPE_ROW, [ $this, 'add_term_names_to_row' ], 10, 3 );
	}

	/**
	 * The taxonomies one list exposes, keyed by the DataViews field id.
	 *
	 * The field id is the taxonomy slug run through `sanitize_key()`, which is already what a
	 * taxonomy slug is — so the id is stable, and a provider hooking the row filter can write
	 * to `$row[ $taxonomy ]` without a lookup.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, array{taxonomy: string, label: string, hierarchical: bool}>
	 */
	public static function get_taxonomies( string $post_type ): array {
		$taxonomies = [];

		foreach ( get_object_taxonomies( $post_type, 'objects' ) as $taxonomy ) {
			if ( ! $taxonomy instanceof WP_Taxonomy ) {
				continue;
			}

			if ( empty( $taxonomy->show_ui ) || empty( $taxonomy->show_in_rest ) ) {
				continue;
			}

			$taxonomies[ sanitize_key( $taxonomy->name ) ] = [
				'taxonomy'     => (string) $taxonomy->name,
				'label'        => (string) ( $taxonomy->labels->name ?? $taxonomy->name ),
				'hierarchical' => (bool) $taxonomy->hierarchical,
				// The key this taxonomy's terms live under in a core REST post response, which is
				// what the quick-edit panel reads and writes. `rest_base` is often not the slug
				// (`post_tag` is exposed as `tags`), so it cannot be derived client-side.
				'restBase'     => (string) ( ! empty( $taxonomy->rest_base ) ? $taxonomy->rest_base : $taxonomy->name ),
			];
		}

		/**
		 * The taxonomies a DataViews list exposes as columns and filters.
		 *
		 * Hook to drop a taxonomy, relabel one, or add one the derivation skipped. The array is
		 * keyed by DataViews field id; each entry needs `taxonomy` and `label`.
		 *
		 * @param array<string, array{taxonomy: string, label: string, hierarchical: bool}> $taxonomies Derived taxonomies.
		 * @param string                                                                    $post_type  Post type slug.
		 */
		$filtered = apply_filters( Filters::TAXONOMIES, $taxonomies, $post_type );

		return is_array( $filtered ) ? $filtered : $taxonomies;
	}

	/**
	 * A term name as plain text, for display.
	 *
	 * WordPress stores term names HTML-escaped: `sanitize_term()` runs `pre_term_name` through kses,
	 * so "Food & Drink" is saved as `Food &amp; Drink`. The screens render every name as React text,
	 * which escapes it again, so the stored form would show its entities. Decoding here is safe for
	 * the same reason, and a name written back from the inline editor is escaped again on save.
	 *
	 * @param string $name Term name as stored.
	 *
	 * @return string Decoded name.
	 */
	public static function display_name( string $name ): string {
		return html_entity_decode( $name, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	}

	/**
	 * Publish the taxonomies, with their term elements, into the config payload.
	 *
	 * @param array<string, mixed> $config    Config payload.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_taxonomies_to_config( $config, $post_type ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$taxonomies = [];

		foreach ( self::get_taxonomies( (string) $post_type ) as $field_id => $entry ) {
			$taxonomies[ $field_id ] = [
				'taxonomy'     => (string) $entry['taxonomy'],
				'label'        => (string) $entry['label'],
				'hierarchical' => ! empty( $entry['hierarchical'] ),
				'restBase'     => (string) ( $entry['restBase'] ?? $entry['taxonomy'] ),
				'elements'     => self::get_term_elements( (string) $entry['taxonomy'] ),
			];
		}

		$config['taxonomies'] = $taxonomies;

		return $config;
	}

	/**
	 * Term elements for one taxonomy, or an empty list when it is too large to embed.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<int, array{value: string, label: string, id: int}>
	 */
	public static function get_term_elements( string $taxonomy ): array {
		if ( ! taxonomy_exists( $taxonomy ) ) {
			return [];
		}

		$count = wp_count_terms(
			[
				'taxonomy'   => $taxonomy,
				'hide_empty' => false,
			]
		);

		if ( is_wp_error( $count ) || (int) $count > self::MAX_TERM_ELEMENTS ) {
			return [];
		}

		$terms = get_terms(
			[
				'taxonomy'   => $taxonomy,
				'hide_empty' => false,
				'orderby'    => 'name',
				'order'      => 'ASC',
				'number'     => self::MAX_TERM_ELEMENTS,
			]
		);

		if ( is_wp_error( $terms ) || empty( $terms ) ) {
			return [];
		}

		$elements = [];

		foreach ( $terms as $term ) {
			$elements[] = [
				// The slug, not the term ID: a filter that survives an export/import round
				// trip is worth more than one that saves a lookup.
				'value' => (string) $term->slug,
				'label' => self::display_name( (string) $term->name ),
				// The ID as well, because a WRITE has no choice: core's REST post endpoint takes
				// term IDs, not slugs. The filter reads `value`, the quick-edit panel reads `id`,
				// and neither has to look the other up.
				'id'    => (int) $term->term_id,
			];
		}

		return $elements;
	}

	/**
	 * Turn taxonomy filter parameters into a `tax_query`.
	 *
	 * Existing clauses are preserved and the relation is ANDed: two taxonomy filters narrow
	 * together, which is what a stack of filter chips looks like it should do.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_tax_query( $query_args, $request, $post_type ) {
		if ( ! is_array( $query_args ) || ! $request instanceof WP_REST_Request ) {
			return $query_args;
		}

		$clauses = [];

		if ( isset( $query_args['tax_query'] ) && is_array( $query_args['tax_query'] ) ) {
			foreach ( $query_args['tax_query'] as $key => $clause ) {
				if ( 'relation' !== $key && is_array( $clause ) ) {
					$clauses[] = $clause;
				}
			}
		}

		foreach ( self::get_taxonomies( (string) $post_type ) as $field_id => $entry ) {
			$raw = $request->get_param( $field_id );

			if ( null === $raw || '' === $raw ) {
				continue;
			}

			$slugs = is_array( $raw ) ? $raw : explode( ',', (string) $raw );
			$slugs = array_values( array_filter( array_map( 'sanitize_title', $slugs ) ) );

			if ( empty( $slugs ) ) {
				continue;
			}

			$clauses[] = [
				'taxonomy' => (string) $entry['taxonomy'],
				'field'    => 'slug',
				'terms'    => $slugs,
			];
		}

		if ( empty( $clauses ) ) {
			return $query_args;
		}

		// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query -- a taxonomy filter is a taxonomy query; there is no faster shape for it.
		$query_args['tax_query'] = $clauses;

		if ( count( $clauses ) > 1 ) {
			$query_args['tax_query']['relation'] = 'AND';
		}

		return $query_args;
	}

	/**
	 * Add each taxonomy's term names to the row.
	 *
	 * Names, not IDs or objects: the cell prints a comma-separated list, and shipping term
	 * objects would multiply the response size for data the table never shows. The term cache
	 * is already primed by the list query's `update_post_term_cache`, so this costs no
	 * queries.
	 *
	 * @param array<string, mixed> $row       Row.
	 * @param WP_Post              $post      Post.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_term_names_to_row( $row, $post, $post_type ) {
		if ( ! is_array( $row ) || ! $post instanceof WP_Post ) {
			return $row;
		}

		foreach ( self::get_taxonomies( (string) $post_type ) as $field_id => $entry ) {
			$terms = get_the_terms( $post, (string) $entry['taxonomy'] );

			if ( is_wp_error( $terms ) || empty( $terms ) ) {
				$row[ $field_id ] = '';
				continue;
			}

			$names = [];

			foreach ( $terms as $term ) {
				// @phpstan-ignore isset.property (WordPress fills these from registration or row data, which can be null despite the declared type)
				if ( is_object( $term ) && isset( $term->name ) ) {
					$names[] = self::display_name( (string) $term->name );
				}
			}

			$row[ $field_id ] = implode( ', ', array_filter( $names ) );
		}

		return $row;
	}
}
