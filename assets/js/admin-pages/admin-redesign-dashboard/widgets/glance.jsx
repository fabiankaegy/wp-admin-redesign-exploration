/**
 * At a Glance, rewritten: the counts as figures, the version line, and what plugins add.
 *
 * `dashboard_glance_items` entries are a plugin's own markup (a link with a count), listed as
 * they come. `rightnow_end` and `activity_box_end` output is printed by PHP and moved in.
 */

import { createInterpolateElement } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { formatNumber } from '../../../admin-shared/format-number';
import { CONFIG, list } from '../shared';
import { AdoptedMarkup } from './legacy';

const GlanceWidget = () => {
	const glance = CONFIG.glance ?? {};
	const items = list(glance.items);

	return (
		<div className="admin-redesign-dashboard-glance">
			{items.length > 0 && (
				<ul className="admin-redesign-dashboard-glance__figures">
					{items.map((item) => (
						<li key={item.id}>
							<a href={item.url}>
								<span className="admin-redesign-dashboard-glance__count">{formatNumber(item.count)}</span>
								<span className="admin-redesign-dashboard-glance__label">{item.label}</span>
							</a>
						</li>
					))}
				</ul>
			)}

			{glance.moderation > 0 && (
				<p className="admin-redesign-dashboard-glance__flag">
					<a href={glance.moderationUrl}>
						{sprintf(
							/* translators: %s: number of comments. */
							_n('%s comment awaiting moderation', '%s comments awaiting moderation', glance.moderation, 'admin-redesign-exploration'),
							formatNumber(glance.moderation),
						)}
					</a>
				</p>
			)}

			{list(glance.extra).length > 0 && (
				// Core's widget id: plugins scope their item icons to `#dashboard_right_now li`.
				<div id="dashboard_right_now" className="admin-redesign-dashboard-glance__compat">
					<ul className="admin-redesign-dashboard-glance__extra">
						{list(glance.extra).map((html, index) => (
							// A plugin's own markup, printed as core prints it, in the order it was added.
							// eslint-disable-next-line react/no-array-index-key, react/no-danger
							<li key={index} dangerouslySetInnerHTML={{ __html: html }} />
						))}
					</ul>
				</div>
			)}

			<p className="admin-redesign-dashboard-glance__version">
				{createInterpolateElement(
					sprintf(
						/* translators: 1: WordPress version, 2: theme name. */
						__('WordPress %1$s running <theme>%2$s</theme>.', 'admin-redesign-exploration'),
						glance.version,
						glance.theme?.name,
					),
					{ theme: glance.theme?.url ? <a href={glance.theme.url} /> : <span /> },
				)}
				{glance.update && (
					<>
						{' '}
						<a className="admin-redesign-dashboard-glance__update" href={glance.update.url}>
							{sprintf(
								/* translators: %s: WordPress version. */
								__('Update to %s', 'admin-redesign-exploration'),
								glance.update.version,
							)}
						</a>
					</>
				)}
			</p>

			{glance.privacy && (
				<p className="admin-redesign-dashboard-glance__privacy">
					<a href={glance.privacy.url}>{glance.privacy.text}</a>
				</p>
			)}

			<AdoptedMarkup selector='.admin-redesign-dashboard-extra[data-widget="dashboard_right_now"]' />
		</div>
	);
};

export default GlanceWidget;
