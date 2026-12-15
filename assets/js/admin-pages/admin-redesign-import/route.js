/**
 * Route config for Tools → Import, rendered in place on import.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignImport?.title || __('Import', 'admin-redesign-exploration'),
};
