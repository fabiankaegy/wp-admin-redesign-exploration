/**
 * Route config for the Media screen's one route (`/`).
 *
 * `title` sets the document and admin title, read from the config global rather than a literal so
 * the server's own page title wins.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () =>
		window.adminRedesignMedia?.pageTitle || __('Media Library', 'admin-redesign-exploration'),
};
