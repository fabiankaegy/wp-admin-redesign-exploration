/**
 * The About pages: What's New, Credits, Freedoms, Privacy and Get Involved.
 *
 * Everything shown is what core's file printed. The page's heading and tagline become the
 * header, its tabs the header's views row, and its sections are moved in below, where
 * `admin.css` sets them in the design system's type, spacing and colours. Nothing is rewritten,
 * so the next release's content, and the credits `wp_credits()` reads from WordPress.org, show
 * up as they are.
 */

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { AdoptedNotices, ClassicViewLink } from '../../admin-shared/core-settings';
import { useAdopt, useCoreMarkup } from './adopt';

const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';

/**
 * @param {object} props        Props.
 * @param {object} props.config The screen's config.
 * @returns {object} The screen.
 */
export default function About({ config }) {
	const container = useCoreMarkup('.about__container');
	const ref = useAdopt(container);

	const title = text(container?.querySelector('.about__header h1')) || config.title;
	const description = text(container?.querySelector('.about__header-text'));
	const tabs = Array.from(container?.querySelectorAll('.about__header-navigation a') ?? [], (link) => ({
		href: link.href,
		label: text(link),
		isCurrent: link.classList.contains('nav-tab-active'),
	}));

	return (
		<AdminPageLayout
			title={title}
			description={description || undefined}
			actions={<ClassicViewLink url={config.classicUrl} />}
			navigation={
				tabs.length > 0 && (
					<ul className="admin-redesign-views-nav">
						{tabs.map((tab) => (
							<li key={tab.href}>
								<a className="admin-redesign-views-nav__item" href={tab.href} aria-current={tab.isCurrent ? 'page' : undefined}>
									{tab.label}
								</a>
							</li>
						))}
					</ul>
				)
			}
		>
			<div className="admin-redesign-core-page admin-redesign-about">
				<AdoptedNotices />
				<div ref={ref} className="admin-redesign-about__content" />
			</div>
		</AdminPageLayout>
	);
}
