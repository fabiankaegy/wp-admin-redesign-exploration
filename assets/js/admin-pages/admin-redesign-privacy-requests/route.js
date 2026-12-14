/**
 * Route config for Export Personal Data and Erase Personal Data, rendered in place.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignPrivacyRequests?.title || __('Personal Data', 'admin-redesign-exploration'),
};
