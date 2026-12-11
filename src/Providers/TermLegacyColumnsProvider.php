<?php
/**
 * Translation layer for classic term list-table columns.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Term;

/**
 * TermLegacyColumnsProvider module.
 *
 * A classic plugin adds a column to `edit-tags.php` with `manage_edit-{$taxonomy}_columns` and
 * fills its cells with `manage_{$taxonomy}_custom_column`. Replacing that screen with a DataViews
 * one makes both hooks fire into a void — nothing ever calls `WP_Terms_List_Table::get_columns()` or
 * `column_default()` on this screen, so a third-party column simply vanishes with no error anywhere.
 *
 * This provider gives those two hooks somewhere to land. It reproduces the column set
 * `WP_Terms_List_Table` would have built for the taxonomy — including the same filter, and the same
 * priority-0 registration core makes on the actual list table's behalf — and treats anything left
 * over after subtracting the columns this plugin already models as a legacy column. Each one becomes
 * a DataViews field whose cell is the classic column's own output.
 *
 * On taxonomies, that output comes back as a RETURN VALUE rather than through the output buffer:
 * `column_default()` is `apply_filters( "manage_{$taxonomy}_custom_column", '', $column, $term_id )`,
 * where the post equivalent is an action that echoes. The buffer is still opened, because a callback
 * written against the post-side convention may well echo instead of returning, and a value printed
 * into the middle of a REST response is worse than a column that renders nothing.
 *
 * Display-only, on purpose — the same boundary `LegacyColumnsProvider` draws, and for the same
 * reason: a classic column callback assumes an admin request with `$_REQUEST` and the current screen
 * global, and replaying it to answer "is this row included" or "how should these be ordered" would
 * mean running arbitrary plugin code as a query filter.
 *
 * @package AdminRedesign\Providers
 */
class TermLegacyColumnsProvider implements ModuleInterface {

	use Module;

	/**
	 * Column ids this plugin already models, so a legacy column can never duplicate one.
	 *
	 * `posts` is the count column and `links` is the Link Manager's equivalent of it — core picks
	 * one of the two by taxonomy. Both are listed so a taxonomy this plugin does not screen (see
	 * `TaxonomyDiscovery::EXCLUDED`) cannot leak the other in through a filter callback.
	 *
	 * @var string[]
	 */
	private const KNOWN_COLUMN_IDS = [ 'cb', 'name', 'description', 'slug', 'posts', 'links' ];

	/**
	 * Discovered legacy columns, memoized per taxonomy for the life of the request.
	 *
	 * @var array<string, array<string, array{id: string, label: string}>>
	 */
	private static array $discovery_cache = [];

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
		add_filter( Filters::TERM_CONFIG, [ $this, 'add_legacy_columns_to_config' ], 10, 2 );
		add_filter( Filters::TERM_SHAPE_ROW, [ $this, 'add_legacy_values_to_row' ], 10, 3 );
	}

	/**
	 * Whether the legacy-column translation layer runs at all for a taxonomy.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return bool
	 */
	public static function is_enabled( string $taxonomy ): bool {
		/**
		 * Whether legacy term-table columns are surfaced as DataViews fields.
		 *
		 * Off entirely turns off both discovery and row capture for the taxonomy — the classic
		 * column simply stays invisible, the way it already was before this provider existed.
		 *
		 * @param bool   $enabled  Whether the layer runs. Default true.
		 * @param string $taxonomy Taxonomy slug.
		 */
		return (bool) apply_filters( 'admin_redesign_term_legacy_columns', true, $taxonomy );
	}

	/**
	 * Publish the discovered legacy columns into the config payload.
	 *
	 * @param array<string, mixed> $config   Config payload.
	 * @param string               $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_legacy_columns_to_config( $config, $taxonomy ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$taxonomy = (string) $taxonomy;

		$config['legacyColumns'] = self::is_enabled( $taxonomy )
			? array_values( self::discover_legacy_columns( $taxonomy ) )
			: [];

		return $config;
	}

	/**
	 * Capture each discovered legacy column's classic output onto the row.
	 *
	 * @param array<string, mixed> $row      Row.
	 * @param WP_Term              $term     Term.
	 * @param string               $taxonomy Taxonomy slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_legacy_values_to_row( $row, $term, $taxonomy ) {
		if ( ! is_array( $row ) || ! $term instanceof WP_Term ) {
			return $row;
		}

		$taxonomy = (string) $taxonomy;

		if ( ! self::is_enabled( $taxonomy ) ) {
			return $row;
		}

		$columns = self::discover_legacy_columns( $taxonomy );

		// Nothing discovered, nothing to capture — the common case on a site with no legacy column
		// plugins, and not worth opening a buffer for.
		if ( empty( $columns ) ) {
			return $row;
		}

		$legacy = [];

		foreach ( array_keys( $columns ) as $column_id ) {
			$legacy[ $column_id ] = self::capture_column_output( $column_id, $term, $taxonomy );
		}

		$row['legacy'] = $legacy;

		return $row;
	}

	/**
	 * The legacy columns a classic term table would show for a taxonomy, keyed by column id.
	 *
	 * Memoized per taxonomy per request. Recomputed independently by the admin-context config read
	 * and by every REST list request rather than shared between them — the filter involved is cheap,
	 * and a cross-request cache would need its own invalidation whenever a column plugin activates.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, array{id: string, label: string}>
	 */
	public static function discover_legacy_columns( string $taxonomy ): array {
		if ( isset( self::$discovery_cache[ $taxonomy ] ) ) {
			return self::$discovery_cache[ $taxonomy ];
		}

		$columns = self::build_filtered_columns( $taxonomy );
		$legacy  = [];

		foreach ( $columns as $id => $label ) {
			$id = (string) $id;

			if ( in_array( $id, self::KNOWN_COLUMN_IDS, true ) ) {
				continue;
			}

			$legacy[ $id ] = [
				'id'    => $id,
				// kses-stripped: a classic column header is often a plain string, but nothing stops
				// a third-party column shipping markup, and a DataViews column label is rendered as
				// plain text.
				'label' => trim( wp_kses( (string) $label, [] ) ),
			];
		}

		self::$discovery_cache[ $taxonomy ] = $legacy;

		return $legacy;
	}

	/**
	 * Reproduce `WP_Terms_List_Table::get_columns()`'s baseline column set, then run it through the
	 * filter core runs.
	 *
	 * A static equivalent of the baseline rather than instantiating the list table itself: the real
	 * class reads `$_REQUEST` and the current `WP_Screen` in its constructor, neither of which
	 * exists outside an actual `edit-tags.php` load. What matters for discovery is which columns a
	 * plugin's OWN filter callbacks would see and add to, not the exact label text on the built-ins
	 * — they are dropped a few lines up regardless.
	 *
	 * The filter name is keyed on the SCREEN id, which for `edit-tags.php` is `edit-{$taxonomy}`
	 * (`WP_Screen::get()`), and core registers the list table's `get_columns()` onto it at priority
	 * 0 from `WP_List_Table::__construct()`. So passing the baseline in as the initial value is the
	 * faithful reproduction: it is what a callback at the default priority would have received.
	 *
	 * @param string $taxonomy Taxonomy slug.
	 *
	 * @return array<string, string> Column id => label, after the core filter has run.
	 */
	private static function build_filtered_columns( string $taxonomy ): array {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own list-table labels, left in the default domain so they read exactly as core's columns do.
		$columns = [
			'cb'          => '',
			'name'        => _x( 'Name', 'term name' ),
			'description' => __( 'Description' ),
			'slug'        => __( 'Slug' ),
			'posts'       => _x( 'Count', 'Number/count of items' ),
		];
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		/** This filter is documented in wp-admin/includes/class-wp-screen.php */
		// phpcs:ignore WordPress.NamingConventions.ValidHookName.UseUnderscores -- core's own hook name: the screen id for edit-tags.php is `edit-{taxonomy}`.
		$columns = apply_filters( "manage_edit-{$taxonomy}_columns", $columns );

		return is_array( $columns ) ? $columns : [];
	}

	/**
	 * Capture one legacy column's classic cell output for one term.
	 *
	 * Fires the exact filter `WP_Terms_List_Table::column_default()` fires, with the same argument
	 * order. The output is sanitized with `wp_kses_post()` before it ever leaves this method: a
	 * classic column callback was written to print into an admin page it trusted, not to have its
	 * output serialized into a REST response and rendered client-side.
	 *
	 * @param string  $column_id Column id.
	 * @param WP_Term $term      Term.
	 * @param string  $taxonomy  Taxonomy slug.
	 *
	 * @return string Sanitized HTML, or an empty string if nothing could be captured.
	 */
	private static function capture_column_output( string $column_id, WP_Term $term, string $taxonomy ): string {
		$level_before = ob_get_level();
		$returned     = '';

		ob_start();

		try {
			/** This filter is documented in wp-admin/includes/class-wp-terms-list-table.php */
			$returned = (string) apply_filters( "manage_{$taxonomy}_custom_column", '', $column_id, (int) $term->term_id );
		} catch ( \Throwable $error ) {
			// Fall through to the buffer-repair logic below regardless of what a callback threw.
			unset( $error );
		}

		// A callback that opened a buffer of its own and never closed it must not leak into whatever
		// the REST response renders next — drain anything past the one this method opened.
		while ( ob_get_level() > $level_before + 1 ) {
			ob_end_clean();
		}

		// A callback that closed OUR buffer (or more) leaves nothing safe to read; `ob_get_clean()`
		// here would pop a buffer this method never opened.
		if ( ob_get_level() <= $level_before ) {
			return wp_kses_post( $returned );
		}

		$echoed = (string) ob_get_clean();

		/*
		 * The returned value is the documented contract and wins; the buffer is the safety net for a
		 * callback written against the POST side's action convention, which echoes and returns
		 * nothing. Never both — a callback that does both would render its cell twice.
		 */
		return wp_kses_post( '' !== $returned ? $returned : $echoed );
	}
}
