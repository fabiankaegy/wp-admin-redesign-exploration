<?php
/**
 * Turning one registered meta key into a DataViews field.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use WP_REST_Request;

/**
 * MetaSchema.
 *
 * A plain static class, deliberately not a module: it answers questions about a REGISTRATION and
 * hooks nothing. Everything here is about `register_meta()` args and schema types, and none of it
 * knows whether the object those args were registered against is a post or a term — which is the
 * whole reason it is a class rather than a set of private methods on `Providers\MetaProvider`.
 *
 * `MetaProvider` and `Providers\TermMetaProvider` are the two callers. What stays with each of
 * them is everything that touches its own object: which registry to read, which capability gates a
 * write, how to shape a row, how to turn a filter into a query, how to sort. What lives here is the
 * half that would otherwise be the same 500 lines twice — and two copies of a subtype heuristic is
 * two chances for a colour to get a swatch on one screen and not the other.
 *
 * @package AdminRedesign\Providers
 */
class MetaSchema {

	/**
	 * Prefix every derived field id carries.
	 *
	 * Namespaced so a meta key can never collide with a field the shell owns — a key literally
	 * named `status`, `title` or `slug` is legal, and without the prefix it would overwrite the
	 * column the row's own identity depends on.
	 *
	 * @var string
	 */
	public const FIELD_PREFIX = 'meta_';

	/**
	 * The most derived fields one screen exposes.
	 *
	 * A ceiling, not a target. The cost is not the columns — they are hidden — it is the config
	 * payload and the per-row work: every field means a meta read and a capability check on every
	 * row of every response. A site whose object registers more than this has an opinion about
	 * which ones matter, and the fields filter is where it says so.
	 *
	 * @var int
	 */
	public const MAX_FIELDS = 50;

	/**
	 * Meta types that make an honest table cell.
	 *
	 * @var string[]
	 */
	public const SCALAR_TYPES = [ 'string', 'integer', 'number', 'boolean' ];

	/**
	 * Render as a colour swatch beside its value.
	 *
	 * @var string
	 */
	public const SUBTYPE_COLOR = 'color';

	/**
	 * Render as the attachment's image — the same treatment a featured image gets, and the only
	 * subtype eligible to be a layout's primary image.
	 *
	 * @var string
	 */
	public const SUBTYPE_ATTACHMENT = 'attachment';

	/**
	 * Render as a link to itself.
	 *
	 * @var string
	 */
	public const SUBTYPE_URL = 'url';

	/**
	 * Render as a `mailto:` link.
	 *
	 * @var string
	 */
	public const SUBTYPE_EMAIL = 'email';

	/**
	 * Render in the site's own admin date format rather than as the stored string.
	 *
	 * @var string
	 */
	public const SUBTYPE_DATE = 'date';

	/**
	 * Image size a row's resolved attachment URL is taken at.
	 *
	 * `medium` matches what a post's featured image already ships, so a meta image promoted to
	 * primary lands in the grid's media slot at the size that slot was built for.
	 *
	 * @var string
	 */
	public const ATTACHMENT_SIZE = 'medium';

	/**
	 * The `show_in_rest` schema of one registration, or an empty array.
	 *
	 * @param array<string, mixed> $args Registration args.
	 *
	 * @return array<string, mixed>
	 */
	public static function rest_schema( array $args ): array {
		return is_array( $args['show_in_rest'] ?? null ) && is_array( $args['show_in_rest']['schema'] ?? null )
			? $args['show_in_rest']['schema']
			: [];
	}

	/**
	 * Whether a registration gives its key a human name.
	 *
	 * The interesting half of both providers' eligibility rule, and the reason it is a helper
	 * rather than an inline check: `show_in_rest` is a decision about the API, and a `label` is a
	 * decision that a PERSON should read this value. Core's own `footnotes` is the case that makes
	 * the difference concrete — registered on every post type that supports the editor,
	 * REST-visible, a single string, and holding serialized JSON no editor ever wants in a column.
	 * It has no label, and neither does any other internal key that got REST access because a block
	 * needed it.
	 *
	 * @param array<string, mixed> $args   Registration args.
	 * @param array<string, mixed> $schema REST schema.
	 *
	 * @return bool
	 */
	public static function has_label( array $args, array $schema ): bool {
		return '' !== trim( (string) ( $args['label'] ?? '' ) )
			|| '' !== trim( (string) ( $schema['title'] ?? '' ) );
	}

	/**
	 * Describe one registered meta key as a field, or null when it is not one.
	 *
	 * The eligibility gate is a CALLBACK rather than a rule here, because it is the one part of
	 * this that knows what kind of object it is looking at: `is_protected_meta()` takes a meta type,
	 * and each provider fires its own filter so a callback written for post meta is never handed a
	 * taxonomy. It runs in the middle rather than first so it sees the resolved schema, and before
	 * the derivation so a rejected key costs nothing.
	 *
	 * @param string               $meta_key   Meta key.
	 * @param array<string, mixed> $args       Registration args.
	 * @param callable             $is_enabled Called as `( $meta_key, $args, $schema )`; returns bool.
	 *
	 * @return array<string, mixed>|null
	 */
	public static function describe( string $meta_key, array $args, callable $is_enabled ): ?array {
		if ( empty( $args['show_in_rest'] ) || empty( $args['single'] ) ) {
			return null;
		}

		$schema = self::rest_schema( $args );

		// The schema's type wins over the registration's, exactly as core resolves it.
		$type = (string) ( $schema['type'] ?? $args['type'] ?? 'string' );

		if ( ! in_array( $type, self::SCALAR_TYPES, true ) ) {
			return null;
		}

		$field_id = self::FIELD_PREFIX . preg_replace( '/[^A-Za-z0-9_\-]/', '', $meta_key );

		// A key made entirely of characters a field id may not contain leaves just the prefix,
		// which is not an id — there would be nothing left to address the field by.
		if ( self::FIELD_PREFIX === $field_id ) {
			return null;
		}

		if ( ! $is_enabled( $meta_key, $args, $schema ) ) {
			return null;
		}

		$elements = self::derive_elements( $type, $schema );
		$subtype  = self::derive_subtype( $meta_key, $type, $schema, $elements );

		return [
			'fieldId'     => $field_id,
			'key'         => $meta_key,

			/*
			 * The key this meta is exposed under in a core REST response, which is what a form
			 * writing through core writes to. `show_in_rest['name']` is allowed to differ from the
			 * meta key, so it cannot be derived client-side.
			 */
			'restKey'     => (string) ( is_array( $args['show_in_rest'] ) && ! empty( $args['show_in_rest']['name'] )
				? $args['show_in_rest']['name']
				: $meta_key ),
			'label'       => self::derive_label( $meta_key, $args, $schema ),
			'description' => (string) ( $schema['description'] ?? $args['description'] ?? '' ),
			'type'        => $type,

			/*
			 * How the cell should RENDER, as distinct from what the value IS. A hex string and a
			 * slug are both `type: 'string'` and the query layer treats them identically; only one
			 * of them wants a swatch. Null means "print it".
			 */
			'subtype'     => $subtype,
			'elements'    => $elements,

			/*
			 * Booleans are excluded from sorting rather than sorted numerically: two buckets in an
			 * arbitrary order is not an ordering anyone asked for, and the filter already answers
			 * the question ("show me the ones that are"). An attachment sorts by attachment ID,
			 * which is upload order dressed up as an ordering.
			 */
			'sortable'    => 'boolean' !== $type && self::SUBTYPE_ATTACHMENT !== $subtype,
			// Nothing to pick from is not a filter — the same rule TaxonomyProvider applies to a
			// taxonomy above its term cap.
			'filterable'  => ! empty( $elements ),

			/*
			 * Attachments included: a form picks them through wp-admin's own media frame, so the
			 * control is a thumbnail with Select/Remove rather than the post ID in a number box.
			 * The inline table CELL stays display-only — a media modal launched from a table cell
			 * is a modal in a 120px column — and that is a client-side decision.
			 */
			'editable'    => true,
		];
	}

	/**
	 * One derived entry in the shape the config payload publishes.
	 *
	 * Explicit rather than passing the entry through, so a key a provider added for its own use
	 * cannot leak into a script tag by accident.
	 *
	 * @param string               $field_id Field id.
	 * @param array<string, mixed> $entry    Derived entry.
	 *
	 * @return array<string, mixed>
	 */
	public static function publish( string $field_id, array $entry ): array {
		return [
			'fieldId'     => $field_id,
			// The meta key rides along for the inline write, which addresses the field by id — but
			// a consumer's own filter callback needs the key it maps to.
			'key'         => (string) ( $entry['key'] ?? '' ),
			'restKey'     => (string) ( $entry['restKey'] ?? $entry['key'] ?? '' ),
			'label'       => (string) ( $entry['label'] ?? $field_id ),
			'description' => (string) ( $entry['description'] ?? '' ),
			'type'        => (string) ( $entry['type'] ?? 'string' ),
			'subtype'     => isset( $entry['subtype'] ) && is_string( $entry['subtype'] ) ? $entry['subtype'] : null,
			'elements'    => is_array( $entry['elements'] ?? null ) ? array_values( $entry['elements'] ) : [],
			'sortable'    => ! empty( $entry['sortable'] ),
			'filterable'  => ! empty( $entry['filterable'] ),
			'editable'    => ! empty( $entry['editable'] ),
		];
	}

	/**
	 * How one key's values should be RENDERED, or null for "print it".
	 *
	 * Two signals, in that order of authority:
	 *
	 * 1. The schema's `format`. This is the standard, declared answer — core validates
	 *    `hex-color`, `uri`, `email` and `date-time` already, so a site that sets one is telling
	 *    every consumer, not just this screen.
	 * 2. The key's NAME. A heuristic, and it earns its place because most projects never set
	 *    `format`: a key called `accent_color` holding `#c8102e` should get a swatch without
	 *    anyone reading this plugin's readme first.
	 *
	 * A name heuristic that guessed wrong would be a lie, so it is not allowed to be load-bearing:
	 * every renderer checks the actual VALUE and falls back to plain text when it does not fit.
	 * `color_scheme` holding `dark` gets no swatch, `hero_image_id` holding an ID that is not an
	 * image gets no thumbnail. The subtype proposes; the value decides.
	 *
	 * A key with an element list is never given a subtype: it is a fixed vocabulary, its labels
	 * are what should be shown, and a swatch for the string `primary` would be a guess about what
	 * that word means.
	 *
	 * @param string                                          $meta_key Meta key.
	 * @param string                                          $type     Resolved schema type.
	 * @param array<string, mixed>                            $schema   REST schema.
	 * @param array<int, array{value: string, label: string}> $elements Filter elements.
	 *
	 * @return string|null
	 */
	public static function derive_subtype( string $meta_key, string $type, array $schema, array $elements ): ?string {
		if ( ! empty( $elements ) ) {
			return null;
		}

		$format = strtolower( trim( (string) ( $schema['format'] ?? '' ) ) );

		$by_format = [
			'hex-color'  => self::SUBTYPE_COLOR,
			'uri'        => self::SUBTYPE_URL,
			'email'      => self::SUBTYPE_EMAIL,
			'date-time'  => self::SUBTYPE_DATE,
			// Not a core format. Declared here because there is no standard one for "this integer
			// is an attachment", and a site that wants the thumbnail without relying on the name
			// heuristic below needs something to say.
			'attachment' => self::SUBTYPE_ATTACHMENT,
		];

		if ( isset( $by_format[ $format ] ) ) {
			return $by_format[ $format ];
		}

		// Trailing `_id` is stripped first so `hero_image_id` and `hero_image` are one case.
		$name = strtolower( preg_replace( '/_id$/', '', trim( $meta_key, '_' ) ) ?? $meta_key );

		if ( 'integer' === $type && (bool) preg_match( '/(^|_)(image|thumbnail|attachment|photo|logo|poster|icon|media)$/', $name ) ) {
			return self::SUBTYPE_ATTACHMENT;
		}

		if ( 'string' !== $type ) {
			return null;
		}

		// `colou?r`, not `colour?` — the optional letter is the U, so both spellings match.
		if ( (bool) preg_match( '/(^|_)colou?r$/', $name ) ) {
			return self::SUBTYPE_COLOR;
		}

		if ( (bool) preg_match( '/(^|_)(url|link|permalink|website)$/', $name ) ) {
			return self::SUBTYPE_URL;
		}

		if ( (bool) preg_match( '/(^|_)e?mail$/', $name ) ) {
			return self::SUBTYPE_EMAIL;
		}

		return null;
	}

	/**
	 * Filter elements for one key, or an empty list when it has no fixed set of values.
	 *
	 * An `enum` in the schema is a site saying "these are the values" — which is exactly what a
	 * filter needs and what a free-text string or an open numeric range cannot supply. A boolean
	 * has an implicit enum of two.
	 *
	 * @param string               $type   Resolved schema type.
	 * @param array<string, mixed> $schema REST schema.
	 *
	 * @return array<int, array{value: string, label: string}>
	 */
	public static function derive_elements( string $type, array $schema ): array {
		if ( 'boolean' === $type ) {
			return [
				[
					'value' => '1',
					'label' => __( 'Yes', 'admin-redesign-exploration' ),
				],
				[
					'value' => '0',
					'label' => __( 'No', 'admin-redesign-exploration' ),
				],
			];
		}

		if ( empty( $schema['enum'] ) || ! is_array( $schema['enum'] ) ) {
			return [];
		}

		$elements = [];

		foreach ( $schema['enum'] as $value ) {
			if ( ! is_scalar( $value ) ) {
				continue;
			}

			$elements[] = [
				'value' => (string) $value,
				// No label to give it but itself: an enum is a list of values, and core's meta
				// schema has nowhere to put a human name for one.
				'label' => (string) $value,
			];
		}

		return $elements;
	}

	/**
	 * A human label for one key.
	 *
	 * `label` is a first-class `register_meta` argument and core's own REST schema copies it into
	 * `schema.title`, so both are checked before falling back. The fallback humanizes the key,
	 * which reads better than the raw key and is honest about being a guess: `_prep_time` becomes
	 * "Prep time", not "Preparation time".
	 *
	 * @param string               $meta_key Meta key.
	 * @param array<string, mixed> $args     Registration args.
	 * @param array<string, mixed> $schema   REST schema.
	 *
	 * @return string
	 */
	public static function derive_label( string $meta_key, array $args, array $schema ): string {
		foreach ( [ $args['label'] ?? '', $schema['title'] ?? '' ] as $candidate ) {
			if ( is_string( $candidate ) && '' !== trim( $candidate ) ) {
				return trim( $candidate );
			}
		}

		$humanized = str_replace( [ '_', '-' ], ' ', trim( $meta_key, '_-' ) );

		return ucfirst( trim( preg_replace( '/\s+/', ' ', $humanized ) ?? $meta_key ) );
	}

	/**
	 * One attachment ID as a row's image, or null when it is not one.
	 *
	 * Null for anything that is not an image: an ID pointing at a PDF, a post that is not an
	 * attachment, an ID left behind by a deleted upload. That is what keeps the name heuristic in
	 * `derive_subtype()` honest — a key called `hero_image_id` holding something that is not an
	 * image renders as its number, not as a broken `<img>`.
	 *
	 * @param int $attachment_id Attachment ID.
	 *
	 * @return array{id: int, url: string, alt: string}|null
	 */
	public static function resolve_attachment( int $attachment_id ): ?array {
		if ( $attachment_id <= 0 || ! wp_attachment_is_image( $attachment_id ) ) {
			return null;
		}

		$url = wp_get_attachment_image_url( $attachment_id, self::ATTACHMENT_SIZE );

		if ( ! is_string( $url ) || '' === $url ) {
			return null;
		}

		return [
			'id'  => $attachment_id,
			'url' => $url,

			/*
			 * The attachment's own alt text, and empty is a legitimate value for it: an image beside
			 * a title that already names the row is decorative, and inventing alt text from the
			 * filename is worse than none.
			 */
			'alt' => (string) get_post_meta( $attachment_id, '_wp_attachment_image_alt', true ),
		];
	}

	/**
	 * The `meta_query` clauses already on a set of args, without their relation.
	 *
	 * Preserved rather than replaced: another provider's meta filter and this one's narrow
	 * together, which is what a stack of filter chips looks like it should do.
	 *
	 * @param array<string, mixed> $query_args Query args.
	 *
	 * @return array<int|string, mixed>
	 */
	public static function existing_clauses( array $query_args ): array {
		if ( empty( $query_args['meta_query'] ) || ! is_array( $query_args['meta_query'] ) ) {
			return [];
		}

		$clauses = [];

		foreach ( $query_args['meta_query'] as $key => $clause ) {
			if ( 'relation' === $key || ! is_array( $clause ) ) {
				continue;
			}

			// Named clauses keep their names: another provider may be ordering by one.
			if ( is_string( $key ) ) {
				$clauses[ $key ] = $clause;
				continue;
			}

			$clauses[] = $clause;
		}

		return $clauses;
	}

	/**
	 * One field's filter clause.
	 *
	 * Three answers: `null` for "the request did not ask for this field", an array for a clause,
	 * and `false` for "it asked for something this field cannot have" — which the caller turns
	 * into an empty result set. Fails closed, because a filter that silently stops filtering
	 * shows the whole list while the chip still claims otherwise.
	 *
	 * @param WP_REST_Request      $request  Request.
	 * @param string               $field_id Field id.
	 * @param array<string, mixed> $entry    Field entry.
	 *
	 * @return array<string, mixed>|false|null
	 */
	public static function build_filter_clause( WP_REST_Request $request, string $field_id, array $entry ) {
		if ( empty( $entry['filterable'] ) ) {
			return null;
		}

		$raw = $request->get_param( $field_id );

		if ( null === $raw || '' === $raw || [] === $raw ) {
			return null;
		}

		$requested = is_array( $raw ) ? $raw : explode( ',', (string) $raw );
		$requested = array_map( static fn ( $value ) => (string) $value, array_filter( $requested, 'is_scalar' ) );

		$allowed = array_column( is_array( $entry['elements'] ?? null ) ? $entry['elements'] : [], 'value' );
		$values  = array_values( array_intersect( $requested, $allowed ) );

		if ( empty( $values ) ) {
			return false;
		}

		if ( 'boolean' === (string) ( $entry['type'] ?? '' ) ) {
			return self::boolean_clause( (string) $entry['key'], $values );
		}

		return [
			'key'     => (string) $entry['key'],
			'compare' => 'IN',
			'value'   => $values,
			'type'    => self::sql_cast( (string) ( $entry['type'] ?? 'string' ) ),
		];
	}

	/**
	 * A boolean field's clause.
	 *
	 * "No" is not a stored value. WordPress writes `false` into the meta table as an empty string,
	 * and an object that never had the key written has no row at all — both are the same answer to
	 * "is this on", so both have to be in the clause or half the negative matches go missing.
	 *
	 * @param string   $meta_key Meta key.
	 * @param string[] $values   Requested values, already narrowed to `1` / `0`.
	 *
	 * @return array<int|string, mixed>
	 */
	public static function boolean_clause( string $meta_key, array $values ): array {
		$wants_true  = in_array( '1', $values, true );
		$wants_false = in_array( '0', $values, true );

		// Both selected is no constraint at all — everything is one or the other.
		if ( $wants_true && $wants_false ) {
			return [
				'relation' => 'OR',
				[
					'key'     => $meta_key,
					'compare' => 'EXISTS',
				],
				[
					'key'     => $meta_key,
					'compare' => 'NOT EXISTS',
				],
			];
		}

		if ( $wants_true ) {
			return [
				'key'     => $meta_key,
				'compare' => '=',
				'value'   => '1',
			];
		}

		return [
			'relation' => 'OR',
			[
				'key'     => $meta_key,
				'compare' => 'NOT EXISTS',
			],
			[
				'key'     => $meta_key,
				'compare' => '=',
				'value'   => '',
			],
		];
	}

	/**
	 * Cast a stored value to the type the client was promised.
	 *
	 * @param mixed  $value Stored value.
	 * @param string $type  Schema type.
	 *
	 * @return string|int|float|bool
	 */
	public static function cast_out( $value, string $type ) {
		if ( is_array( $value ) || is_object( $value ) ) {
			// Registered as single and scalar, stored as something else — a shape this field
			// cannot render, and guessing at one would be worse than an empty cell.
			$value = '';
		}

		switch ( $type ) {
			case 'integer':
				return (int) $value;
			case 'number':
				return (float) $value;
			case 'boolean':
				return (bool) $value;
			default:
				return (string) $value;
		}
	}

	/**
	 * Cast an incoming value to the type the meta is registered as.
	 *
	 * @param mixed  $value Incoming value.
	 * @param string $type  Schema type.
	 *
	 * @return string|int|float|bool
	 */
	public static function cast_in( $value, string $type ) {
		if ( ! is_scalar( $value ) ) {
			$value = '';
		}

		switch ( $type ) {
			case 'integer':
				return (int) $value;
			case 'number':
				return (float) $value;
			case 'boolean':
				// `rest_sanitize_boolean()` rather than a cast: it already knows the string
				// `'false'` and the string `'0'` are both false, which a cast does not.
				return rest_sanitize_boolean( $value );
			default:
				return (string) $value;
		}
	}

	/**
	 * The `meta_query` cast for a schema type.
	 *
	 * @param string $type Schema type.
	 *
	 * @return string
	 */
	public static function sql_cast( string $type ): string {
		switch ( $type ) {
			case 'integer':
				return 'NUMERIC';
			case 'number':
				return 'DECIMAL(20,6)';
			default:
				return 'CHAR';
		}
	}

	/**
	 * The SQL expression a sort orders a meta column by.
	 *
	 * A numeric meta value is stored as text, so `'10'` sorts before `'9'` unless it is cast.
	 *
	 * @param string $type   Schema type.
	 * @param string $column Fully-qualified column, e.g. `alias.meta_value`.
	 *
	 * @return string
	 */
	public static function order_expression( string $type, string $column ): string {
		switch ( $type ) {
			case 'integer':
				return "CAST({$column} AS SIGNED)";
			case 'number':
				return "CAST({$column} AS DECIMAL(20,6))";
			default:
				return $column;
		}
	}
}
