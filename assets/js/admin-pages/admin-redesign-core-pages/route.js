/**
 * Route config for the core screens whose markup core still prints (the About pages, Authorize
 * Application, the Privacy Policy Guide, All Settings). The title is the screen's own.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignCorePage?.title || __('About WordPress', 'admin-redesign-exploration'),
};
