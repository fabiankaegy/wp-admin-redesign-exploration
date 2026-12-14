/**
 * The Welcome panel. Core's, rewritten as three next steps that fit the theme (a block theme
 * gets the Site Editor and Styles, a classic one the Customizer and Themes). When a plugin
 * hooks into `welcome_panel` its output is shown instead, moved in from what PHP printed.
 */

import { Button } from '@wordpress/components';
import { Icon, brush, close, layout, page } from '@wordpress/icons';
import { __, sprintf } from '@wordpress/i18n';

import { CONFIG } from '../shared';
import { AdoptedMarkup } from './legacy';

const Step = ({ icon, title, text, href, label }) =>
	href ? (
		<li className="admin-redesign-dashboard-welcome__step">
			<span className="admin-redesign-dashboard-welcome__icon">
				<Icon icon={icon} />
			</span>
			<div>
				<h3>{title}</h3>
				<p>{text}</p>
				<a href={href}>{label}</a>
			</div>
		</li>
	) : null;

const WelcomePanel = ({ onDismiss }) => {
	const welcome = CONFIG.welcome ?? {};
	const links = welcome.links ?? {};

	return (
		<section className={`admin-redesign-dashboard-welcome${welcome.isCore ? ' is-core' : ''}`} aria-labelledby="admin-redesign-dashboard-welcome-title">
			<Button
				className="admin-redesign-dashboard-welcome__dismiss"
				size="small"
				icon={close}
				label={__('Dismiss the welcome panel', 'admin-redesign-exploration')}
				onClick={onDismiss}
			/>
			{welcome.isCore ? (
				<>
					<div className="admin-redesign-dashboard-welcome__banner">
						{welcome.bannerSvg ? (
							<div
								className="admin-redesign-dashboard-welcome__artwork"
								aria-hidden="true"
								// Core's own file, the markup core inlines in its panel.
								dangerouslySetInnerHTML={{ __html: welcome.bannerSvg }}
							/>
						) : null}
						<h2 id="admin-redesign-dashboard-welcome-title">{__('Welcome to WordPress!', 'admin-redesign-exploration')}</h2>
						<a href={welcome.aboutUrl}>
							{sprintf(
								/* translators: %s: WordPress version. */
								__('Learn more about the %s version.', 'admin-redesign-exploration'),
								welcome.version,
							)}
						</a>
					</div>
					<ul className="admin-redesign-dashboard-welcome__steps">
						<Step
							icon={page}
							title={__('Author rich content with blocks and patterns', 'admin-redesign-exploration')}
							text={__('Block patterns are pre-configured block layouts. Use them to get inspired or create new pages in a flash.', 'admin-redesign-exploration')}
							href={links.newPage}
							label={__('Add a new page', 'admin-redesign-exploration')}
						/>
						{welcome.blockTheme ? (
							<>
								<Step
									icon={layout}
									title={__('Customize your entire site with block themes', 'admin-redesign-exploration')}
									text={__('Design everything on your site — from the header down to the footer, all using blocks and patterns.', 'admin-redesign-exploration')}
									href={links.siteEditor}
									label={__('Open site editor', 'admin-redesign-exploration')}
								/>
								<Step
									icon={brush}
									title={__('Switch up your site’s look & feel with Styles', 'admin-redesign-exploration')}
									text={__('Tweak your site, or give it a whole new look! Get creative — how about a new color palette or font?', 'admin-redesign-exploration')}
									href={links.styles}
									label={__('Edit styles', 'admin-redesign-exploration')}
								/>
							</>
						) : (
							<>
								<Step
									icon={layout}
									title={__('Start Customizing', 'admin-redesign-exploration')}
									text={__('Configure your site’s logo, header, menus, and more in the Customizer.', 'admin-redesign-exploration')}
									href={links.customize}
									label={__('Open the Customizer', 'admin-redesign-exploration')}
								/>
								<Step
									icon={brush}
									title={__('Discover a new way to build your site.', 'admin-redesign-exploration')}
									text={__('There is a new kind of WordPress theme, called a block theme, that lets you build the site you’ve always wanted — with blocks and styles.', 'admin-redesign-exploration')}
									href={links.themes}
									label={__('Learn about block themes', 'admin-redesign-exploration')}
								/>
							</>
						)}
					</ul>
				</>
			) : (
				<AdoptedMarkup selector="#welcome-panel" className="admin-redesign-dashboard-welcome__legacy" />
			)}
		</section>
	);
};

export default WelcomePanel;
