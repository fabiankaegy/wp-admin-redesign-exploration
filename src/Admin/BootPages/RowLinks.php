<?php
/**
 * The links plugins add to a classic list's rows, as data a boot page can offer as actions.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * RowLinks.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class RowLinks {

	/**
	 * Row action HTML as label and URL. Anything that is not a plain link (a form, a script, an
	 * in-page anchor) is left out: it only works inside the classic table.
	 *
	 * @param array<string, string> $links Row action HTML, keyed by action.
	 *
	 * @return array<int, array{id: string, label: string, url: string}>
	 */
	public static function parse( array $links ): array {
		$parsed = [];

		foreach ( $links as $id => $html ) {
			if ( ! preg_match( '/<a\s[^>]*href=(["\'])(.*?)\1[^>]*>(.*?)<\/a>/is', (string) $html, $match ) ) {
				continue;
			}

			$url   = html_entity_decode( $match[2], ENT_QUOTES );
			$label = trim( wp_strip_all_tags( $match[3] ) );

			if ( '' === $label || '' === $url || 0 === stripos( $url, 'javascript:' ) || '#' === $url[0] ) {
				continue;
			}

			$parsed[] = [
				'id'    => (string) $id,
				'label' => $label,
				'url'   => esc_url_raw( $url ),
			];
		}

		return $parsed;
	}
}
