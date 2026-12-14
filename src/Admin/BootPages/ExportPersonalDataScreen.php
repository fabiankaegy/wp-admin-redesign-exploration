<?php
/**
 * Tools → Export Personal Data, rendered in place on `export-personal-data.php`.
 *
 * @package AdminRedesign\Admin\BootPages
 */

namespace AdminRedesign\Admin\BootPages;

/**
 * ExportPersonalDataScreen module.
 *
 * @package AdminRedesign\Admin\BootPages
 */
class ExportPersonalDataScreen extends AbstractPrivacyRequestsScreen {

	/**
	 * Classic file.
	 *
	 * @return string
	 */
	protected function screen_file(): string {
		return 'export-personal-data.php';
	}

	/**
	 * Request type.
	 *
	 * @return string
	 */
	protected function type(): string {
		return 'export';
	}

	/**
	 * Title.
	 *
	 * @return string
	 */
	public function title(): string {
		return __( 'Export Personal Data' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}

	/**
	 * Core's own sentence under the title.
	 *
	 * @return string
	 */
	protected function description(): string {
		return __( 'This tool helps site owners comply with local laws and regulations by exporting known data for a given user in a .zip file.' ); // phpcs:ignore WordPress.WP.I18n.MissingArgDomain -- core's own string.
	}
}
