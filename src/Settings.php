<?php
/**
 * Readers and normalizers for the settings record.
 *
 * A plain class, not a module: the write path and the admin screen live in
 * Admin\BootPages\SettingsScreen, and this is the side of the boundary that every other
 * caller — the screen manager, the classic-list redirect, the registry's `enabled()` —
 * reads through. Splitting them keeps `is_enabled()` callable on requests where the boot
 * page is not registered at all.
 *
 * The record is ONE object-typed option whose keys are post types and whose values are the
 * strings `'1'` and `'0'`. Strings, not booleans: WordPress stores PHP `false` in
 * `wp_options` as `''`, and the REST settings endpoint's strict type validation rejects
 * `''` for a boolean and reports the whole setting as null.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

/**
 * Settings reader.
 *
 * @package AdminRedesign
 */
class Settings {

	/**
	 * Stored value meaning "on".
	 *
	 * @var string
	 */
	public const ON = '1';

	/**
	 * Stored value meaning "off".
	 *
	 * @var string
	 */
	public const OFF = '0';

	/**
	 * Record keys that are screens rather than post types.
	 *
	 * The Plugins and Themes screens replace `plugins.php` and `themes.php`, which have no post
	 * type to key on, so they take a key of their own in the same record. They are ordinary
	 * members of it in every other respect: `is_enabled()` answers for them without a special
	 * case, and the settings form renders them the same way.
	 *
	 * A post type literally named `plugins` or `themes` would collide here. Neither is a name
	 * WordPress reserves, but both are names a post type cannot have a classic list at
	 * `edit.php?post_type=…` under without already colliding with the admin page of the same
	 * name, so the collision is not one this record introduces.
	 *
	 * @var string[]
	 */
	public const SCREENS = [
		Constants::SCREEN_MEDIA,
		Constants::SCREEN_PLUGINS,
		Constants::SCREEN_THEMES,
		Constants::SCREEN_OPTIONS_GENERAL,
		Constants::SCREEN_OPTIONS_WRITING,
		Constants::SCREEN_OPTIONS_READING,
		Constants::SCREEN_OPTIONS_DISCUSSION,
		Constants::SCREEN_OPTIONS_MEDIA,
		Constants::SCREEN_OPTIONS_PERMALINK,
		Constants::SCREEN_OPTIONS_PRIVACY,
		Constants::SCREEN_COMMENTS,
		Constants::SCREEN_TOOLS,
		Constants::SCREEN_EXPORT,
		Constants::SCREEN_IMPORT,
		Constants::SCREEN_FILE_EDITORS,
		Constants::SCREEN_USERS,
		Constants::SCREEN_USER_NEW,
		Constants::SCREEN_PROFILE,
		Constants::SCREEN_SITE_HEALTH,
		Constants::SCREEN_PRIVACY_REQUESTS,
		Constants::SCREEN_UPDATES,
		Constants::SCREEN_DASHBOARD,
		Constants::SCREEN_PLUGIN_INSTALL,
		Constants::SCREEN_THEME_INSTALL,
		Constants::SCREEN_TERM_EDIT,
		Constants::SCREEN_ABOUT,
		Constants::SCREEN_AUTHORIZE_APPLICATION,
		Constants::SCREEN_PRIVACY_POLICY_GUIDE,
		Constants::SCREEN_ALL_SETTINGS,
		Constants::SCREEN_MEDIA_NEW,
		Constants::SCREEN_ATTACHMENT_EDIT,
	];

	/**
	 * Prefix a taxonomy's record key gets.
	 *
	 * The record is keyed by post type for the list screens, and a taxonomy is a different object
	 * that may perfectly well share a slug with one — a `topic` post type and a `topic` taxonomy is
	 * an ordinary thing to have. So a taxonomy's key is prefixed and a post type's is not: the
	 * lists shipped first and their keys are already in the wild, and changing them would switch
	 * every configured screen back on.
	 *
	 * A post type literally named `taxonomy_<something>` would collide. Not a name WordPress
	 * reserves, and not one this prefix can defend against.
	 *
	 * @var string
	 */
	public const TAXONOMY_KEY_PREFIX = 'taxonomy_';

	/**
	 * The settings-record key for one taxonomy's term screen.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return string
	 */
	public static function taxonomy_key( string $taxonomy ): string {
		return self::TAXONOMY_KEY_PREFIX . sanitize_key( $taxonomy );
	}

	/**
	 * The stored record, normalized to the shape the schema describes.
	 *
	 * @return array<string, string>
	 */
	public static function get_settings(): array {
		$stored = get_option( Constants::OPTION_SETTINGS, [] );

		return self::normalize( is_array( $stored ) ? $stored : [] );
	}

	/**
	 * Whether a DataViews screen is switched on.
	 *
	 * A key with no stored value is ON: the plugin's whole point is to replace the classic
	 * screens, so an unconfigured site gets the new ones, and switching one off is the
	 * deliberate act.
	 *
	 * Reads the raw option rather than going through `get_settings()`, deliberately: this is
	 * called from the registry's own `enabled()`, and normalizing against the registry from
	 * inside the registry would make the answer depend on which registry instance asked.
	 *
	 * @param string $key Post type slug for a list screen, `Settings::taxonomy_key()` for a term
	 *                    screen, or one of `Settings::SCREENS`.
	 *
	 * @return bool
	 */
	public static function is_enabled( string $key ): bool {
		$stored = get_option( Constants::OPTION_SETTINGS, [] );
		$stored = is_array( $stored ) ? $stored : [];

		$key = sanitize_key( $key );

		if ( ! array_key_exists( $key, $stored ) ) {
			return true;
		}

		return self::OFF !== self::to_stored_boolean( $stored[ $key ] );
	}

	/**
	 * Defaults for every currently registered list: everything on.
	 *
	 * Published to the client and used as the `register_setting()` default, so the form
	 * renders a toggle in the right position before anything has ever been saved.
	 *
	 * @return array<string, string>
	 */
	public static function get_defaults(): array {
		$defaults = [];

		foreach ( self::get_keys() as $key ) {
			$defaults[ $key ] = self::ON;
		}

		return $defaults;
	}

	/**
	 * Every key the record may legally carry: one per registered list, one per registered term
	 * screen, plus one per screen that is neither.
	 *
	 * The single source of truth for `additionalProperties: false` on the REST schema, for the
	 * defaults, and for what `normalize()` keeps — three places that must agree or the endpoint
	 * reports the whole setting as null.
	 *
	 * @return string[]
	 */
	public static function get_keys(): array {
		return array_merge(
			array_map( 'strval', array_keys( Lists::registry()->all() ) ),
			array_map( [ self::class, 'taxonomy_key' ], array_map( 'strval', array_keys( TermLists::registry()->all() ) ) ),
			self::SCREENS
		);
	}

	/**
	 * Normalize a record: known keys only, values coerced to `'1'`/`'0'`.
	 *
	 * Shared by the read path and the write path, so a value can never be presented in one
	 * shape and stored in another. Keys for post types and taxonomies that no longer have a screen
	 * are dropped rather than preserved: the schema closes `additionalProperties`, so a
	 * leftover key would make the whole setting read as null.
	 *
	 * @param array<string, mixed> $value Raw record.
	 *
	 * @return array<string, string>
	 */
	public static function normalize( array $value ): array {
		$normalized = [];

		foreach ( self::get_keys() as $key ) {
			if ( ! array_key_exists( $key, $value ) ) {
				continue;
			}

			$normalized[ $key ] = self::to_stored_boolean( $value[ $key ] );
		}

		return $normalized;
	}

	/**
	 * Coerce anything to the stored `'1'`/`'0'` representation.
	 *
	 * `rest_sanitize_boolean()` is the coercion, not a hand-rolled truth table: it already
	 * knows that `'false'` and `'0'` are false, which a plain cast does not.
	 *
	 * @param mixed $value Raw value.
	 *
	 * @return string
	 */
	public static function to_stored_boolean( $value ): string {
		// @phpstan-ignore argument.templateType (the stubs' template cannot resolve from a mixed argument; any value is accepted)
		return rest_sanitize_boolean( $value ) ? self::ON : self::OFF;
	}
}
