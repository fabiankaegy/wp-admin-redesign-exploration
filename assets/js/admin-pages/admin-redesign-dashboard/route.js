/**
 * Route config for the Dashboard, rendered in place on index.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignDashboard?.title || __('Dashboard', 'admin-redesign-exploration'),
};
