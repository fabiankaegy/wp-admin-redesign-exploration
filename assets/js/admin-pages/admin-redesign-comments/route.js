/**
 * Route config for Comments, rendered in place on edit-comments.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignComments?.title || __('Comments', 'admin-redesign-exploration'),
};
