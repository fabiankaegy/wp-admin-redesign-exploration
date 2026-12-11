/**
 * Route config for a list screen's one route (`/`).
 *
 * `title` sets the document and admin title. It reads the config global rather than a
 * literal, because one built module serves every registered post type's list — the module
 * cannot know at build time whether it is about to be "Posts" or "Recipes".
 *
 * No `canvas`/`inspector` overrides: the list renders its `stage` from the content module.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () => window.adminRedesignList?.pageTitle || __('All items', 'admin-redesign-exploration'),
};
