<?php
/**
 * Registered post meta as columns, filters, sorts and inline edits.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Admin\BootPages\ListScreen;
use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Error;
use WP_Post;
use WP_REST_Request;

/**
 * MetaProvider module.
 *
 * Derived, never enumerated — the same contract Providers\TaxonomyProvider works to. What makes a
 * custom post type worth its own screen is its OWN data, and on a WordPress site that data is post
 * meta. A `recipe` list showing title, status, author and date is a list of rows you cannot tell
 * apart; the same list showing prep time, course and difficulty is the screen somebody actually
 * wanted.
 *
 * The eligibility rule is core's own: this reads exactly the meta core's REST post controller
 * would expose for the post type, by the same merge (`register_meta` with no `object_subtype`,
 * then the post type's own registrations on top). `show_in_rest` is the site's own statement that a
 * key is client-safe, so it is the only opt-in this provider needs — a project that registers its
 * meta properly gets its columns without touching this plugin.
 *
 * What it deliberately does NOT model:
 *
 * - **Non-`single` meta.** A key with several values per post is a list, not a cell. Core wraps it
 *   in an `array` schema and so would this, and a column of comma-joined values that cannot be
 *   sorted, filtered or edited is a column pretending to be one.
 * - **`array` and `object` typed meta.** Same reason, one level up: there is no honest table cell
 *   for a nested structure, and no inline control that could edit one.
 * - **Unregistered meta.** `get_post_custom()` would find it, and exposing it would mean
 *   serializing whatever a plugin happened to stash on the post into a script tag.
 *
 * Every derived field is available but hidden by default — see `Filters::META_FIELDS` and the
 * client's `getMetaEntries()`. A post type with thirty registered keys must not open as a
 * thirty-column table, and registration order is not significance order, so there is no honest way
 * to pick three of them. Naming the ones that matter is the site's call, through WordPress 7.1's
 * `get_entity_view_config_posttype_{$post_type}` filter, which these screens already honour.
 *
 * The half of this that is about a REGISTRATION rather than about a post — the type and subtype
 * derivation, the element list, the label, the casts, the filter clause shapes — lives in
 * `Providers\MetaSchema`, which `Providers\TermMetaProvider` reads too. What is left here is
 * everything that only makes sense for a post: which registry to read, `edit_post_meta`, the row
 * shape, `WP_Query` arguments, and the `posts_clauses` sort join.
 *
 * @package AdminRedesign\Providers
 */
class MetaProvider implements ModuleInterface {

	use Module;

	/**
	 * Prefix every derived field id carries.
	 *
	 * Aliases of the `MetaSchema` constants rather than a second definition. They were public API
	 * on this class before the derivation moved, so a consumer that named
	 * `MetaProvider::SUBTYPE_ATTACHMENT` still resolves — and there is exactly one value behind
	 * each of them, which is the point of the aliasing.
	 *
	 * @var string
	 */
	public const FIELD_PREFIX = MetaSchema::FIELD_PREFIX;

	/**
	 * The most derived fields one list exposes.
	 *
	 * @var int
	 */
	public const MAX_FIELDS = MetaSchema::MAX_FIELDS;

	/**
	 * Meta types that make an honest table cell.
	 *
	 * @var string[]
	 */
	public const SCALAR_TYPES = MetaSchema::SCALAR_TYPES;

	/**
	 * Render as a colour swatch beside its value.
	 *
	 * @var string
	 */
	public const SUBTYPE_COLOR = MetaSchema::SUBTYPE_COLOR;

	/**
	 * Render as the attachment's image.
	 *
	 * @var string
	 */
	public const SUBTYPE_ATTACHMENT = MetaSchema::SUBTYPE_ATTACHMENT;

	/**
	 * Render as a link to itself.
	 *
	 * @var string
	 */
	public const SUBTYPE_URL = MetaSchema::SUBTYPE_URL;

	/**
	 * Render as a `mailto:` link.
	 *
	 * @var string
	 */
	public const SUBTYPE_EMAIL = MetaSchema::SUBTYPE_EMAIL;

	/**
	 * Render in the site's own admin date format rather than as the stored string.
	 *
	 * @var string
	 */
	public const SUBTYPE_DATE = MetaSchema::SUBTYPE_DATE;

	/**
	 * Image size the row's resolved attachment URL is taken at.
	 *
	 * @var string
	 */
	public const ATTACHMENT_SIZE = MetaSchema::ATTACHMENT_SIZE;

	/**
	 * Query var carrying a resolved meta sort into the `posts_clauses` filter.
	 *
	 * @var string
	 */
	private const SORT_QUERY_VAR = 'admin_redesign_meta_sort';

	/**
	 * SQL alias for the sort's own join. A constant, so it never comes from a request.
	 *
	 * @var string
	 */
	private const SORT_ALIAS = 'admin_redesign_meta_sort';

	/**
	 * Query var naming the post type whose attachment caches `the_posts` should prime.
	 *
	 * The post type rather than a boolean, because the callback has to look the field list up again
	 * and `WP_Query` does not otherwise know which of our lists it belongs to.
	 *
	 * @var string
	 */
	public const MEDIA_QUERY_VAR = 'admin_redesign_meta_media';

	/**
	 * Derived fields, memoized per post type for the life of the request.
	 *
	 * Not a transient: the derivation is a couple of array walks over the global meta registry,
	 * and a persisted cache would need invalidating every time a plugin that registers meta
	 * activates. The memo exists so a fifty-row response does not repeat the walk fifty times.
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
	 * The write runs at priority 20, matching Providers\TitleProvider: a site that wants
	 * different semantics for one of its own meta keys claims the field at the default priority
	 * and this never sees it.
	 *
	 * @return void
	 */
	public function register(): void {
		add_filter( Filters::CONFIG, [ $this, 'add_meta_to_config' ], 10, 2 );
		add_filter( Filters::SHAPE_ROW, [ $this, 'add_meta_to_row' ], 10, 3 );
		add_filter( Filters::QUERY_ARGS, [ $this, 'add_meta_query' ], 10, 3 );
		add_filter( Filters::UPDATE_FIELD, [ $this, 'update_meta' ], 20, 5 );
		add_filter( 'the_posts', [ $this, 'prime_attachment_caches' ], 10, 2 );
	}

	/**
	 * The meta fields one list exposes, keyed by DataViews field id.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function get_meta_fields( string $post_type ): array {
		if ( isset( self::$cache[ $post_type ] ) ) {
			return self::$cache[ $post_type ];
		}

		$fields = [];

		foreach ( self::get_registered_keys( $post_type ) as $meta_key => $args ) {
			if ( count( $fields ) >= self::MAX_FIELDS ) {
				break;
			}

			$entry = self::describe( (string) $meta_key, (array) $args, $post_type );

			if ( null === $entry ) {
				continue;
			}

			/*
			 * First key wins. Two meta keys can differ only in a character a field id may not
			 * contain, and the alternative to dropping the second is two fields with one id —
			 * where the row value, the filter param and the write would all belong to whichever
			 * one was described last.
			 */
			if ( isset( $fields[ $entry['fieldId'] ] ) ) {
				continue;
			}

			$fields[ $entry['fieldId'] ] = $entry;
		}

		/**
		 * The registered post meta a DataViews list exposes.
		 *
		 * Keyed by DataViews field id. Hook it to drop a key, relabel one, supply an element list
		 * the schema did not declare, or turn one read-only:
		 *
		 * ```php
		 * add_filter(
		 *     'admin_redesign_meta_fields',
		 *     function ( array $fields, string $post_type ): array {
		 *         // Computed by an importer — showing it is useful, hand-editing it is not.
		 *         if ( isset( $fields['meta_word_count'] ) ) {
		 *             $fields['meta_word_count']['editable'] = false;
		 *         }
		 *
		 *         unset( $fields['meta_internal_checksum'] );
		 *
		 *         return $fields;
		 *     },
		 *     10,
		 *     2
		 * );
		 * ```
		 *
		 * Returning an empty array switches the whole provider off for that post type.
		 *
		 * Every entry needs `fieldId`, `key`, `label` and `type`; `elements`, `sortable`,
		 * `filterable`, `editable` and `description` all default. An entry whose `key` names meta
		 * that is not registered still works for reading, but loses the registered
		 * `sanitize_callback` on write and the `edit_post_meta` capability's auth callback with
		 * it — so prefer registering the meta over adding it here.
		 *
		 * @param array<string, array<string, mixed>> $fields    Derived fields, keyed by field id.
		 * @param string                              $post_type Post type slug.
		 */
		$filtered = apply_filters( Filters::META_FIELDS, $fields, $post_type );

		self::$cache[ $post_type ] = is_array( $filtered ) ? $filtered : $fields;

		return self::$cache[ $post_type ];
	}

	/**
	 * The registered meta keys core's REST controller would expose for a post type.
	 *
	 * The merge order is core's, from `WP_REST_Meta_Fields::get_registered_fields()`: keys
	 * registered for every post (`register_post_meta` with no `object_subtype`) first, then the
	 * post type's own on top, so a post type that re-registers a key with a better label or a
	 * tighter schema wins.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function get_registered_keys( string $post_type ): array {
		return array_merge(
			get_registered_meta_keys( 'post' ),
			get_registered_meta_keys( 'post', $post_type )
		);
	}

	/**
	 * Describe one registered meta key as a field, or null when it is not one.
	 *
	 * @param string               $meta_key  Meta key.
	 * @param array<string, mixed> $args      Registration args.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>|null
	 */
	private static function describe( string $meta_key, array $args, string $post_type ): ?array {
		return MetaSchema::describe(
			$meta_key,
			$args,
			static function ( string $key, array $registration, array $schema ) use ( $post_type ): bool {
				return self::is_key_enabled( $key, $registration, $schema, $post_type );
			}
		);
	}

	/**
	 * Whether one registered key becomes a field, before anything else is derived.
	 *
	 * Two default rules, and the interesting one is the label. `show_in_rest` is a decision about
	 * the API; a `label` is a decision that a PERSON should read this value. Core's own `footnotes`
	 * is the case that makes the difference concrete: it is registered on every post type that
	 * supports the editor, it is REST-visible, it is a single string — and it holds serialized JSON
	 * that no editor ever wants to see in a column. It has no label, and neither does any other
	 * internal key that got REST access because a block needed it.
	 *
	 * Protected keys are out for the same reason from the other direction: a leading underscore is
	 * WordPress's OWN marker for "internal", and `is_protected_meta()` is the function that knows
	 * it. That covers `_wp_page_template`, `_yoast_wpseo_*`, `_edit_last` and everything else a
	 * plugin stashes on the post.
	 *
	 * Neither rule is a judgement about correctness, so both are one filter away from being wrong.
	 *
	 * @param string               $meta_key  Meta key.
	 * @param array<string, mixed> $args      Registration args.
	 * @param array<string, mixed> $schema    REST schema.
	 * @param string               $post_type Post type slug.
	 *
	 * @return bool
	 */
	private static function is_key_enabled( string $meta_key, array $args, array $schema, string $post_type ): bool {
		$enabled = MetaSchema::has_label( $args, $schema ) && ! is_protected_meta( $meta_key, 'post' );

		/** This filter is documented in src/Filters.php */
		return (bool) apply_filters( Filters::META_FIELD_ENABLED, $enabled, $meta_key, $args, $post_type );
	}

	/**
	 * Publish the derived fields into the config payload.
	 *
	 * @param array<string, mixed> $config    Config payload.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_meta_to_config( $config, $post_type ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$post_type = (string) $post_type;
		$fields    = self::get_meta_fields( $post_type );
		$published = [];

		foreach ( $fields as $field_id => $entry ) {
			$published[] = MetaSchema::publish( (string) $field_id, $entry );
		}

		$config['meta'] = $published;

		/*
		 * Published at the top level rather than only as a per-entry flag, because the CLIENT
		 * consumer is `layouts.js` deciding one `mediaField` for the whole screen — not a cell
		 * asking about itself. One value, one place to read it.
		 */
		$config['primaryImageField'] = self::get_primary_image_field( $post_type, $fields );

		return $config;
	}

	/**
	 * Whether a post type has any field rendered as an attachment.
	 *
	 * The probe `Admin\BootPages\ListScreen` gates `wp_enqueue_media()` on. The media frame is the
	 * whole Backbone media stack — models, views, plupload, underscore — and a list with no image
	 * field has no use for it, so it is loaded per screen rather than per plugin.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return bool
	 */
	public static function has_attachment_field( string $post_type ): bool {
		foreach ( self::get_meta_fields( $post_type ) as $entry ) {
			if ( self::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * The field id whose image is this list's primary media, or null for the featured image.
	 *
	 * Auto-elected in exactly one situation: the post type has no featured image AND exactly one
	 * attachment field. There is no competing image and no arbitrary choice to make, so promoting it
	 * is the answer the site would have given. Anything less certain is left alone — a post type
	 * with two image fields has an opinion about which one leads, and registration order is not
	 * that opinion.
	 *
	 * @param string                              $post_type Post type slug.
	 * @param array<string, array<string, mixed>> $fields    Derived fields.
	 *
	 * @return string|null
	 */
	public static function get_primary_image_field( string $post_type, ?array $fields = null ): ?string {
		$fields = null === $fields ? self::get_meta_fields( $post_type ) : $fields;

		$declared = [];
		$images   = [];

		foreach ( $fields as $field_id => $entry ) {
			if ( self::SUBTYPE_ATTACHMENT !== ( $entry['subtype'] ?? null ) ) {
				continue;
			}

			$images[] = (string) $field_id;

			if ( ! empty( $entry['primaryImage'] ) ) {
				$declared[] = (string) $field_id;
			}
		}

		// A declaration wins, and the first one wins if a site declared two — which is a
		// contradiction rather than a choice, so it is not this function's job to arbitrate.
		$primary = $declared[0] ?? null;

		if ( null === $primary && 1 === count( $images ) && ! post_type_supports( $post_type, 'thumbnail' ) ) {
			$primary = $images[0];
		}

		/** This filter is documented in src/Filters.php */
		$filtered = apply_filters( Filters::PRIMARY_IMAGE_FIELD, $primary, $post_type, $fields );

		// A field id nobody registered would leave the layout pointing at nothing, which renders as
		// a permanently empty media slot rather than as an error.
		if ( ! is_string( $filtered ) || ! isset( $fields[ $filtered ] ) ) {
			return null;
		}

		return $filtered;
	}

	/**
	 * Add each field's value — and whether this actor may change it — to the row.
	 *
	 * Editability is per ROW, not per screen, because that is where the answer lives:
	 * `edit_post_meta` maps through `edit_post` on the specific post AND the key's own
	 * `auth_callback`, so an author editing their own drafts and a contributor looking at
	 * somebody else's can get different answers for the same column. Publishing it per row is what
	 * lets the cell render a control in the first case and plain text in the second, instead of
	 * offering an edit that 403s.
	 *
	 * No queries: the list query primes the meta cache (`update_post_meta_cache`), and a
	 * capability check is arithmetic over already-loaded roles.
	 *
	 * @param array<string, mixed> $row       Row.
	 * @param WP_Post              $post      Post.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_meta_to_row( $row, $post, $post_type ) {
		if ( ! is_array( $row ) || ! $post instanceof WP_Post ) {
			return $row;
		}

		$fields = self::get_meta_fields( (string) $post_type );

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
				get_post_meta( $post->ID, $meta_key, true ),
				(string) ( $entry['type'] ?? 'string' )
			);

			if ( self::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) ) {
				$resolved = MetaSchema::resolve_attachment( (int) $values[ $field_id ] );

				if ( null !== $resolved ) {
					$media[ $field_id ] = $resolved;
				}
			}

			if ( ! empty( $entry['editable'] ) && current_user_can( 'edit_post_meta', $post->ID, $meta_key ) ) {
				$editable[] = (string) $field_id;
			}
		}

		$row['meta']         = $values;
		$row['metaEditable'] = $editable;

		/*
		 * Resolved attachments live BESIDE the values rather than replacing them. `meta` stays the
		 * scalar the query layer, the filter param and the write all address; a cell that wants to
		 * draw the image reads here. Collapsing the two would mean the row carried a URL where the
		 * field endpoint expected an ID.
		 *
		 * Absent entirely when nothing resolved, so the payload of a list with no images is not one
		 * empty object per row.
		 */
		if ( ! empty( $media ) ) {
			$row['metaMedia'] = $media;
		}

		return $row;
	}

	/**
	 * Prime the attachment caches for a whole page of rows in one go.
	 *
	 * Without this, every image on the screen is its own pair of queries — `get_post()` for the
	 * attachment and `get_post_meta()` for its sizes — so a twenty-row list with two image columns
	 * would add eighty queries that the row loop then makes one at a time. `_prime_post_caches()`
	 * turns the lot into two.
	 *
	 * Runs on `the_posts`, which fires after `WP_Query` has already primed the LISTED posts' meta
	 * (`update_post_meta_cache`) and before the controller shapes a single row — so reading the
	 * attachment IDs here is free, and every `resolve_attachment()` below is a cache hit.
	 *
	 * Stays hooked, guarded by the query var, for the same reason `sort_by_meta()` does:
	 * `remove_filter()` from inside a running callback resorts `WP_Hook`'s active iteration and
	 * silently skips whatever was queued behind it.
	 *
	 * @param WP_Post[]|null $posts Posts the query found.
	 * @param \WP_Query|null $query Query.
	 *
	 * @return WP_Post[]|null
	 */
	public function prime_attachment_caches( $posts, $query = null ) {
		if ( ! is_array( $posts ) || empty( $posts ) || ! $query instanceof \WP_Query ) {
			return $posts;
		}

		$post_type = (string) $query->get( self::MEDIA_QUERY_VAR );

		if ( '' === $post_type ) {
			return $posts;
		}

		$keys = [];

		foreach ( self::get_meta_fields( $post_type ) as $entry ) {
			if ( self::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) && ! empty( $entry['key'] ) ) {
				$keys[] = (string) $entry['key'];
			}
		}

		if ( empty( $keys ) ) {
			return $posts;
		}

		$ids = [];

		foreach ( $posts as $post ) {
			if ( ! $post instanceof WP_Post ) {
				continue;
			}

			foreach ( $keys as $key ) {
				$id = (int) get_post_meta( $post->ID, $key, true );

				if ( $id > 0 ) {
					$ids[ $id ] = $id;
				}
			}
		}

		if ( ! empty( $ids ) ) {
			_prime_post_caches( array_values( $ids ), false, true );
		}

		return $posts;
	}

	/**
	 * Turn the meta filter parameters and a meta sort into query arguments.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 * @param WP_REST_Request      $request    Request.
	 * @param string               $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_meta_query( $query_args, $request, $post_type ) {
		if ( ! is_array( $query_args ) || ! $request instanceof WP_REST_Request ) {
			return $query_args;
		}

		$fields = self::get_meta_fields( (string) $post_type );

		if ( empty( $fields ) ) {
			return $query_args;
		}

		/*
		 * Tell `prime_attachment_caches()` this query is one of ours, so it can resolve a page of
		 * images in two queries instead of two per image.
		 */
		foreach ( $fields as $entry ) {
			if ( self::SUBTYPE_ATTACHMENT === ( $entry['subtype'] ?? null ) ) {
				$query_args[ self::MEDIA_QUERY_VAR ] = (string) $post_type;
				break;
			}
		}

		$clauses = MetaSchema::existing_clauses( $query_args );

		foreach ( $fields as $field_id => $entry ) {
			$clause = MetaSchema::build_filter_clause( $request, (string) $field_id, $entry );

			/*
			 * A filter that cannot match anything narrows to nothing, the way
			 * Providers\HierarchyProvider handles an unresolvable parent. Returning the whole list
			 * instead would show every row while the chip still claims a filter is applied.
			 */
			if ( false === $clause ) {
				$query_args['post__in'] = [ 0 ];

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

		return $this->apply_sort( $query_args, $request, $fields, (string) $post_type );
	}

	/**
	 * Arrange a meta sort, if the request asked for one.
	 *
	 * The shell has already clamped its own `orderby` to the columns `WP_Query` orders by
	 * natively, so a meta field id only ever survives in the raw request. Reading it back from
	 * there rather than from `$query_args` is the point: by the time this runs, `orderby` says
	 * `date`.
	 *
	 * The sort owns its own join rather than going through `meta_query`, and the reason is not
	 * style. Every `meta_query` shape that can be ordered by needs a clause that MATCHES, and a
	 * matching clause is an `INNER JOIN` on `wp_postmeta` — so a post that has never had the key
	 * written is not sorted last, it is gone. Sorting a column is not filtering it, and a sort
	 * that silently drops rows is the worst kind of wrong: the total moves, the pagination
	 * changes, and nothing on screen says why. A `LEFT JOIN` cannot drop a row.
	 *
	 * @param array<string, mixed>                $query_args Query args.
	 * @param WP_REST_Request                     $request    Request.
	 * @param array<string, array<string, mixed>> $fields     Derived fields.
	 * @param string                              $post_type  Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	private function apply_sort( array $query_args, WP_REST_Request $request, array $fields, string $post_type ): array {
		$entry = $fields[ (string) $request->get_param( 'orderby' ) ] ?? null;

		if ( ! is_array( $entry ) || empty( $entry['sortable'] ) || empty( $entry['key'] ) ) {
			return $query_args;
		}

		// A meta sort reads and sorts every row in MySQL, and ElasticPress does not translate it,
		// so a large list never offers one.
		if ( 'all' !== ListScreen::get_sort_limit( $post_type ) ) {
			return $query_args;
		}

		$order = strtoupper( (string) $request->get_param( 'order' ) );

		$query_args[ self::SORT_QUERY_VAR ] = [
			'key'   => (string) $entry['key'],
			'order' => 'ASC' === $order ? 'ASC' : 'DESC',
			'type'  => (string) ( $entry['type'] ?? 'string' ),
		];

		add_filter( 'posts_clauses', [ $this, 'sort_by_meta' ], 10, 2 );

		return $query_args;
	}

	/**
	 * Join the sort key and order by it.
	 *
	 * Applies to the query that carries the sort query var and to nothing else — which is what
	 * makes it safe to leave hooked for the rest of the request, and leaving it hooked is
	 * deliberate. The obvious alternative, `remove_filter()` from inside the callback, is a trap:
	 * `WP_Hook` is mid-iteration over `posts_clauses` when it runs, and removing the priority the
	 * loop is standing on resorts the active iteration under it. The observed result was this
	 * callback running twice on one query — a duplicate table alias, so the query failed outright
	 * — and every callback at a HIGHER priority being skipped, which on a real site means quietly
	 * dropping some other plugin's clause filter. `add_filter()` is idempotent, so the cost of
	 * staying hooked is one `WP_Query::get()` per query for the rest of the request.
	 *
	 * `ID` trails the sort as a tiebreaker. Without it, rows sharing a meta value come back in
	 * whatever order the database felt like, which is not stable between two requests — and an
	 * unstable sort under pagination shows one row on two pages and skips another entirely.
	 *
	 * Rows with no value sort where SQL puts NULL: first ascending, last descending. That is the
	 * one behaviour worth knowing about, and it is the honest one — "no prep time" is not a prep
	 * time of zero.
	 *
	 * @param array<string, string> $clauses SQL clauses.
	 * @param \WP_Query             $query   Query.
	 *
	 * @return array<string, string>
	 */
	public function sort_by_meta( $clauses, $query ) {
		if ( ! is_array( $clauses ) || ! $query instanceof \WP_Query ) {
			return $clauses;
		}

		$sort = $query->get( self::SORT_QUERY_VAR );

		if ( ! is_array( $sort ) || empty( $sort['key'] ) ) {
			return $clauses;
		}

		global $wpdb;

		$alias = self::SORT_ALIAS;
		$order = 'ASC' === ( $sort['order'] ?? '' ) ? 'ASC' : 'DESC';

		/*
		 * Already joined. A second instance of this provider hooked to the same filter would
		 * otherwise emit the alias twice, and a duplicate table alias is not a degraded query —
		 * MySQL refuses it outright and the list comes back empty. One instance is what module
		 * init produces, but the class is public and nothing stops a site constructing its own.
		 */
		if ( str_contains( (string) ( $clauses['join'] ?? '' ), $alias ) ) {
			return $clauses;
		}

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $alias is a class
		// constant, not a request value; the meta key, which IS one, is the %s placeholder.
		$clauses['join'] = ( $clauses['join'] ?? '' ) . $wpdb->prepare(
			" LEFT JOIN {$wpdb->postmeta} AS {$alias} ON ( {$wpdb->posts}.ID = {$alias}.post_id AND {$alias}.meta_key = %s )",
			(string) $sort['key']
		);
		// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared

		/*
		 * The alias and the cast are constants chosen from a closed set — the only value from the
		 * request that reaches SQL is the meta key, and it goes through `prepare()` above.
		 */
		$clauses['orderby'] = MetaSchema::order_expression( (string) ( $sort['type'] ?? 'string' ), self::SORT_ALIAS . '.meta_value' ) . " {$order}, {$wpdb->posts}.ID DESC";

		/*
		 * A key registered `single` can still have several rows in the table — `add_post_meta()`
		 * does not care what `register_post_meta()` promised — and a LEFT JOIN would then return
		 * the post once per row. Grouping is the difference between a duplicated row and a
		 * correct page.
		 */
		if ( empty( $clauses['groupby'] ) ) {
			$clauses['groupby'] = "{$wpdb->posts}.ID";
		}

		return $clauses;
	}

	/**
	 * Write one meta value.
	 *
	 * @param true|WP_Error|null $result    Result so far; non-null means somebody already handled
	 *                                      this field.
	 * @param int                $post_id   Post ID.
	 * @param string             $field     DataViews field id.
	 * @param mixed              $value     New value.
	 * @param string             $post_type Post type slug.
	 *
	 * @return true|WP_Error|null
	 */
	public function update_meta( $result, int $post_id, string $field, $value, string $post_type ) {
		if ( null !== $result || ! str_starts_with( $field, self::FIELD_PREFIX ) ) {
			return $result;
		}

		$entry = self::get_meta_fields( $post_type )[ $field ] ?? null;

		if ( ! is_array( $entry ) || empty( $entry['key'] ) || empty( $entry['editable'] ) ) {
			return $result;
		}

		$meta_key = (string) $entry['key'];

		/*
		 * The endpoint has already checked `edit_post` on this post; this is the key's OWN gate.
		 * `edit_post_meta` maps through core, which runs the `auth_post_meta_{$key}` filter
		 * `register_meta()` installs from the registration's `auth_callback` — so a key the site
		 * declared off-limits stays off-limits without this plugin knowing how it said so.
		 */
		if ( ! current_user_can( 'edit_post_meta', $post_id, $meta_key ) ) {
			return new WP_Error(
				'admin_redesign_meta_forbidden',
				__( 'You are not allowed to change that field.', 'admin-redesign-exploration' ),
				[ 'status' => 403 ]
			);
		}

		$elements = is_array( $entry['elements'] ?? null ) ? array_column( $entry['elements'], 'value' ) : [];
		$type     = (string) ( $entry['type'] ?? 'string' );

		// A field with a fixed set of values accepts exactly those. Falling through to the cast
		// would store a value the filter can then never match.
		if ( ! empty( $elements ) && ! in_array( (string) ( is_scalar( $value ) ? $value : '' ), $elements, true ) ) {
			return new WP_Error(
				'admin_redesign_meta_invalid',
				__( 'That is not one of the values this field accepts.', 'admin-redesign-exploration' ),
				[ 'status' => 400 ]
			);
		}

		/*
		 * `update_post_meta()` runs the registered `sanitize_callback` through `sanitize_meta()`
		 * on the way in, so the cast here is only about arriving as the declared PHP type — a
		 * numeric field handed the string "12" should store 12.
		 *
		 * A `false` return is ambiguous by design in core: it means both "the write failed" and
		 * "the stored value was already this". Comparing first is what tells them apart, so an
		 * editor who retypes the same value is not told the save failed.
		 */
		$next = MetaSchema::cast_in( $value, $type );

		if ( MetaSchema::cast_out( get_post_meta( $post_id, $meta_key, true ), $type ) === $next ) {
			return true;
		}

		if ( false === update_post_meta( $post_id, $meta_key, $next ) ) {
			return new WP_Error(
				'admin_redesign_meta_not_saved',
				__( 'That field could not be saved.', 'admin-redesign-exploration' ),
				[ 'status' => 500 ]
			);
		}

		return true;
	}
}
