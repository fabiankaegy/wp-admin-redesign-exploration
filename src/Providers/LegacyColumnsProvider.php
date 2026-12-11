<?php
/**
 * Translation layer for classic list-table columns.
 *
 * @package AdminRedesign\Providers
 */

namespace AdminRedesign\Providers;

use AdminRedesign\Filters;
use AdminRedesign\Framework\Module;
use AdminRedesign\Framework\ModuleInterface;
use WP_Post;

/**
 * LegacyColumnsProvider module.
 *
 * A classic plugin adds a column to `edit.php` with `manage_{$post_type}_posts_columns` and
 * fills its cells with `manage_{$post_type}_posts_custom_column`. Replacing `edit.php` with a
 * DataViews screen makes both hooks fire into a void — nothing ever calls
 * `WP_Posts_List_Table::get_columns()` or `column_default()` on this screen, so a third-party
 * column simply vanishes with no error anywhere.
 *
 * This provider gives those two hooks somewhere to land. It reproduces the exact column set
 * `WP_Posts_List_Table::get_columns()` would have built for the post type — including the same
 * filters, in the same order — and treats anything left over after subtracting the columns this
 * plugin already models (checkbox, title, author, date, comments, category/tag/taxonomy columns)
 * as a legacy column. Each one becomes a DataViews field whose cell is the classic column's own
 * output, captured by firing the exact action core fires for it and buffering the result.
 *
 * Display-only, on purpose. A classic column callback assumes an admin-ajax-adjacent request
 * with `$_REQUEST`, the current screen global, and no promise of being idempotent — replaying it
 * to answer "is this row included" or "how should these be ordered" would mean running arbitrary
 * plugin code as if it were a query filter. Sorting, filtering and editing a value need a real
 * provider written against this plugin's own filter contract; this one only renders what a
 * classic table would have shown.
 *
 * @package AdminRedesign\Providers
 */
class LegacyColumnsProvider implements ModuleInterface {

	use Module;

	/**
	 * Column ids this plugin already models, so a legacy column can never duplicate one.
	 *
	 * `categories` and `tags` are core's special-cased keys for the `category` and `post_tag`
	 * taxonomies; every other taxonomy column is `taxonomy-{taxonomy}`, matched separately since
	 * the taxonomy itself is part of the id. Providers\TaxonomyProvider already exposes every
	 * REST-visible, UI-visible taxonomy as its own field, so none of these belong here twice.
	 *
	 * @var string[]
	 */
	private const KNOWN_COLUMN_IDS = [ 'cb', 'title', 'author', 'date', 'comments', 'categories', 'tags' ];

	/**
	 * Discovered legacy columns, memoized per post type for the life of the request.
	 *
	 * Not a transient or an option: re-running the discovery is a handful of `apply_filters()`
	 * calls against data already in memory, and a persisted cache would need its own invalidation
	 * story the moment a site adds or removes a column-registering plugin. The memo exists only
	 * so a response with fifty rows does not repeat the same filter calls fifty times.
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
		add_filter( Filters::CONFIG, [ $this, 'add_legacy_columns_to_config' ], 10, 2 );
		add_filter( Filters::SHAPE_ROW, [ $this, 'add_legacy_values_to_row' ], 10, 3 );
	}

	/**
	 * Whether the legacy-column translation layer runs at all for a post type.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return bool
	 */
	public static function is_enabled( string $post_type ): bool {
		/**
		 * Whether legacy admin columns are surfaced as DataViews fields.
		 *
		 * Off entirely turns off both discovery and row capture for the post type — the classic
		 * column simply stays invisible, the way it already was before this provider existed.
		 *
		 * @param bool   $enabled   Whether the layer runs. Default true.
		 * @param string $post_type Post type slug.
		 */
		return (bool) apply_filters( 'admin_redesign_legacy_columns', true, $post_type );
	}

	/**
	 * Publish the discovered legacy columns into the config payload.
	 *
	 * @param array<string, mixed> $config    Config payload.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_legacy_columns_to_config( $config, $post_type ) {
		if ( ! is_array( $config ) ) {
			return $config;
		}

		$post_type = (string) $post_type;

		$config['legacyColumns'] = self::is_enabled( $post_type )
			? array_values( self::discover_legacy_columns( $post_type ) )
			: [];

		return $config;
	}

	/**
	 * Capture each discovered legacy column's classic output onto the row.
	 *
	 * @param array<string, mixed> $row       Row.
	 * @param WP_Post              $post      Post.
	 * @param string               $post_type Post type slug.
	 *
	 * @return array<string, mixed>
	 */
	public function add_legacy_values_to_row( $row, $post, $post_type ) {
		if ( ! is_array( $row ) || ! $post instanceof WP_Post ) {
			return $row;
		}

		$post_type = (string) $post_type;

		if ( ! self::is_enabled( $post_type ) ) {
			return $row;
		}

		$columns = self::discover_legacy_columns( $post_type );

		// Nothing discovered, nothing to capture — the common case on a site with no legacy
		// column plugins, and not worth firing a single action for.
		if ( empty( $columns ) ) {
			return $row;
		}

		$legacy = [];

		foreach ( array_keys( $columns ) as $column_id ) {
			$legacy[ $column_id ] = self::capture_column_output( $column_id, $post, $post_type );
		}

		$row['legacy'] = $legacy;

		return $row;
	}

	/**
	 * The legacy columns a classic table would show for a post type, keyed by column id.
	 *
	 * Memoized per post type per request. Recomputed independently by the admin-context config
	 * read and by every REST list request rather than shared between them — the filters involved
	 * are cheap, and a cross-request cache would need its own invalidation whenever a column
	 * plugin activates, deactivates, or changes what it registers.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, array{id: string, label: string}>
	 */
	public static function discover_legacy_columns( string $post_type ): array {
		if ( isset( self::$discovery_cache[ $post_type ] ) ) {
			return self::$discovery_cache[ $post_type ];
		}

		$columns = self::build_filtered_columns( $post_type );
		$legacy  = [];

		foreach ( $columns as $id => $label ) {
			$id = (string) $id;

			if ( in_array( $id, self::KNOWN_COLUMN_IDS, true ) || str_starts_with( $id, 'taxonomy-' ) ) {
				continue;
			}

			$legacy[ $id ] = [
				'id'    => $id,
				// kses-stripped: a classic column header is often a plain string, but core's own
				// `comments` column header is a `<span>` icon, and nothing stops a third-party
				// column doing the same — a DataViews column label is rendered as plain text.
				'label' => trim( wp_kses( (string) $label, [] ) ),
			];
		}

		self::$discovery_cache[ $post_type ] = $legacy;

		return $legacy;
	}

	/**
	 * Reproduce `WP_Posts_List_Table::get_columns()`'s baseline column set, then run it through
	 * the exact filters core runs, in the exact order core runs them.
	 *
	 * A static equivalent of the baseline rather than instantiating the list table itself: the
	 * real class reads `$_REQUEST` and the current `WP_Screen` in its constructor and in
	 * `get_columns()` (the comments column hides on certain status requests), neither of which
	 * exists outside an actual `edit.php` load. What matters for discovery is which columns a
	 * plugin's OWN filter callbacks would see and add to, not the exact label text on every
	 * built-in column — the built-ins are dropped a few lines down regardless.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, string> Column id => label, after every core filter has run.
	 */
	private static function build_filtered_columns( string $post_type ): array {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own list-table labels, left in the default domain so they read exactly as core's columns do.
		$columns          = [];
		$columns['cb']    = '';
		$columns['title'] = __( 'Title' );

		if ( post_type_supports( $post_type, 'author' ) ) {
			$columns['author'] = __( 'Author' );
		}

		foreach ( self::taxonomy_columns( $post_type ) as $column_id => $label ) {
			$columns[ $column_id ] = $label;
		}

		if ( post_type_supports( $post_type, 'comments' ) ) {
			$columns['comments'] = __( 'Comments' );
		}

		$columns['date'] = __( 'Date' );
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain

		/*
		 * Core checks the literal post type string here, not `is_post_type_hierarchical()` — a
		 * hierarchical CPT that isn't `page` fires `manage_posts_columns`, exactly as
		 * `WP_Posts_List_Table::get_columns()` does. Faithful means faithful to the quirk too.
		 */
		if ( 'page' === $post_type ) {
			/** This filter is documented in wp-admin/includes/class-wp-posts-list-table.php */
			$columns = apply_filters( 'manage_pages_columns', $columns );
		} else {
			/** This filter is documented in wp-admin/includes/class-wp-posts-list-table.php */
			$columns = apply_filters( 'manage_posts_columns', $columns, $post_type );
		}

		/** This filter is documented in wp-admin/includes/class-wp-posts-list-table.php */
		$columns = apply_filters( "manage_{$post_type}_posts_columns", $columns );

		return is_array( $columns ) ? $columns : [];
	}

	/**
	 * The taxonomy columns core's baseline includes, keyed the way core keys them.
	 *
	 * @param string $post_type Post type slug.
	 *
	 * @return array<string, string> Column id => label.
	 */
	private static function taxonomy_columns( string $post_type ): array {
		$taxonomies = get_object_taxonomies( $post_type, 'objects' );
		$taxonomies = wp_filter_object_list( $taxonomies, [ 'show_admin_column' => true ], 'and', 'name' );

		/** This filter is documented in wp-admin/includes/class-wp-posts-list-table.php */
		$taxonomies = apply_filters( "manage_taxonomies_for_{$post_type}_columns", $taxonomies, $post_type );
		$taxonomies = array_filter( (array) $taxonomies, 'taxonomy_exists' );

		$columns = [];

		foreach ( $taxonomies as $taxonomy ) {
			if ( 'category' === $taxonomy ) {
				$column_id = 'categories';
			} elseif ( 'post_tag' === $taxonomy ) {
				$column_id = 'tags';
			} else {
				$column_id = 'taxonomy-' . $taxonomy;
			}

			$taxonomy_object = get_taxonomy( $taxonomy );

			$columns[ $column_id ] = $taxonomy_object ? (string) $taxonomy_object->labels->name : (string) $taxonomy;
		}

		return $columns;
	}

	/**
	 * Capture one legacy column's classic cell output for one post.
	 *
	 * Fires the exact action `WP_Posts_List_Table::column_default()` fires for this column, with
	 * the same argument order, split on hierarchy the same way core splits it — a hierarchical
	 * post type gets `manage_pages_custom_column`, everything else gets
	 * `manage_posts_custom_column`, and every post type additionally gets
	 * `manage_{$post_type}_posts_custom_column`.
	 *
	 * The output is sanitized with `wp_kses_post()` before it ever leaves this method: a classic
	 * column callback was written to print straight into an admin page it trusted, not to have
	 * its output serialized into a REST response and rendered client-side.
	 *
	 * @param string  $column_id Column id.
	 * @param WP_Post $post      Post.
	 * @param string  $post_type Post type slug.
	 *
	 * @return string Sanitized captured HTML, or an empty string if nothing could be captured.
	 */
	private static function capture_column_output( string $column_id, WP_Post $post, string $post_type ): string {
		$level_before = ob_get_level();

		ob_start();

		try {
			if ( is_post_type_hierarchical( $post_type ) ) {
				/** This action is documented in wp-admin/includes/class-wp-posts-list-table.php */
				do_action( 'manage_pages_custom_column', $column_id, $post->ID );
			} else {
				/** This action is documented in wp-admin/includes/class-wp-posts-list-table.php */
				do_action( 'manage_posts_custom_column', $column_id, $post->ID );
			}

			/** This action is documented in wp-admin/includes/class-wp-posts-list-table.php */
			do_action( "manage_{$post_type}_posts_custom_column", $column_id, $post->ID );
		} catch ( \Throwable $error ) {
			// Fall through to the buffer-repair logic below regardless of what a callback threw.
			unset( $error );
		}

		// A callback that opened a buffer of its own and never closed it must not leak into
		// whatever the REST response renders next — drain anything past the one this method
		// opened.
		while ( ob_get_level() > $level_before + 1 ) {
			ob_end_clean();
		}

		// A callback that closed OUR buffer (or more) leaves nothing safe to read; `ob_get_clean()`
		// here would pop a buffer this method never opened.
		if ( ob_get_level() <= $level_before ) {
			return '';
		}

		return wp_kses_post( (string) ob_get_clean() );
	}
}
