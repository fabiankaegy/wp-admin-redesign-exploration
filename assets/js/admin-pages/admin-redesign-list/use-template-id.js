/**
 * Which block template renders a given post.
 *
 * A reimplementation of core-data's `getTemplateId( postType, postId )` — the selector the Site
 * Editor's own content preview uses — on PUBLIC selectors only. The original is a private
 * core-data selector reached through `unlock()`, and unlocking someone else's private API from a
 * plugin is not a thing we do; it is also two `get_option()` calls away from being reproducible.
 *
 * The resolution order is core's, in core's order:
 *
 * 1. The static front page gets `front-page`.
 * 2. The posts page gets the `home` template.
 * 3. A per-post template override (`template`, i.e. the "Template" dropdown) wins next.
 * 4. Otherwise the slug-specific template — `page-{slug}` / `single-{postType}-{slug}` — resolved
 *    through the template hierarchy, which is what `getDefaultTemplateId()` walks for us.
 *
 * The two special cases core reads through private selectors (`getHomePage`, `getPostsPageId`)
 * come from the config payload instead, where PHP already knew the answer.
 */

import { useSelect } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';

import { CONFIG } from './config';

/**
 * The template record that renders a post, or undefined when there is not one.
 *
 * Returns `undefined` rather than null while resolving, matching what core's preview does with an
 * unresolved template: render the content on its own until the template arrives.
 *
 * @param {number} [postId] Post ID.
 * @returns {object|undefined} A `wp_template` record.
 */
export default function useTemplateId(postId) {
	return useSelect(
		(select) => {
			// No block theme, no `wp_template` post type to resolve against.
			if (!CONFIG.isBlockTheme || !postId) {
				return undefined;
			}

			const { canUser, getEntityRecord, getEntityRecords, getDefaultTemplateId } =
				select(coreStore);

			// Reading a template is a capability, and asking for one the actor may not read
			// would 403 on every selection rather than once.
			if (!canUser('read', { kind: 'postType', name: 'wp_template' })) {
				return undefined;
			}

			const postType = CONFIG.postType;
			const templateId = resolveTemplateId({
				postId,
				postType,
				record: getEntityRecord('postType', postType, postId),
				templates: getEntityRecords('postType', 'wp_template', { per_page: -1 }),
				getDefaultTemplateId,
			});

			return templateId ? getEntityRecord('postType', 'wp_template', templateId) : undefined;
		},
		[postId],
	);
}

/**
 * The template id for one post, or undefined.
 *
 * Split out from the hook so the ordering is readable as a list of rules rather than as a chain
 * of early returns inside a `useSelect` callback.
 *
 * @param {object}   options                    Options.
 * @param {number}   options.postId             Post ID.
 * @param {string}   options.postType           Post type slug.
 * @param {object}   [options.record]           The post record, if resolved.
 * @param {Array}    [options.templates]        Every `wp_template` record, if resolved.
 * @param {Function} options.getDefaultTemplateId Core-data's hierarchy walker.
 * @returns {string|number|undefined} Template id.
 */
function resolveTemplateId({ postId, postType, record, templates, getDefaultTemplateId }) {
	const bySlug = (slug) => templates?.find((template) => template.slug === slug)?.id;

	if ('page' === postType && CONFIG.frontPageId === postId) {
		const frontPage = bySlug('front-page');

		if (frontPage) {
			return frontPage;
		}
	}

	if ('page' === postType && CONFIG.postsPageId === postId) {
		return getDefaultTemplateId({ slug: 'home' });
	}

	// The record has to have resolved before there is anything post-specific to go on; the
	// hierarchy fallback below would otherwise answer with the generic template and then change
	// its mind, remounting the canvas.
	if (!record) {
		return undefined;
	}

	if (record.template) {
		const override = bySlug(record.template);

		if (override) {
			return override;
		}
	}

	const slug = record.slug
		? 'page' === postType
			? `page-${record.slug}`
			: `single-${postType}-${record.slug}`
		: 'page' === postType
			? 'page'
			: `single-${postType}`;

	return getDefaultTemplateId({ slug });
}
