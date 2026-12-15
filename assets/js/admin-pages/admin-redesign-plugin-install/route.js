/**
 * Route config for Plugins → Add Plugin, rendered in place on plugin-install.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignPluginInstall?.title || __('Add Plugins', 'admin-redesign-exploration'),
};
