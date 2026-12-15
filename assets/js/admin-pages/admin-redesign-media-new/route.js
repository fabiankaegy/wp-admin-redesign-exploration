/**
 * Route config for Media → Add Media File, rendered in place on media-new.php.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignMediaNew?.title || __('Upload Media', 'admin-redesign-exploration'),
};
