<?php
/**
 * Third-party plugin row links, turned into structured data.
 *
 * `plugin_action_links` is the hook every plugin uses to put its "Settings" link next to
 * "Deactivate" on `plugins.php`, and it is an HTML contract: filters return a list of
 * `<a href="…">…</a>` strings. There is no structured equivalent anywhere in core, so a
 * DataViews screen that wants those links has to run the real hooks and read the anchors back
 * out.
 *
 * Parsing HTML is the ugly part of this plugin, and it is confined to this one file so the
 * rules are in one place and testable: what an anchor has to look like to survive, what is
 * dropped, and why.
 *
 * @package AdminRedesign\Admin
 */

namespace AdminRedesign\Admin;

/**
 * PluginActionLinks.
 *
 * @package AdminRedesign\Admin
 */
class PluginActionLinks {

	/**
	 * The structured links one plugin contributes to its own row.
	 *
	 * The filters run against an EMPTY array, not against core's own activate/deactivate/delete
	 * set. Two reasons, and the second is the load-bearing one:
	 *
	 * 1. Those three operations ship as DataViews actions on this screen, so core's markup for
	 *    them would be a second, differently-behaved copy.
	 * 2. Core does not add them through this filter at all — `WP_Plugins_List_Table::single_row()`
	 *    builds `$actions` and applies the filter to it. Nothing that hooks the filter is
	 *    entitled to assume a particular base, and every real-world filter either appends
	 *    (`$links[] = …`) or merges, so an empty base yields exactly the third-party additions
	 *    with no exclusion list to keep up to date.
	 *
	 * A filter that reads a key out of the incoming array to reorder around it (`$links['deactivate']`)
	 * simply finds nothing there, which is the same situation it is in for a plugin that is not
	 * active.
	 *
	 * `$plugin_data` is passed through rather than defaulted to null: filters legitimately read
	 * `$plugin_data['Name']` out of it to label their own link, and a null there is a fatal in
	 * somebody else's code.
	 *
	 * @param string               $plugin_file Plugin file relative to the plugins directory, e.g. `akismet/akismet.php`.
	 * @param array<string, mixed> $plugin_data That plugin's header data, as `get_plugins()` returns it.
	 *
	 * @return array<int, array{label: string, url: string}>
	 */
	public static function for_plugin( string $plugin_file, array $plugin_data = [] ): array {
		/** This filter is documented in wp-admin/includes/class-wp-plugins-list-table.php */
		$links = apply_filters( 'plugin_action_links', [], $plugin_file, $plugin_data, 'all' );

		/** This filter is documented in wp-admin/includes/class-wp-plugins-list-table.php */
		$links = apply_filters( "plugin_action_links_{$plugin_file}", $links, $plugin_file, $plugin_data, 'all' );

		if ( ! is_array( $links ) ) {
			return [];
		}

		$parsed = [];

		foreach ( $links as $link ) {
			if ( ! is_string( $link ) ) {
				continue;
			}

			$parsed = array_merge( $parsed, self::parse_anchors( $link ) );
		}

		return $parsed;
	}

	/**
	 * Every usable anchor in a fragment of HTML, as `{ label, url }` pairs.
	 *
	 * Deliberately permissive about the markup and strict about the result: a filter's string may
	 * be an anchor, an anchor wrapped in a `<span>`, two anchors, or a bare label with no link at
	 * all, and only the anchors that would actually navigate somewhere come back.
	 *
	 * What is dropped, and why:
	 *
	 * - Anything that is not an anchor. A filter that returns plain text ("Version 3.2") is
	 *   describing the row, not offering an action, and there is nothing for an action to do.
	 * - `href="#"`, an empty `href`, and `javascript:` URLs. These are JS-only links whose
	 *   behaviour lives in a script bound to `plugins.php`, which is not this screen — offering
	 *   them would produce a menu item that does nothing.
	 * - Anchors carrying `thickbox` or `open-plugin-details-modal` in their class list, for the
	 *   same reason: the href is a real URL but it is meant to be intercepted into a modal that
	 *   only exists on the classic screen.
	 * - Anchors whose label is empty once tags are stripped. An icon-only link has nothing to
	 *   render in a dropdown.
	 *
	 * Tags inside the label are stripped rather than passed through: the label lands in a React
	 * text node, so markup in it would be printed literally.
	 *
	 * @param string $html HTML fragment from a `plugin_action_links` filter.
	 *
	 * @return array<int, array{label: string, url: string}>
	 */
	public static function parse_anchors( string $html ): array {
		$matches = [];

		// The `s` modifier because a label may legally contain a newline; the lazy `.*?` so two
		// adjacent anchors are two matches rather than one spanning both.
		if ( ! preg_match_all( '/<a\b([^>]*)>(.*?)<\/a>/is', $html, $matches, PREG_SET_ORDER ) ) {
			return [];
		}

		$links = [];

		foreach ( $matches as $match ) {
			$attributes = (string) $match[1];
			$url        = self::attribute( $attributes, 'href' );
			$classes    = self::attribute( $attributes, 'class' );
			$label      = trim( wp_strip_all_tags( (string) $match[2] ) );

			if ( '' === $label || ! self::is_navigable( $url ) || self::is_modal_trigger( $classes ) ) {
				continue;
			}

			$links[] = [
				// `html_entity_decode` because the label arrived HTML-escaped ("Settings &amp;
				// Tools") and is going into a text node, where the entity would print literally.
				'label' => html_entity_decode( $label, ENT_QUOTES, get_bloginfo( 'charset' ) ),
				'url'   => esc_url_raw( html_entity_decode( $url, ENT_QUOTES, get_bloginfo( 'charset' ) ) ),
			];
		}

		return $links;
	}

	/**
	 * One attribute's value out of an anchor's attribute string.
	 *
	 * Handles double quotes, single quotes and unquoted values, because all three appear in the
	 * wild and a parser that only understands one silently drops the others.
	 *
	 * @param string $attributes Attribute string from inside `<a …>`.
	 * @param string $name       Attribute name.
	 *
	 * @return string Raw attribute value, or an empty string.
	 */
	private static function attribute( string $attributes, string $name ): string {
		$pattern = sprintf(
			'/\b%s\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'>]+))/i',
			preg_quote( $name, '/' )
		);

		if ( ! preg_match( $pattern, $attributes, $match ) ) {
			return '';
		}

		foreach ( [ 1, 2, 3 ] as $group ) {
			if ( isset( $match[ $group ] ) && '' !== $match[ $group ] ) {
				return (string) $match[ $group ];
			}
		}

		return '';
	}

	/**
	 * Whether an `href` would actually take somebody somewhere.
	 *
	 * @param string $url Raw href value.
	 *
	 * @return bool
	 */
	private static function is_navigable( string $url ): bool {
		$url = trim( $url );

		if ( '' === $url || '#' === $url || str_starts_with( $url, '#' ) ) {
			return false;
		}

		return ! preg_match( '/^\s*javascript:/i', $url );
	}

	/**
	 * Whether an anchor is a trigger for a modal that only exists on the classic screen.
	 *
	 * @param string $classes Raw class attribute value.
	 *
	 * @return bool
	 */
	private static function is_modal_trigger( string $classes ): bool {
		if ( '' === $classes ) {
			return false;
		}

		$list = preg_split( '/\s+/', strtolower( $classes ) );

		if ( ! is_array( $list ) ) {
			return false;
		}

		return ! empty( array_intersect( $list, [ 'thickbox', 'open-plugin-details-modal' ] ) );
	}
}
