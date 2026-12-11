<?php
/**
 * Mirrors the derived meta fields into core's entity fields registry (WordPress 7.2+).
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

use AdminRedesign\Providers\MetaProvider;
use AdminRedesign\Providers\MetaSchema;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;

/**
 * CoreEntityFields module.
 *
 * WordPress 7.2 added a server-side field registry — `wp_register_entity_fields()` on the
 * `wp_entity_fields_api_init` action, served by `GET /wp/v2/entity-fields?kind=postType&name=…` —
 * that core's own DataViews screens and any other consumer read. Core registers the fields it
 * derives from post type supports; it registers nothing for post meta. The meta fields
 * `Providers\MetaProvider` derives are exactly that gap, so they are registered there too, for
 * every post type this plugin has a list for.
 *
 * Only the declarative half goes in: the field has no script module, so it renders and edits with
 * DataViews' built-in control for its type. The id is `meta.<rest key>`, the path to the value in a
 * core REST post record, so a consumer reading `/wp/v2/<rest_base>` needs no `getValue`.
 * Sorting and filtering are off, because core's post screens turn a sort field and filters into
 * `/wp/v2` query args and the posts endpoint cannot order or filter by meta.
 *
 * This plugin's own screens keep their own definitions (`meta_<key>` ids, row values from its own
 * list endpoint); nothing here changes them. On WordPress without the registry the module does not
 * register at all.
 *
 * @package AdminRedesign
 */
class CoreEntityFields implements ModuleInterface {

	use Module;

	/**
	 * The origin recorded on every registered field.
	 *
	 * @var string
	 */
	public const ORIGIN = 'admin-redesign';

	/**
	 * Only on WordPress versions with the entity fields registry (7.2+).
	 *
	 * @return bool
	 */
	public function can_register(): bool {
		return function_exists( 'wp_register_entity_fields' );
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'wp_entity_fields_api_init', [ $this, 'register_fields' ] );
	}

	/**
	 * Register the meta fields of every listed post type that core's REST API exposes.
	 *
	 * Every list, including ones switched off on the settings screen: the fields describe the post
	 * type's data, and core's own screens are what a site falls back to when it switches ours off.
	 *
	 * @return void
	 */
	public function register_fields(): void {
		foreach ( array_keys( Lists::registry()->all() ) as $post_type ) {
			$post_type_object = get_post_type_object( $post_type );

			if ( ! $post_type_object || ! $post_type_object->show_in_rest ) {
				continue;
			}

			$definitions = self::get_definitions( $post_type );

			if ( [] !== $definitions ) {
				wp_register_entity_fields( self::ORIGIN, 'postType', $post_type, $definitions );
			}
		}
	}

	/**
	 * The entity field definitions for one post type's meta fields.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function get_definitions( string $post_type ): array {
		$definitions = [];

		foreach ( MetaProvider::get_meta_fields( $post_type ) as $field_id => $entry ) {
			$definition = self::to_definition( MetaSchema::publish( (string) $field_id, (array) $entry ) );

			if ( null !== $definition ) {
				$definitions[] = $definition;
			}
		}

		return $definitions;
	}

	/**
	 * One published meta entry as a core entity field definition, or null when it has no usable REST key.
	 *
	 * DataViews reads a dotted id as a path, so a key that itself contains a dot would point at the
	 * wrong value — it is left out.
	 *
	 * @param array<string, mixed> $entry Entry in `MetaSchema::publish()` shape.
	 *
	 * @return array<string, mixed>|null
	 */
	public static function to_definition( array $entry ): ?array {
		$rest_key = (string) ( $entry['restKey'] ?? '' );

		if ( '' === $rest_key || str_contains( $rest_key, '.' ) ) {
			return null;
		}

		$subtype = $entry['subtype'] ?? null;

		/*
		 * An attachment is an ID; without a script module the only control core has for it is a
		 * number box, so it is shown and not edited.
		 */
		$definition = [
			'id'            => 'meta.' . $rest_key,
			'type'          => self::to_type( (string) ( $entry['type'] ?? 'string' ), is_string( $subtype ) ? $subtype : null ),
			'label'         => (string) ( $entry['label'] ?? $rest_key ),
			'enableSorting' => false,
			'filterBy'      => false,
			'readOnly'      => empty( $entry['editable'] ) || MetaSchema::SUBTYPE_ATTACHMENT === $subtype,
		];

		if ( '' !== (string) ( $entry['description'] ?? '' ) ) {
			$definition['description'] = (string) $entry['description'];
		}

		if ( ! empty( $entry['elements'] ) && is_array( $entry['elements'] ) ) {
			$definition['elements'] = array_values( $entry['elements'] );
		}

		return $definition;
	}

	/**
	 * The DataViews field type for a meta type and render subtype.
	 *
	 * Dates stay `text`: the stored format is whatever the site chose, and DataViews' date control
	 * assumes one.
	 *
	 * @param string      $type    Resolved REST schema type.
	 * @param string|null $subtype Render subtype from `MetaSchema::derive_subtype()`.
	 *
	 * @return string
	 */
	private static function to_type( string $type, ?string $subtype ): string {
		switch ( $type ) {
			case 'integer':
			case 'number':
			case 'boolean':
				return $type;
		}

		switch ( $subtype ) {
			case MetaSchema::SUBTYPE_COLOR:
				return 'color';
			case MetaSchema::SUBTYPE_URL:
				return 'url';
			case MetaSchema::SUBTYPE_EMAIL:
				return 'email';
		}

		return 'text';
	}
}
