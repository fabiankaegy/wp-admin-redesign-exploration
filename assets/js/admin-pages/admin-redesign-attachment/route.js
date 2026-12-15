/**
 * Route config for one attachment's edit screen, rendered in place on post.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignAttachment?.title || __('Edit Media', 'admin-redesign-exploration'),
};
