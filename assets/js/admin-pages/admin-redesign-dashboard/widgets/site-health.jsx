/**
 * Site Health Status, rewritten: the score of the last full run, the same ring the Site Health
 * screen draws, and what is left to do.
 */

import { createInterpolateElement } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { CONFIG } from '../shared';

/** Core's score: recommended items count half, critical ones one and a half. */
const scoreOf = ({ good, recommended, critical }) => {
	const total = good + recommended + critical * 1.5;

	if (!total) {
		return null;
	}

	return Math.min(100, Math.max(0, 100 - Math.ceil(((recommended * 0.5 + critical * 1.5) / total) * 100)));
};

const RADIUS = 34;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const SiteHealthWidget = () => {
	const { counts, url } = CONFIG.siteHealth ?? {};

	if (!counts) {
		return (
			<p className="admin-redesign-dashboard-health__text">
				{createInterpolateElement(
					__(
						'Site health checks will automatically run periodically to gather information about your site. You can also <a>visit the Site Health screen</a> to gather information about your site now.',
						'admin-redesign-exploration',
					),
					{ a: <a href={url} /> },
				)}
			</p>
		);
	}

	const score = scoreOf(counts);
	const issues = counts.critical + counts.recommended;
	const isGood = counts.critical === 0 && issues < 5;

	let text;
	if (issues <= 0) {
		text = __('Great job! Your site currently passes all site health checks.', 'admin-redesign-exploration');
	} else if (counts.critical > 0) {
		text = _n(
			'Your site has a critical issue that should be addressed as soon as possible to improve its performance and security.',
			'Your site has critical issues that should be addressed as soon as possible to improve its performance and security.',
			counts.critical,
			'admin-redesign-exploration',
		);
	} else {
		text = _n(
			'Your site’s health is looking good, but there is still one thing you can do to improve its performance and security.',
			'Your site’s health is looking good, but there are still some things you can do to improve its performance and security.',
			counts.recommended,
			'admin-redesign-exploration',
		);
	}

	return (
		<div className={`admin-redesign-dashboard-health ${isGood ? 'is-good' : 'is-improvable'}`}>
			<div className="admin-redesign-dashboard-health__score">
				<svg className="admin-redesign-dashboard-health__ring" viewBox="0 0 80 80" aria-hidden="true">
					<circle className="admin-redesign-dashboard-health__track" cx="40" cy="40" r={RADIUS} />
					<circle
						className="admin-redesign-dashboard-health__bar"
						cx="40"
						cy="40"
						r={RADIUS}
						strokeDasharray={CIRCUMFERENCE}
						strokeDashoffset={CIRCUMFERENCE * (1 - (score ?? 0) / 100)}
					/>
				</svg>
				<span className="admin-redesign-dashboard-health__label">
					{isGood ? __('Good', 'admin-redesign-exploration') : __('Should be improved', 'admin-redesign-exploration')}
				</span>
			</div>
			<div className="admin-redesign-dashboard-health__details">
				<p className="admin-redesign-dashboard-health__text">{text}</p>
				{issues > 0 && (
					<p className="admin-redesign-dashboard-health__text">
						<a href={url}>
							{sprintf(
								/* translators: %d: number of items. */
								_n('Take a look at the %d item on the Site Health screen.', 'Take a look at the %d items on the Site Health screen.', issues, 'admin-redesign-exploration'),
								issues,
							)}
						</a>
					</p>
				)}
			</div>
		</div>
	);
};

export default SiteHealthWidget;
