<?php
/**
 * Registered term meta as columns, filters, sorts and inline edits.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_REST_Request;
use WP_Term;
use WP_Term_Query;

/**
 * TermMetaProvider module.
 *
 * The taxonomy twin of `Providers\MetaProvider`, working to the same contract: derived, never
 * enumerated, from exactly the meta core's REST TERM controller would expose for the taxonomy — the
 * same merge core does (`register_term_meta` with no taxonomy, then the taxonomy's own on top).
 * `show_in_rest` is the site's own statement that a key is client-safe, so it is the only opt-in
 * this provider needs.
 *
 * The derivation itself is `Providers\MetaSchema`'s, shared with the post side so a colour gets a
 * swatch and an attachment gets a thumbnail on both screens for the same reasons. What is here is
 * everything that only makes sense for a term.
 *
 * Three of those differ from the post side in ways worth knowing:
 *
 * - **The write goes to core.** There is no term field endpoint, because `/wp/v2/{rest_base}/{id}`
 *   already takes a nested `meta` object and runs the key's registered `sanitize_callback` and
 *   `auth_callback` through `WP_REST_Term_Meta_Fields`. Reimplementing that would be a second place
 *   for the rules to live. So this provider reads, filters and sorts; it never writes.
 * - **The sort joins a derived table**, not the meta table. `WP_Term_Query`'s clause filter has no
 *   `groupby` piece — see `sort_by_meta()`.
 * - **Attachment caches are primed on `get_terms`**, since terms never pass through `the_posts`.
 *
 * @package AdminRedesign\Providers
 */
class TermMetaProvider implements ModuleInterface {

	use Module;

	/**
	 * Query var carrying a resolved meta sort into the `terms_clauses` filter.
	 *
	 * Public because `REST\TermsController` strips it from the count query: the sort is about
	 * ordering a page, and materializing its join to count rows is work for an answer the count
	 * does not use.
	 *
	 * @var string
	 */
	public const SORT_QUERY_VAR = 'admin_redesign_term_meta_sort';

	/**
	 * SQL alias for the sort's own join. A constant, so it never comes from a request.
	 *
	 * @var string
	 */
	private const SORT_ALIAS = 'admin_redesign_term_meta_sort';

	/**
	 * Column the sort's derived table exposes its value under.
	 *
	 * @var string
	 */
	private const SORT_COLUMN = 'admin_redesign_sort_value';

	/**
	 * Query var naming the taxonomy whose attachment caches `get_terms` should prime.
	 *
	 * @var string
	 */
	private const MEDIA_QUERY_VAR = 'admin_redesign_term_meta_media';

	/**
	 * Derived fields, memoized per taxonomy for the life of the request.
	 *
	 * @var array<string, array<string, array<string, mixed>>>
	 */
	private static array $cache = [];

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
		add_filter( Filters::TERM_CONFIG, [ $this, 'add_meta_to_config' ], 10, 2 );
		add_filter( Filters::TERM_SHAPE_ROW, [ $this, 'add_meta_to_row' ], 10, 3 );
		add_filter( Filters::TERM_QUERY_ARGS, [ $this, 'add_meta_query' ], 10, 3 );
		add_filter( 'get_terms', [ $this, 'prime_attachment_caches' ], 10, 4 );
	}

	/**
	 * The meta fields one term screen exposes, keyed by DataViews field id.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function get_meta_fields( string $taxonomy ): array {
		if ( isset( self::$cache[ $taxonomy ] ) ) {
			return self::$cache[ $taxonomy ];
		}

		$fields = [];

		foreach ( self::get_registered_keys( $taxonomy ) as $meta_key => $args ) {
			if ( count( $fields ) >= MetaSchema::MAX_FIELDS ) {
				break;
			}

			$entry = MetaSchema::describe(
				(string) $meta_key,
				(array) $args,
				static function ( string $key, array $registration, array $schema ) use ( $taxonomy ): bool {
					return self::is_key_enabled( $key, $registration, $schema, $taxonomy );
				}
			);

			if ( null === $entry ) {
				continue;
			}

			/*
			 * First key wins. Two meta keys can differ only in a character a field id may not
			 * contain, and the alternative to dropping the second is two fields with one id.
			 */
			if ( isset( $fields[ $entry['fieldId'] ] ) ) {
				continue;
			}

			$fields[ $entry['fieldId'] ] = $entry;
		}

		/**
		 * The registered term meta a DataViews term screen exposes.
		 *
		 * This filter is documented in src/Filters.php.
		 *
		 * @param array<string, array<string, mixed>> $fields   Derived fields, keyed by field id.
		 * @param string                              $taxonomy Taxonomy slug.
		 */
		$filtered = apply_filters( Filters::TERM_META_FIELDS, $fields, $taxonomy );

		self::$cache[ $taxonomy ] = is_array( $filtered ) ? $filtered : $fields;

		return self::$cache[ $taxonomy ];
	}

	/**
	 * The registered meta keys core's REST term controller would expose for a taxonomy.
	 *
	 * The merge order is core's, from `WP_REST_Meta_Fields::get_registered_fields()`: keys
	 * registered for every term (`register_term_meta` with no taxonomy) first, then the taxonomy's
	 * own on top, so a taxonomy that re-registers a key with a better label or a tighter schema
	 * wins.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function get_registered_keys( string $taxonomy ): array {
		return array_merge(
			get_registered_meta_keys( 'term' ),
			get_registered_meta_keys( 'term', $taxonomy )
		);
	}

	/**
	 * Whether one registered key becomes a field, before anything else is derived.
	 *
	 * The post side's rule, one object type over — see `MetaSchema::has_label()` for why a label is
	 * the interesting half of it. `is_protected_meta( $key, 'term' )` is the other half: a leading
	 * underscore is WordPress's OWN marker for "internal", and passing the right meta type matters
	 * because the `is_protected_meta` filter is handed it and a site may answer differently for
	 * terms than for posts.
	 *
	 * @param string               $meta_key Meta key.
	 * @param array<string, mixed> $args     Registration args.
	 * @param array<string, mixed> $schema   REST schema.
	 * @param string               $taxonomy Taxonomy slug.
	 *
	 * @return bool
	 */
	private static function is_key_enabled( string $meta_key, array $args, array $schema, string $taxonomy ): bool {
		$enabled = MetaSchema::has_label( $args, $schema ) && ! is_protected_meta( $meta_key, 'term' );

		/** This filter is documented in src/Filters.php */
		return (bool) apply_filters( Filters::TERM_META_FIELD_ENABLED, $enabled, $meta_key, $args, $taxonomy );
	}

	/**
	 * Whether a taxonomy has any field rendered as an attachment.
	 *
	 * The probe `Admin\BootPages\TermsScreen` gates `wp_enqueue_media()` on. The media frame is the
	 * whole Backbone media stack, and a term screen with no image field has no use for it.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return bool
	 */
	public static function has_attachment_field( string $taxonomy ): bool {
		foreach ( self::get_meta_fields( $taxonomy ) as $entry ) {
			if ( MetaSchema::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Publish the derived fields into the config payload.
	 *
	 * @param array<string, mixed> $config   Config payload.
	 * @param string               $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_meta_to_config( $config, $taxonomy ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$published = [];

		foreach ( self::get_meta_fields( (string) $taxonomy ) as $field_id => $entry ) {
			$published[] = MetaSchema::publish( (string) $field_id, $entry );
		}

		$config['meta'] = $published;

		return $config;
	}

	/**
	 * Add each field's value — and whether this actor may change it — to the row.
	 *
	 * Editability is per ROW, not per screen, because that is where the answer lives:
	 * `edit_term_meta` maps through `edit_term` on the specific term AND the key's own
	 * `auth_callback`, so the answer can genuinely differ down a single column. Publishing it per
	 * row is what lets the cell render a control in the first case and plain text in the second,
	 * instead of offering an edit that 403s.
	 *
	 * No queries: `WP_Term_Query` primes the term meta cache for the page it returned
	 * (`update_term_meta_cache`, on by default), and a capability check is arithmetic over
	 * already-loaded roles.
	 *
	 * @param array<string, mixed> $row      Row.
	 * @param WP_Term              $term     Term.
	 * @param string               $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_meta_to_row( $row, $term, $taxonomy ) {
		if ( ! is_array( $row ) || ! $term instanceof WP_Term ) {
			return $row;
		}

		$fields = self::get_meta_fields( (string) $taxonomy );

		if ( empty( $fields ) ) {
			return $row;
		}

		$values   = [];
		$editable = [];
		$media    = [];

		foreach ( $fields as $field_id => $entry ) {
			$meta_key = (string) ( $entry['key'] ?? '' );

			if ( '' === $meta_key ) {
				continue;
			}

			$values[ $field_id ] = MetaSchema::cast_out(
				get_term_meta( $term->term_id, $meta_key, true ),
				(string) ( $entry['type'] ?? 'string' )
			);

			if ( MetaSchema::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) ) {
				$resolved = MetaSchema::resolve_attachment( (int) $values[ $field_id ] );

				if ( null !== $resolved ) {
					$media[ $field_id ] = $resolved;
				}
			}

			if ( ! empty( $entry['editable'] ) && current_user_can( 'edit_term_meta', $term->term_id, $meta_key ) ) {
				$editable[] = (string) $field_id;
			}
		}

		$row['meta']         = $values;
		$row['metaEditable'] = $editable;

		/*
		 * Resolved attachments live BESIDE the values rather than replacing them. `meta` stays the
		 * scalar the query layer, the filter param and the write all address; a cell that wants to
		 * draw the image reads here. Absent entirely when nothing resolved, so the payload of a
		 * screen with no images is not one empty object per row.
		 */
		if ( ! empty( $media ) ) {
			$row['metaMedia'] = $media;
		}

		return $row;
	}

	/**
	 * Prime the attachment caches for a whole page of terms in one go.
	 *
	 * Without this, every image on the screen is its own pair of queries — `get_post()` for the
	 * attachment and `get_post_meta()` for its sizes — so a twenty-row screen with two image
	 * columns would add eighty queries that the row loop then makes one at a time.
	 *
	 * `get_terms` is the term equivalent of `the_posts`: it fires after `WP_Term_Query` has already
	 * primed the returned terms' own meta and before the controller shapes a single row, so reading
	 * the attachment IDs here is free and every `resolve_attachment()` below is a cache hit.
	 *
	 * Stays hooked, guarded by the query var, for the same reason `sort_by_meta()` does:
	 * `remove_filter()` from inside a running callback resorts `WP_Hook`'s active iteration and
	 * silently skips whatever was queued behind it.
	 *
	 * @param mixed                $terms      Terms the query found.
	 * @param string[]|string|null $taxonomies Taxonomies queried.
	 * @param array<string, mixed> $args       Query vars, ours included.
	 * @param WP_Term_Query|null   $term_query Query.
	 *
	 * @return mixed
	 */
	public function prime_attachment_caches( $terms, $taxonomies = null, $args = [], $term_query = null ) {
		unset( $taxonomies, $term_query );

		if ( ! is_array( $terms ) || empty( $terms ) || ! is_array( $args ) ) {
			return $terms;
		}

		$taxonomy = (string) ( $args[ self::MEDIA_QUERY_VAR ] ?? '' );

		if ( '' === $taxonomy ) {
			return $terms;
		}

		$keys = [];

		foreach ( self::get_meta_fields( $taxonomy ) as $entry ) {
			if ( MetaSchema::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) && ! empty( $entry['key'] ) ) {
				$keys[] = (string) $entry['key'];
			}
		}

		if ( empty( $keys ) ) {
			return $terms;
		}

		$ids = [];

		foreach ( $terms as $term ) {
			// `fields` may be anything from `all` to `ids`; only the object form has meta to read.
			if ( ! $term instanceof WP_Term ) {
				continue;
			}

			foreach ( $keys as $key ) {
				$id = (int) get_term_meta( $term->term_id, $key, true );

				if ( $id > 0 ) {
					$ids[ $id ] = $id;
				}
			}
		}

		if ( ! empty( $ids ) ) {
			_prime_post_caches( array_values( $ids ), false, true );
		}

		return $terms;
	}

	/**
	 * Turn the meta filter parameters and a meta sort into `get_terms()` arguments.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $taxonomy   Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_meta_query( $query_args, $request, $taxonomy ) {
		if ( ! is_array( $query_args ) || ! $request instanceof WP_REST_Request ) {
			return $query_args;
		}

		$fields = self::get_meta_fields( (string) $taxonomy );

		if ( empty( $fields ) ) {
			return $query_args;
		}

		/*
		 * Tell `prime_attachment_caches()` this query is one of ours, so it can resolve a page of
		 * images in two queries instead of two per image.
		 */
		foreach ( $fields as $entry ) {
			if ( MetaSchema::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) ) {
				$query_args[ self::MEDIA_QUERY_VAR ] = (string) $taxonomy;
				break;
			}
		}

		$clauses = MetaSchema::existing_clauses( $query_args );

		foreach ( $fields as $field_id => $entry ) {
			$clause = MetaSchema::build_filter_clause( $request, (string) $field_id, $entry );

			/*
			 * A filter that cannot match anything narrows to nothing rather than widening to
			 * everything. `include => [ 0 ]` is the term equivalent of `post__in => [ 0 ]`: no term
			 * has ID 0, so the page and the count both come back empty.
			 */
			if ( false === $clause ) {
				$query_args['include'] = [ 0 ];

				return $query_args;
			}

			if ( null !== $clause ) {
				$clauses[] = $clause;
			}
		}

		if ( ! empty( $clauses ) ) {
			if ( count( $clauses ) > 1 ) {
				$clauses['relation'] = 'AND';
			}

			// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- a meta filter is a meta query; there is no faster shape for it.
			$query_args['meta_query'] = $clauses;
		}

		return $this->apply_sort( $query_args, $request, $fields );
	}

	/**
	 * Arrange a meta sort, if the request asked for one.
	 *
	 * The controller has already clamped its own `orderby` to the columns `WP_Term_Query` orders by
	 * natively, so a meta field id only ever survives in the raw request. Reading it back from
	 * there rather than from `$query_args` is the point: by the time this runs, `orderby` says
	 * `name`.
	 *
	 * @param array<string, mixed>                $query_args Query args.
	 * @param WP_REST_Request                     $request    Request.
	 * @param array<string, array<string, mixed>> $fields     Derived fields.
	 *
	 * @return array<string, mixed>
	 */
	private function apply_sort( array $query_args, WP_REST_Request $request, array $fields ): array {
		$entry = $fields[ (string) $request->get_param( 'orderby' ) ] ?? null;

		if ( ! is_array( $entry ) || empty( $entry['sortable'] ) || empty( $entry['key'] ) ) {
			return $query_args;
		}

		$order = strtoupper( (string) $request->get_param( 'order' ) );

		$query_args[ self::SORT_QUERY_VAR ] = [
			'key'   => (string) $entry['key'],
			'order' => 'DESC' === $order ? 'DESC' : 'ASC',
			'type'  => (string) ( $entry['type'] ?? 'string' ),
		];

		add_filter( 'terms_clauses', [ $this, 'sort_by_meta' ], 10, 3 );

		return $query_args;
	}

	/**
	 * Join the sort key and order by it.
	 *
	 * Applies to the query that carries the sort query var and to nothing else — which is what
	 * makes it safe to leave hooked for the rest of the request, and leaving it hooked is
	 * deliberate: `remove_filter()` from inside a running callback resorts `WP_Hook`'s active
	 * iteration and silently skips whatever was queued behind it.
	 *
	 * **A derived table, not a plain `LEFT JOIN` on `wp_termmeta`**, and the reason is a hole in
	 * core's clause filter. `WP_Term_Query`'s `terms_clauses` pieces are `fields`, `join`, `where`,
	 * `distinct`, `orderby`, `order` and `limits` — there is **no `groupby`**, which is what
	 * `MetaProvider` uses on the post side to collapse the duplicate rows a plain join produces
	 * when a key registered `single` has more than one row in the table (`add_term_meta()` does not
	 * care what `register_term_meta()` promised). `DISTINCT` is not the substitute it looks like:
	 * with it, MySQL refuses an `ORDER BY` over a column that is not in the SELECT list. Grouping
	 * inside a derived table gets one row per term with no `groupby` clause and no change to what
	 * is selected.
	 *
	 * The cast goes INSIDE the aggregate for the numeric types, so a term with rows `'9'` and
	 * `'10'` sorts by 10 rather than by the string `'9'`.
	 *
	 * A `LEFT` join is the whole point of not using `meta_query` for this. Every orderable
	 * `meta_query` shape needs a clause that MATCHES, and a matching clause is an `INNER JOIN` — so
	 * a term that has never had the key written would not sort last, it would be gone. Sorting a
	 * column is not filtering it, and a sort that silently drops rows moves the total and changes
	 * the pagination with nothing on screen to say why.
	 *
	 * `t.term_id` trails the sort as a tiebreaker: without it, terms sharing a value come back in
	 * whatever order the database felt like, which is not stable between requests — and an unstable
	 * sort under pagination shows one row on two pages and skips another entirely.
	 *
	 * Terms with no value sort where SQL puts NULL: first ascending, last descending. That is the
	 * honest answer — "no sort order set" is not a sort order of zero.
	 *
	 * @param mixed                $clauses    SQL clauses.
	 * @param string[]|string|null $taxonomies Taxonomies queried.
	 * @param array<string, mixed> $args       Query vars, ours included.
	 *
	 * @return mixed
	 */
	public function sort_by_meta( $clauses, $taxonomies = null, $args = [] ) {
		unset( $taxonomies );

		if ( ! is_array( $clauses ) || ! is_array( $args ) ) {
			return $clauses;
		}

		$sort = $args[ self::SORT_QUERY_VAR ] ?? null;

		if ( ! is_array( $sort ) || empty( $sort['key'] ) ) {
			return $clauses;
		}

		global $wpdb;

		$alias  = self::SORT_ALIAS;
		$column = self::SORT_COLUMN;
		$order  = 'DESC' === ( $sort['order'] ?? '' ) ? 'DESC' : 'ASC';

		/*
		 * Already joined. A second instance of this provider hooked to the same filter would
		 * otherwise emit the alias twice, and a duplicate table alias is not a degraded query —
		 * MySQL refuses it outright and the screen comes back empty.
		 */
		if ( str_contains( (string) ( $clauses['join'] ?? '' ), $alias ) ) {
			return $clauses;
		}

		$aggregate = MetaSchema::order_expression( (string) ( $sort['type'] ?? 'string' ), 'meta_value' );

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $alias, $column and the
		// cast inside $aggregate are class constants chosen from a closed set; the meta key, which
		// IS a request value, is the %s placeholder.
		$clauses['join'] = ( $clauses['join'] ?? '' ) . $wpdb->prepare(
			" LEFT JOIN ( SELECT term_id, MAX({$aggregate}) AS {$column} FROM {$wpdb->termmeta} WHERE meta_key = %s GROUP BY term_id ) AS {$alias} ON ( {$alias}.term_id = t.term_id )",
			(string) $sort['key']
		);

		/*
		 * The order is baked into the ORDER BY rather than left to the `order` piece, because the
		 * tiebreaker needs its own direction: core assembles the final clause as "$orderby $order",
		 * so a trailing `t.term_id DESC` would otherwise be followed by a second direction keyword.
		 */
		$clauses['orderby'] = "ORDER BY {$alias}.{$column} {$order}, t.term_id DESC";
		$clauses['order']   = '';
		// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared

		return $clauses;
	}
}
