/**
 * Route config for the Themes screen's one route (`/`).
 *
 * `title` sets the document and admin title, read from the config global rather than a literal so the
 * server's own page title wins — the same string the repointed submenu item carries.
 *
 * No `canvas`/`inspector` overrides: the screen renders its `stage` from the content module.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignThemes?.pageTitle || __('Themes', 'admin-redesign-exploration'),
};
