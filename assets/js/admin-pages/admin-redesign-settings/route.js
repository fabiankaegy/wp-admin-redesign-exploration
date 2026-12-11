/**
 * Route config for the Admin DataViews settings page (`/`).
 *
 * `title` sets the document and admin title. No `canvas`/`inspector` overrides — the page
 * renders its `stage` from the content module.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => __('Admin DataViews Settings', 'admin-redesign-exploration'),
};
