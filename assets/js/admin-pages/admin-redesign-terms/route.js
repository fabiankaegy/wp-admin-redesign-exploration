/**
 * Route config for a term screen's one route (`/`).
 *
 * `title` sets the document and admin title. It reads the config global rather than a literal,
 * because one built module serves every registered taxonomy — the module cannot know at build time
 * whether it is about to be "Categories" or "Ingredients".
 *
 * No `canvas`/`inspector` overrides: the screen renders its `stage` from the content module.
 */

import { __ } from '@wordpress/i18n';

export const route = {
	title: () =>
		window.adminRedesignTerms?.editor?.title ||
		window.adminRedesignTerms?.pageTitle ||
		__('Terms', 'admin-redesign-exploration'),
};
