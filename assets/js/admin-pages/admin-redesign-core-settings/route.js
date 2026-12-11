/**
 * Route config for the core Settings screens drawn by the generic page (Writing, Reading,
 * Discussion, Media, Permalinks, Privacy). The title is the screen's own, from its config.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignCoreSettings?.title || __('Settings', 'admin-redesign-exploration'),
};
