/**
 * Route config for Dashboard → Updates, rendered in place on update-core.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignUpdates?.title || __('WordPress Updates', 'admin-redesign-exploration'),
};
