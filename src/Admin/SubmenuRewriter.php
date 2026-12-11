<?php
/**
 * Repointing a native wp-admin submenu entry at one of this plugin's pages.
 *
 * Extracted from `Admin\ScreenManager` when the Plugins and Themes screens needed the same
 * thing: the mechanics are about the SHAPE of a `$submenu` entry, not about post types, and
 * three copies of the index-3 guarantee below is three chances to get it wrong.
 *
 * A plain static utility rather than a module: it mutates a core global on behalf of whoever
 * calls it, and it has no hooks and no state of its own.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

/**
 * SubmenuRewriter.
 *
 * @package AdminRedesign\Admin
 */
class SubmenuRewriter {

	/**
	 * Point the submenu entry whose destination is `$classic_slug` at one of our pages, and
	 * dedupe the entry `add_submenu_page()` appended for the same destination.
	 *
	 * Rewriting the existing item rather than adding a second one is the whole trick: an editor
	 * who clicks "All Posts" or "Installed Plugins" out of habit lands on the new screen, and
	 * the menu does not grow a near-duplicate entry pointing at the list they were trying to
	 * leave.
	 *
	 * Call this LATE on `admin_menu` (priority 1000 or so), so every other plugin's menu changes
	 * are already in `$submenu`.
	 *
	 * `$classic_slug` may be a LIST of destinations, all meaning the same screen. Core writes the
	 * taxonomy term items with an HTML-encoded separator — `edit-tags.php?taxonomy=x&amp;post_type=y`
	 * (`wp-admin/menu.php`) — while every other producer of the same URL writes a bare `&`, and a
	 * rewriter that only knew one of the two spellings would silently leave the item alone. Passing
	 * both is cheaper than normalizing somebody else's submenu entries in place.
	 *
	 * @param string                                                          $parent_slug  Parent menu slug the entry lives under.
	 * @param string|string[]                                                 $classic_slug Destination slug(s) of the entry to repoint.
	 * @param array{pageSlug: string, menuTitle?: string, pageTitle?: string} $target       Our page.
	 *
	 * @return void
	 */
	public static function rewrite( string $parent_slug, $classic_slug, array $target ): void {
		global $submenu;

		if ( ! is_array( $submenu ) || empty( $submenu[ $parent_slug ] ) || ! is_array( $submenu[ $parent_slug ] ) ) {
			return;
		}

		$classic_slugs = array_map( 'strval', is_array( $classic_slug ) ? $classic_slug : [ $classic_slug ] );

		$seen     = [];
		$rewrites = [];

		foreach ( $submenu[ $parent_slug ] as $item ) {
			// A shape this code does not understand is passed through untouched rather than
			// normalized into something else's idea of a submenu entry.
			if ( ! is_array( $item ) || ! isset( $item[2] ) ) {
				$rewrites[] = $item;
				continue;
			}

			if ( in_array( (string) $item[2], $classic_slugs, true ) ) {
				$item = self::repoint_item( $item, $target );
			}

			$slug = (string) $item[2];

			/*
			 * A duplicate destination is dropped, but not before its keys are folded into the
			 * entry that is keeping the position: the two occurrences of our page slug are
			 * core's repointed entry and the one `add_submenu_page()` appended, and discarding
			 * the second outright is how the first can end up missing a key the second had.
			 */
			if ( isset( $seen[ $slug ] ) ) {
				$rewrites[ $seen[ $slug ] ] = self::backfill_item( $rewrites[ $seen[ $slug ] ], $item );
				continue;
			}

			$seen[ $slug ] = count( $rewrites );
			$rewrites[]    = $item;
		}

		$submenu[ $parent_slug ] = array_values( $rewrites ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
	}

	/**
	 * Repoint one submenu entry at one of our pages.
	 *
	 * Preserves every element the entry already carried — the capability at index 1, the CSS
	 * classes some plugins put at index 4 — and changes only the destination, the menu title,
	 * and the page title.
	 *
	 * **Index 3 is set unconditionally**, and that is the whole reason this is a method rather
	 * than three lines inline. A WordPress submenu entry is
	 * `[ 0 => menu title, 1 => capability, 2 => slug, 3 => page title, 4 => classes ]`, but
	 * core's own "All X" entries are only THREE elements long (`wp-admin/menu.php`:
	 * `array( $labels->all_items, $cap->edit_posts, $post_type_file )`) — index 3 is absent, and
	 * so it is for core's "Installed Plugins" and "Themes" entries.
	 * `get_admin_page_title()` then reads `$submenu_array[3]` UNGUARDED for the entry whose slug
	 * matches `$plugin_page` (`wp-admin/includes/plugin.php`, the `$plugin_page ===
	 * $submenu_array[2]` branch — note the `isset()` guard on the branch immediately below it,
	 * which this one does not get). So repointing a three-element entry at our page slug and
	 * leaving it three elements long yields two "Undefined array key 3" warnings and a null
	 * title, which `admin-header.php` then hands to `strip_tags()` for a deprecation notice on
	 * top. Setting index 3 here is what makes the entry legal.
	 *
	 * @param array<int, mixed>                                               $item   Submenu entry.
	 * @param array{pageSlug: string, menuTitle?: string, pageTitle?: string} $target Our page.
	 *
	 * @return array<int, mixed>
	 */
	private static function repoint_item( array $item, array $target ): array {
		$menu_title = (string) ( $target['menuTitle'] ?? '' );
		$page_title = (string) ( $target['pageTitle'] ?? '' );
		$page_slug  = (string) ( $target['pageSlug'] ?? '' );

		$item[2] = $page_slug;

		if ( '' !== $menu_title ) {
			$item[0] = $menu_title;
		}

		if ( '' !== $page_title ) {
			$item[3] = $page_title;
		} elseif ( ! isset( $item[3] ) ) {
			// No page title to apply and none already there: the menu title is a better answer
			// than a null, and the slug is a better answer than nothing at all.
			$item[3] = isset( $item[0] ) ? (string) $item[0] : $page_slug;
		}

		return $item;
	}

	/**
	 * Fold a duplicate entry's keys into the entry that is keeping its position.
	 *
	 * Additive only: the kept entry wins every key it already has, and gains the ones it does
	 * not. This is the second half of the index-3 guarantee — `add_submenu_page()` always
	 * produces a four-element entry, so even a repoint that somehow left index 3 unset gets it
	 * back from the duplicate rather than reaching `get_admin_page_title()` incomplete.
	 *
	 * @param mixed             $kept      The entry keeping its position.
	 * @param array<int, mixed> $duplicate The entry being dropped.
	 *
	 * @return mixed
	 */
	private static function backfill_item( $kept, array $duplicate ) {
		if ( ! is_array( $kept ) ) {
			return $kept;
		}

		foreach ( $duplicate as $key => $value ) {
			if ( ! isset( $kept[ $key ] ) ) {
				$kept[ $key ] = $value;
			}
		}

		return $kept;
	}
}
