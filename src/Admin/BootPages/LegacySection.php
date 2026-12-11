<?php
/**
 * Classic markup that plugins print, laid out as a section of the settings pattern.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * LegacySection.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class LegacySection {

	/**
	 * One section: title and introduction on the left, fields on the right.
	 *
	 * All three are a plugin's own output, printed as the classic screen prints it: core echoes
	 * section titles, callback output and profile sections unescaped, and so does this.
	 *
	 * @param string $title  Section title (may contain markup).
	 * @param string $intro  Introduction, when it is only text.
	 * @param string $fields Printed fields.
	 *
	 * @return void
	 */
	public static function render( string $title, string $intro, string $fields ): void {
		?>
		<section class="admin-redesign-settings-section admin-redesign-legacy-section">
			<div class="admin-redesign-settings-section__intro">
				<?php if ( '' !== $title ) : ?>
					<h2 class="admin-redesign-settings-section__title"><?php echo $title; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- printed as core prints it. ?></h2>
				<?php endif; ?>
				<?php if ( '' !== trim( $intro ) ) : ?>
					<div class="admin-redesign-settings-section__description"><?php echo $intro; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own output. ?></div>
				<?php endif; ?>
			</div>
			<div class="admin-redesign-settings-section__fields">
				<?php echo $fields; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own output. ?>
			</div>
		</section>
		<?php
	}

	/**
	 * Split plugin output at its headings, one section per `<h2>`/`<h3>`, the way profile and
	 * other classic screens group it. Output before the first heading gets `$fallback_title`.
	 * A leading paragraph with no controls in it becomes the section's introduction.
	 *
	 * @param string $html           Printed output.
	 * @param string $fallback_title Title for output before any heading.
	 * @param string $fallback_intro Introduction for that section.
	 *
	 * @return void
	 */
	public static function render_split( string $html, string $fallback_title, string $fallback_intro = '' ): void {
		if ( '' === trim( $html ) ) {
			return;
		}

		$parts = preg_split( '/(<h[23]\b[^>]*>.*?<\/h[23]>)/is', $html, -1, PREG_SPLIT_DELIM_CAPTURE );

		if ( false === $parts ) {
			self::render( esc_html( $fallback_title ), $fallback_intro, $html );
			return;
		}

		$lead = (string) array_shift( $parts );

		if ( '' !== trim( wp_strip_all_tags( $lead, true ) ) || preg_match( '/<(input|select|textarea|button)\b/i', $lead ) ) {
			self::render( esc_html( $fallback_title ), $fallback_intro, $lead );
		} elseif ( '' !== trim( $lead ) ) {
			// Markup with nothing visible in it (a script, a hidden input): keep it in the form.
			echo $lead; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the plugin's own output.
		}

		for ( $i = 0; $i < count( $parts ); $i += 2 ) { // phpcs:ignore Generic.CodeAnalysis.ForLoopWithTestFunctionCall.NotAllowed, Squiz.PHP.DisallowSizeFunctionsInLoops.Found -- a short array.
			$title   = trim( (string) preg_replace( '/^<h[23]\b[^>]*>|<\/h[23]>$/i', '', (string) $parts[ $i ] ) );
			$content = (string) ( $parts[ $i + 1 ] ?? '' );
			$intro   = '';

			if ( preg_match( '/^\s*(<p\b[^>]*>.*?<\/p>)/is', $content, $match ) && ! preg_match( '/<(input|select|textarea|button)\b/i', $match[1] ) ) {
				$intro   = $match[1];
				$content = substr( $content, strlen( $match[0] ) );
			}

			self::render( $title, $intro, $content );
		}
	}
}
