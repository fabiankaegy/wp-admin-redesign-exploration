/**
 * Tools → Site Health — content module.
 *
 * Status: core's tests, run the way core's own script runs them (see `SiteHealthScreen`), grouped
 * into critical issues, recommended improvements and passed tests, with a score. Info: what
 * `WP_Debug_Data` reports, in sections, with core's copy-to-clipboard text.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { RawHTML, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { Button, SearchControl, Spinner } from '@wordpress/components';
import { useCopyToClipboard } from '@wordpress/compose';
import { Badge } from '@wordpress/ui';
import { chevronDown, chevronUp } from '@wordpress/icons';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';
import { speak } from '@wordpress/a11y';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import { ClassicViewLink, list } from '../../admin-shared/core-settings';
import useNotices from '../../admin-shared/use-notices';
import './admin.css';

const CONFIG = window.adminRedesignSiteHealth ?? {};

const STATUSES = ['critical', 'recommended', 'good'];

/** Core's badge colors, as the design system's intents. Blue is core's default, so it stays quiet. */
const BADGE_INTENTS = { blue: 'none', green: 'stable', red: 'high', orange: 'medium', purple: 'informational', gray: 'draft' };

/** A plugin's JavaScript can change a result, as it can on the classic screen. */
const filterResult = (result) => window.wp?.hooks?.applyFilters?.('site_status_test_result', result) ?? result;

/** What core's script accepts as a result. */
const isResult = (result) =>
	!!result &&
	typeof result === 'object' &&
	typeof result.test === 'string' &&
	typeof result.label === 'string' &&
	typeof result.description === 'string';

/**
 * Run one asynchronous test against the endpoint it names.
 *
 * @param {object} test `{ test, hasRest, headers }`.
 * @returns {Promise<object>} The result.
 */
const runAsyncTest = async (test) => {
	if (test.hasRest) {
		return apiFetch({ url: addQueryArgs(test.test, { _locale: 'user' }), headers: test.headers });
	}

	const response = await fetch(CONFIG.ajaxUrl, {
		method: 'POST',
		credentials: 'same-origin',
		body: new URLSearchParams({
			// Core's own script replaces the first underscore only.
			action: `health-check-${test.test.replace('_', '-')}`,
			_wpnonce: CONFIG.nonces?.status ?? '',
		}),
	});
	const json = await response.json();

	return json?.data;
};

/** The result core shows for a test that could not run. */
const unavailable = (test, message) => ({
	test: `unavailable-${test.test}`,
	status: 'recommended',
	label: __('A test is unavailable', 'admin-redesign-exploration'),
	badge: { color: 'red', label: __('Unavailable', 'admin-redesign-exploration') },
	description: `<p>${test.label || test.test}</p><p>${message || __('No details available', 'admin-redesign-exploration')}</p>`,
	actions: '',
});

/** Core's score: recommended items count half, critical ones one and a half. */
const scoreOf = ({ good, recommended, critical }) => {
	const total = good + recommended + critical * 1.5;

	if (!total) {
		return null;
	}

	const failed = recommended * 0.5 + critical * 1.5;

	return Math.min(100, Math.max(0, 100 - Math.ceil((failed / total) * 100)));
};

/** Store the counts as core does, and update the menu bubble. */
const storeCounts = (counts) => {
	const body = new URLSearchParams({
		action: 'health-check-site-status-result',
		_wpnonce: CONFIG.nonces?.result ?? '',
	});
	STATUSES.forEach((status) => body.append(`counts[${status}]`, String(counts[status])));
	fetch(CONFIG.ajaxUrl, { method: 'POST', credentials: 'same-origin', body }).catch(() => {});

	const bubble = document.querySelector('#adminmenu .site-health-counter');
	if (bubble) {
		const count = bubble.querySelector('.count');
		if (count) {
			count.textContent = String(counts.critical);
		}
		bubble.classList.toggle('count-0', !counts.critical);
	}
};

/**
 * Run the tests: the direct ones are already done, the async ones go one at a time.
 *
 * @returns {{ results: object[], pending: number }} Results so far, and how many tests are left.
 */
const useTests = () => {
	const status = CONFIG.status ?? {};
	const asyncTests = list(status.async);
	const [results, setResults] = useState(() => list(status.direct).map(filterResult).filter(isResult));
	const [pending, setPending] = useState(asyncTests.length);
	const started = useRef(false);

	useEffect(() => {
		if (started.current) {
			return;
		}
		started.current = true;

		(async () => {
			for (const test of asyncTests) {
				let result;

				try {
					result = await runAsyncTest(test);
				} catch (error) {
					result = unavailable(test, error?.message);
				}

				result = filterResult(result);

				if (isResult(result)) {
					setResults((current) => [...current, result]);
				}

				setPending((current) => current - 1);
			}
		})();
	}, []); // eslint-disable-line react-hooks/exhaustive-deps -- runs once.

	return { results, pending };
};

const ScoreRing = ({ score }) => {
	const radius = 34;
	const circumference = 2 * Math.PI * radius;

	return (
		<svg className="admin-redesign-site-health__ring" viewBox="0 0 80 80" aria-hidden="true">
			<circle className="admin-redesign-site-health__ring-track" r={radius} cx="40" cy="40" />
			<circle
				className="admin-redesign-site-health__ring-bar"
				r={radius}
				cx="40"
				cy="40"
				strokeDasharray={circumference}
				strokeDashoffset={score === null ? circumference : ((100 - score) / 100) * circumference}
			/>
		</svg>
	);
};

const Summary = ({ counts, pending, total }) => {
	const isDone = pending === 0;
	const score = isDone ? scoreOf(counts) : null;
	const isGood = score !== null && score >= 80 && counts.critical === 0;

	let label = __('Results are still loading…', 'admin-redesign-exploration');
	if (isDone) {
		label = isGood ? __('Good', 'admin-redesign-exploration') : __('Should be improved', 'admin-redesign-exploration');
	}

	let detail = sprintf(
		/* translators: 1: tests finished, 2: all tests. */
		__('%1$d of %2$d checks done.', 'admin-redesign-exploration'),
		total - pending,
		total,
	);
	if (isDone) {
		detail =
			score === 100
				? __('Great job! Everything is running smoothly here.', 'admin-redesign-exploration')
				: __('The site health check shows information about your WordPress configuration and items that may need your attention.', 'admin-redesign-exploration');
	}

	return (
		<div
			className={`admin-redesign-site-health__summary is-${isDone ? (isGood ? 'good' : 'improvable') : 'loading'}`}
		>
			<div className="admin-redesign-site-health__score">
				<ScoreRing score={score} />
				{isDone ? (
					<span className="admin-redesign-site-health__score-value">{score ?? '–'}</span>
				) : (
					<Spinner className="admin-redesign-site-health__score-spinner" />
				)}
			</div>
			<div className="admin-redesign-site-health__summary-text">
				<p className="admin-redesign-site-health__summary-label" aria-live="polite">
					{label}
				</p>
				<p className="admin-redesign-site-health__summary-detail">{detail}</p>
				<ul className="admin-redesign-site-health__counts">
					<li className="is-critical">
						{sprintf(
							/* translators: %d: number of critical issues. */
							_n('%d critical issue', '%d critical issues', counts.critical, 'admin-redesign-exploration'),
							counts.critical,
						)}
					</li>
					<li className="is-recommended">
						{sprintf(
							/* translators: %d: number of recommended improvements. */
							_n('%d recommended improvement', '%d recommended improvements', counts.recommended, 'admin-redesign-exploration'),
							counts.recommended,
						)}
					</li>
					<li className="is-good">
						{sprintf(
							/* translators: %d: number of passed tests. */
							_n('%d passed test', '%d passed tests', counts.good, 'admin-redesign-exploration'),
							counts.good,
						)}
					</li>
				</ul>
			</div>
		</div>
	);
};

/**
 * One row that opens to show what it holds.
 *
 * @param {object} props          Component props.
 * @param {string} props.id       Unique id, for the panel.
 * @param {object} props.title    What the row is.
 * @param {object} [props.meta]   Trailing content in the row (a badge, a count).
 * @param {string} [props.status] `critical`, `recommended` or `good`: draws a marker.
 * @param {boolean} [props.open]  Controlled open state.
 * @param {Function} [props.onToggle] Controlled toggle.
 * @param {object} props.children The panel.
 * @returns {object} The row.
 */
const Disclosure = ({ id, title, meta, status, open, onToggle, children }) => {
	const [ownOpen, setOwnOpen] = useState(false);
	const isOpen = open ?? ownOpen;
	const toggle = onToggle ?? (() => setOwnOpen((value) => !value));
	const panelId = `admin-redesign-site-health-${id}`;

	return (
		<li className={`admin-redesign-site-health__item${isOpen ? ' is-open' : ''}`}>
			<button
				type="button"
				className="admin-redesign-site-health__trigger"
				aria-expanded={isOpen}
				aria-controls={panelId}
				onClick={toggle}
			>
				{status && <span className={`admin-redesign-site-health__marker is-${status}`} aria-hidden="true" />}
				<span className="admin-redesign-site-health__item-title">{title}</span>
				{meta}
				<span className="admin-redesign-site-health__chevron" aria-hidden="true">
					{isOpen ? chevronUp : chevronDown}
				</span>
			</button>
			<div id={panelId} className="admin-redesign-site-health__panel" hidden={!isOpen}>
				{isOpen && children}
			</div>
		</li>
	);
};

const IssueGroup = ({ status, title, description, results }) => (
	<section className="admin-redesign-site-health__group" aria-labelledby={`site-health-${status}`}>
		<h2 id={`site-health-${status}`} className="admin-redesign-site-health__group-title">
			{title}
		</h2>
		{description && <p className="admin-redesign-site-health__group-description">{description}</p>}
		<ul className="admin-redesign-site-health__list">
			{results.map((result) => (
				<Disclosure
					key={result.test}
					id={`test-${result.test}`}
					status={status}
					title={result.label}
					meta={
						result.badge?.label ? (
							<Badge intent={BADGE_INTENTS[result.badge.color] ?? 'none'}>{String(result.badge.label)}</Badge>
						) : null
					}
				>
					<RawHTML className="admin-redesign-site-health__description">{result.description}</RawHTML>
					{!!result.actions && <RawHTML className="admin-redesign-site-health__actions">{result.actions}</RawHTML>}
				</Disclosure>
			))}
		</ul>
	</section>
);

const StatusTab = () => {
	const { results, pending } = useTests();
	const [showPassed, setShowPassed] = useState(false);
	const total = list(CONFIG.status?.direct).length + list(CONFIG.status?.async).length;

	const byStatus = useMemo(() => {
		const groups = { critical: [], recommended: [], good: [] };
		results.forEach((result) => (groups[result.status] ?? groups.recommended).push(result));
		return groups;
	}, [results]);

	const counts = {
		critical: byStatus.critical.length,
		recommended: byStatus.recommended.length,
		good: byStatus.good.length,
	};

	const stored = useRef(false);
	useEffect(() => {
		if (pending > 0 || stored.current) {
			return;
		}
		stored.current = true;
		storeCounts(counts);

		const score = scoreOf(counts);
		speak(
			score !== null && score >= 80 && counts.critical === 0
				? __('All site health tests have finished running. Your site is looking good.', 'admin-redesign-exploration')
				: __('All site health tests have finished running. There are items that should be addressed.', 'admin-redesign-exploration'),
		);
	}, [pending]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the last test is in.

	return (
		<>
			<Summary counts={counts} pending={pending} total={total} />

			{counts.critical > 0 && (
				<IssueGroup
					status="critical"
					title={sprintf(
						/* translators: %d: number of critical issues. */
						_n('%d critical issue', '%d critical issues', counts.critical, 'admin-redesign-exploration'),
						counts.critical,
					)}
					description={__('Critical issues are items that may have a high impact on your site’s performance or security. Resolving these issues should be prioritized.', 'admin-redesign-exploration')}
					results={byStatus.critical}
				/>
			)}

			{counts.recommended > 0 && (
				<IssueGroup
					status="recommended"
					title={sprintf(
						/* translators: %d: number of recommended improvements. */
						_n('%d recommended improvement', '%d recommended improvements', counts.recommended, 'admin-redesign-exploration'),
						counts.recommended,
					)}
					description={__('Recommended items are considered beneficial to your site, although not as important to prioritize as a critical issue. They may include improvements in areas such as security, performance, and user experience.', 'admin-redesign-exploration')}
					results={byStatus.recommended}
				/>
			)}

			{counts.good > 0 && (
				<div className="admin-redesign-site-health__passed">
					<Button
						variant="secondary"
						aria-expanded={showPassed}
						icon={showPassed ? chevronUp : chevronDown}
						iconPosition="right"
						onClick={() => setShowPassed((value) => !value)}
					>
						{sprintf(
							/* translators: %d: number of passed tests. */
							_n('%d passed test', '%d passed tests', counts.good, 'admin-redesign-exploration'),
							counts.good,
						)}
					</Button>
					{showPassed && (
						<IssueGroup
							status="good"
							title={sprintf(
								/* translators: %d: number of items with no issues. */
								_n('%d item with no issues detected', '%d items with no issues detected', counts.good, 'admin-redesign-exploration'),
								counts.good,
							)}
							results={byStatus.good}
						/>
					)}
				</div>
			)}
		</>
	);
};

/** A field's value as text, the way the classic table prints it. */
const valueText = (value) =>
	typeof value === 'object' && value !== null
		? Object.entries(value)
				.map(([name, item]) => `${name}: ${item}`)
				.join('\n')
		: String(value);

const InfoValue = ({ field, sizes }) => {
	if (field.isSize) {
		const size = sizes?.[field.id];
		return size ? size.size : <Spinner />;
	}

	if (typeof field.value === 'object' && field.value !== null) {
		return (
			<ul className="admin-redesign-site-health__value-list">
				{Object.entries(field.value).map(([name, item]) => (
					<li key={name}>
						{name}: {item}
					</li>
				))}
			</ul>
		);
	}

	return field.value;
};

const CopyButton = ({ text }) => {
	const { notifySuccess } = useNotices();
	const ref = useCopyToClipboard(text, () => {
		notifySuccess(__('Site information has been copied to your clipboard.', 'admin-redesign-exploration'));
	});

	return (
		<Button variant="secondary" ref={ref}>
			{__('Copy site info', 'admin-redesign-exploration')}
		</Button>
	);
};

/** Directory sizes, which core works out after the page has loaded. */
const useDirectorySizes = (enabled) => {
	const [sizes, setSizes] = useState(null);

	useEffect(() => {
		if (!enabled) {
			return;
		}

		apiFetch({ path: '/wp-site-health/v1/directory-sizes' })
			.then((response) => setSizes(response || {}))
			.catch(() => setSizes({}));
	}, [enabled]);

	return sizes;
};

const InfoTab = ({ sizes }) => {
	const sections = list(CONFIG.info?.sections);
	const [search, setSearch] = useState('');
	const [open, setOpen] = useState(() => new Set());
	const needle = search.trim().toLowerCase();

	const visible = useMemo(() => {
		if (!needle) {
			return sections;
		}

		return sections
			.map((section) => {
				if (section.label.toLowerCase().includes(needle)) {
					return section;
				}

				const fields = section.fields.filter(
					(field) =>
						field.label.toLowerCase().includes(needle) || valueText(field.value).toLowerCase().includes(needle),
				);

				return fields.length ? { ...section, fields } : null;
			})
			.filter(Boolean);
	}, [sections, needle]);

	const toggle = (id) =>
		setOpen((current) => {
			const next = new Set(current);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});

	return (
		<>
			<p className="admin-redesign-site-health__intro">
				{__('Every detail about how this site is set up, for when you ask for support. Copy it all with “Copy site info” and paste it where you need it.', 'admin-redesign-exploration')}
			</p>
			<SearchControl
				__nextHasNoMarginBottom
				className="admin-redesign-site-health__search"
				label={__('Search site info', 'admin-redesign-exploration')}
				placeholder={__('Search site info', 'admin-redesign-exploration')}
				value={search}
				onChange={setSearch}
			/>
			{visible.length ? (
				<ul className="admin-redesign-site-health__list">
					{visible.map((section) => (
						<Disclosure
							key={section.id}
							id={`info-${section.id}`}
							title={section.label}
							open={!!needle || open.has(section.id)}
							onToggle={() => toggle(section.id)}
							meta={
								section.showCount ? (
									<span className="admin-redesign-site-health__count">{section.fields.length}</span>
								) : null
							}
						>
							{!!section.description && (
								<RawHTML className="admin-redesign-site-health__description">{`<p>${section.description}</p>`}</RawHTML>
							)}
							<table className="admin-redesign-site-health__table">
								<tbody>
									{section.fields.map((field) => (
										<tr key={field.id}>
											<th scope="row">{field.label}</th>
											<td>
												<InfoValue field={field} sizes={sizes} />
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</Disclosure>
					))}
				</ul>
			) : (
				<p className="admin-redesign-site-health__intro">{__('Nothing in the site info matches.', 'admin-redesign-exploration')}</p>
			)}
		</>
	);
};

const TabsNav = () => (
	<ul className="admin-redesign-views-nav">
		{list(CONFIG.tabs).map((tab) => (
			<li key={tab.id}>
				<a
					className="admin-redesign-views-nav__item"
					href={tab.url}
					aria-current={tab.id === CONFIG.tab ? 'page' : undefined}
				>
					{tab.label}
				</a>
			</li>
		))}
	</ul>
);

const SiteHealthStage = () => {
	const { notifySuccess, notifyError } = useNotices();
	const isInfo = CONFIG.tab === 'debug';
	const sizes = useDirectorySizes(isInfo);

	// The copy text says "loading..." for the sizes until they are in, as core's does.
	const copyText = useMemo(() => {
		let text = CONFIG.info?.copyText ?? '';
		Object.entries(sizes ?? {}).forEach(([name, value]) => {
			const size = value?.debug || value?.size;
			if (size) {
				text = text.replace(`${name}: loading...`, `${name}: ${size}`);
			}
		});
		return text;
	}, [sizes]);

	const announced = useRef(false);
	useEffect(() => {
		if (announced.current || !CONFIG.message) {
			return;
		}
		announced.current = true;
		(CONFIG.message.type === 'error' ? notifyError : notifySuccess)(CONFIG.message.text);
	}, [notifySuccess, notifyError]);

	return (
		<AdminPageLayout
			title={CONFIG.title || __('Site Health', 'admin-redesign-exploration')}
			navigation={<TabsNav />}
			actions={
				<>
					{isInfo && <CopyButton text={copyText} />}
					<ClassicViewLink url={CONFIG.classicUrl} />
				</>
			}
		>
			<div className="admin-redesign-site-health">{isInfo ? <InfoTab sizes={sizes} /> : <StatusTab />}</div>
		</AdminPageLayout>
	);
};

export const stage = withColorScheme(SiteHealthStage);
