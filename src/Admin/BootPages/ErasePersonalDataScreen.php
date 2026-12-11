<?php
/**
 * Tools → Erase Personal Data, rendered in place on `erase-personal-data.php`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * ErasePersonalDataScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ErasePersonalDataScreen extends AbstractPrivacyRequestsScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'erase-personal-data.php';
	}

	/**
	 * Request type.
	 *
	 * @return string
	 */
	protected function type(): string {
		return 'erase';
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Erase Personal Data' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Core's own sentence under the title.
	 *
	 * @return string
	 */
	protected function description(): string {
		return __( 'This tool helps site owners comply with local laws and regulations by deleting or anonymizing known data for a given user.' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}
}
