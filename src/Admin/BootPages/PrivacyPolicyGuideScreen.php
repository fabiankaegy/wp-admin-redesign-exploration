<?php
/**
 * Settings → Privacy → Policy Guide (`privacy-policy-guide.php`) as a boot page.
 *
 * The suggested policy text comes from `WP_Privacy_Policy_Content::get_suggested_policy_text()`,
 * the list `wp_add_privacy_policy_content()` fills, so what any plugin adds shows up here as a
 * section of its own, with its Updated or Removed state and a button that copies its text. The
 * guide itself, core's template with the notes on what each part should say, is a section too.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;
use WP_Privacy_Policy_Content;

/**
 * PrivacyPolicyGuideScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class PrivacyPolicyGuideScreen extends AbstractAdoptedScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'privacy-policy-guide.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_PRIVACY_POLICY_GUIDE;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Privacy Policy Guide' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * As core's screen asks.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'manage_privacy_options';
	}

	/**
	 * Which screen of the page.
	 *
	 * @return string
	 */
	protected function screen_id(): string {
		return 'policy-guide';
	}

	/**
	 * Under Settings → Privacy.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'options-general.php';
	}

	/**
	 * The guide and every policy section.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		if ( ! class_exists( 'WP_Privacy_Policy_Content' ) ) {
			require_once ABSPATH . 'wp-admin/includes/class-wp-privacy-policy-content.php';
		}

		$date_format = __( 'F j, Y' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
		$policies    = [];

		foreach ( WP_Privacy_Policy_Content::get_suggested_policy_text() as $index => $section ) {
			$removed = ! empty( $section['removed'] ) ? (int) $section['removed'] : 0;
			$updated = ! empty( $section['updated'] ) ? (int) $section['updated'] : 0;

			$policies[] = [
				'id'      => 'policy-' . $index,
				'name'    => (string) ( $section['plugin_name'] ?? '' ),
				// Printed unescaped by core's own screen; kses here, since it is HTML in a payload.
				'text'    => wp_kses_post( (string) ( $section['policy_text'] ?? '' ) ),
				'removed' => $removed ? date_i18n( $date_format, $removed ) : null,
				'updated' => $updated ? date_i18n( $date_format, $updated ) : null,
			];
		}

		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings, so core's translations apply.
		return [
			'introduction' => array_map(
				static fn ( string $text ): string => html_entity_decode( $text, ENT_QUOTES, 'UTF-8' ),
				[
					__( 'This text template will help you to create your website&#8217;s privacy policy.' ),
					__( 'The template contains a suggestion of sections you most likely will need. Under each section heading, you will find a short summary of what information you should provide, which will help you to get started. Some sections include suggested policy content, others will have to be completed with information from your theme and plugins.' ),
					__( 'Please edit your privacy policy content, making sure to delete the summaries, and adding any information from your theme and plugins. Once you publish your policy page, remember to add it to your navigation menu.' ),
					__( 'It is your responsibility to write a comprehensive privacy policy, to make sure it reflects all national and international legal requirements on privacy, and to keep your policy current and accurate.' ),
				]
			),
			'guide'        => wp_kses_post( WP_Privacy_Policy_Content::get_default_content( true, false ) ),
			'policies'     => $policies,
			'settingsUrl'  => admin_url( 'options-privacy.php' ),
			'policyPage'   => self::get_policy_page(),
		];
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain
	}

	/**
	 * The privacy policy page, when one is set: where the copied text goes.
	 *
	 * @return array{title: string, editUrl: string}|null
	 */
	private static function get_policy_page(): ?array {
		$page_id = (int) get_option( 'wp_page_for_privacy_policy' );
		$page    = $page_id ? get_post( $page_id ) : null;

		if ( ! $page || 'trash' === $page->post_status || ! current_user_can( 'edit_post', $page_id ) ) {
			return null;
		}

		return [
			'title'   => get_the_title( $page ),
			'editUrl' => (string) get_edit_post_link( $page_id, 'raw' ),
		];
	}
}
