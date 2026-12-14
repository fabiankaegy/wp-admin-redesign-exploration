/**
 * Route config for Appearance → Add Theme, rendered in place on theme-install.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignThemeInstall?.title || __('Add Themes', 'admin-redesign-exploration'),
};
