/**
 * Route config for Users → All Users, rendered in place on users.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignUsers?.title || __('Users', 'admin-redesign-exploration'),
};
