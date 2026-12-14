<?php
/**
 * All Settings (`options.php`) as a boot page.
 *
 * `options.php` is two things: the save target of every Settings API form (a POST), and, on a
 * GET, a hidden screen listing every option in one form. Only the GET is drawn, and lightly:
 * core still prints its form (see AbstractAdoptedScreen) and the app moves it into the page, as
 * a table with a search, and submits it from the save bar. The rows, the field names, the nonce,
 * the read-only serialized options and the save itself are core's.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

use AdminRedesign\Constants;

/**
 * AllSettingsScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class AllSettingsScreen extends AbstractAdoptedScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'options.php';
	}

	/**
	 * Settings record key.
	 *
	 * @return string
	 */
	public function screen_key(): string {
		return Constants::SCREEN_ALL_SETTINGS;
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'All Settings' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Which screen of the page.
	 *
	 * @return string
	 */
	protected function screen_id(): string {
		return 'all-settings';
	}

	/**
	 * Under Settings.
	 *
	 * @return string
	 */
	protected function parent_file(): string {
		return 'options-general.php';
	}

	/**
	 * Not in the menu, and the file is every settings form's save target: no shell.
	 *
	 * @return bool
	 */
	protected function joins_shell(): bool {
		return false;
	}

	/**
	 * Core's warning, with its own words.
	 *
	 * @return array<string, mixed>
	 */
	protected function get_screen_config(): array {
		// phpcs:disable WordPress.WP.I18n.MissingArgDomain -- core's own strings.
		return [
			'warning' => __( 'This page allows direct access to your site settings. You can break things here. Please be cautious!' ),
		];
		// phpcs:enable WordPress.WP.I18n.MissingArgDomain
	}
}
