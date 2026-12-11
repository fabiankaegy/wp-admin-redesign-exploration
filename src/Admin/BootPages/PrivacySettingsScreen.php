<?php
/**
 * Settings → Privacy as a boot page. See `AbstractCoreSettingsScreen`.
 *
 * The policy page itself saves over `/wp/v2/settings`, where core exposes it as
 * `page_for_privacy_policy`. Creating a new policy page stays core's own form: the app submits
 * a hidden copy of it (`create-privacy-page`, core's nonce), and core makes the draft and opens
 * it in the editor. The Policy Guide tab is left to the classic screen.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * PrivacySettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class PrivacySettingsScreen extends AbstractCoreSettingsScreen {

	/**
	 * Id of the hidden form that creates a policy page.
	 *
	 * @var string
	 */
	private const CREATE_FORM = 'admin-redesign-create-privacy-page';

	/**
	 * Settings API page.
	 *
	 * @return string
	 */
	protected function option_page(): string {
		return 'privacy';
	}

	/**
	 * Classic screen file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options-privacy.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_OPTIONS_PRIVACY;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Privacy' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Core's own capability for the screen.
	 *
	 * @return string
	 */
	protected function capability(): string {
		return 'manage_privacy_options';
	}

	/**
	 * The settings tab only; the Policy Guide tab stays classic.
	 *
	 * @return bool
	 */
	protected function is_main_view(): bool {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading the tab.
		return ! isset( $_GET['tab'] ) || 'policyguide' !== sanitize_key( wp_unslash( $_GET['tab'] ) );
	}

	/**
	 * Core's "create a new page" form, hidden, for the app to submit.
	 *
	 * @return void
	 */
	protected function render_after_form(): void {
		?>
		<form id="<?php echo esc_attr( self::CREATE_FORM ); ?>" method="post" action="<?php echo esc_url( admin_url( 'options-privacy.php' ) ); ?>" hidden>
			<input type="hidden" name="action" value="create-privacy-page" />
			<?php wp_nonce_field( 'create-privacy-page' ); ?>
		</form>
		<?php
	}

	/**
	 * Options the app owns.
	 *
	 * @return string[]
	 */
	protected function core_options(): array {
		return [ 'wp_page_for_privacy_policy' ];
	}

	/**
	 * Sections and fields.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		return [
			'description' => __( 'The page that tells visitors what your site does with their personal data.', 'admin-redesign-exploration' ),
			'docs'        => 'https://wordpress.org/documentation/article/settings-privacy-screen/',
			'sections'    => [
				[
					'id'          => 'policy',
					'title'       => __( 'Privacy Policy page', 'admin-redesign-exploration' ),
					'description' => __( 'Privacy laws may require one. WordPress links to it from the login screen and offers it to themes. Start from WordPress’s template, or pick a page you already have.', 'admin-redesign-exploration' ),
					'link'        => [
						'text' => __( 'Read the policy guide', 'admin-redesign-exploration' ),
						'url'  => admin_url( 'options-privacy.php?tab=policyguide' ),
					],
					'fields'      => [ 'page_for_privacy_policy' ],
					'actions'     => [
						[
							'label' => __( 'Create a new Privacy Policy page', 'admin-redesign-exploration' ),
							'form'  => self::CREATE_FORM,
						],
					],
				],
			],
			'fields'      => [
				[
					'id'        => 'page_for_privacy_policy',
					'label'     => __( 'Use this page', 'admin-redesign-exploration' ),
					'type'      => 'select',
					'valueType' => 'integer',
					'elements'  => self::get_page_elements( 'publish,draft' ),
				],
			],
		];
	}
}
