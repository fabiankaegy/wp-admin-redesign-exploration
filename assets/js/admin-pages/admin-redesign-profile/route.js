/**
 * Route config for Profile and Edit User, rendered in place on profile.php and user-edit.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignProfile?.title || __('Profile', 'admin-redesign-exploration'),
};
