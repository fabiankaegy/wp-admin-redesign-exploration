/**
 * Route config for Pages › Site structure.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignSiteStructure?.title || __('Site structure', 'admin-redesign-exploration'),
};
