/**
 * Route config for Site Health, rendered in place on site-health.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignSiteHealth?.title || __('Site Health', 'admin-redesign-exploration'),
};
