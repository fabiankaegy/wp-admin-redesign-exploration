/**
 * WordPress Events and News, rewritten.
 *
 * Events come from core's own `get-community-events` action: the cached response is in the
 * payload, and the browser asks for a fresh one when there is none or the location changes.
 * The news is the two feeds core's widget reads, as items, from `GET dashboard-news`.
 */

import { useEffect, useState } from '@wordpress/element';
import { Button, Spinner, TextControl } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { dateI18n } from '@wordpress/date';
import apiFetch from '@wordpress/api-fetch';

import { CONFIG, Empty, list, postAjax } from '../shared';

const timezone = () => {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
	} catch {
		return '';
	}
};

const fetchEvents = async (location = '') => {
	const response = await postAjax({
		action: 'get-community-events',
		_wpnonce: CONFIG.events?.nonce ?? '',
		timezone: timezone(),
		...(location ? { location } : {}),
	});
	const json = await response.json();

	if (!json?.success) {
		throw new Error(json?.data?.error || __('An error occurred. Please try again.', 'admin-redesign-exploration'));
	}

	return json.data;
};

const eventDate = (event) => {
	const start = new Date(event.start_unix_timestamp * 1000);
	const end = event.end_unix_timestamp ? new Date(event.end_unix_timestamp * 1000) : null;

	if (event.type === 'wordcamp' && end && dateI18n('Y-m-d', start) !== dateI18n('Y-m-d', end)) {
		return `${dateI18n('M j', start)} – ${dateI18n('M j, Y', end)}`;
	}

	return dateI18n('D, M j · g:i a', start);
};

const Events = () => {
	const [data, setData] = useState(CONFIG.events?.cache || null);
	const [error, setError] = useState('');
	const [isLoading, setIsLoading] = useState(!CONFIG.events?.cache);
	const [isEditing, setIsEditing] = useState(false);
	const [query, setQuery] = useState('');

	useEffect(() => {
		if (CONFIG.events?.cache) {
			return;
		}
		fetchEvents()
			.then(setData)
			.catch((e) => setError(e.message))
			.finally(() => setIsLoading(false));
	}, []);

	const search = async (event) => {
		event.preventDefault();
		if (!query.trim()) {
			return;
		}
		setIsLoading(true);
		setError('');
		try {
			setData(await fetchEvents(query.trim()));
			setIsEditing(false);
			setQuery('');
		} catch (e) {
			setError(e.message);
		} finally {
			setIsLoading(false);
		}
	};

	const city = data?.location?.description;
	const events = list(data?.events).slice(0, 3);

	return (
		<div className="admin-redesign-dashboard-events">
			<div className="admin-redesign-dashboard-events__location">
				<p>
					{city
						? sprintf(
								/* translators: %s: city name. */
								__('Attend an upcoming event near %s.', 'admin-redesign-exploration'),
								city,
							)
						: __('Enter your closest city to find nearby events.', 'admin-redesign-exploration')}
				</p>
				{!isEditing && (
					<Button size="small" variant="tertiary" onClick={() => setIsEditing(true)}>
						{city ? __('Change location', 'admin-redesign-exploration') : __('Select location', 'admin-redesign-exploration')}
					</Button>
				)}
			</div>

			{isEditing && (
				<form className="admin-redesign-dashboard-events__form" onSubmit={search}>
					<TextControl
						__next40pxDefaultSize
						label={__('City', 'admin-redesign-exploration')}
						placeholder={__('Cincinnati', 'admin-redesign-exploration')}
						value={query}
						onChange={setQuery}
					/>
					<Button type="submit" variant="secondary" __next40pxDefaultSize isBusy={isLoading} disabled={isLoading}>
						{__('Submit', 'admin-redesign-exploration')}
					</Button>
					<Button variant="tertiary" __next40pxDefaultSize onClick={() => setIsEditing(false)}>
						{__('Cancel', 'admin-redesign-exploration')}
					</Button>
				</form>
			)}

			{!!error && <p className="admin-redesign-dashboard-events__error" role="alert">{error}</p>}

			{isLoading && !isEditing && <Spinner />}

			{!isLoading && data && events.length === 0 && (
				<Empty>{__('There are no events scheduled near you at the moment.', 'admin-redesign-exploration')}</Empty>
			)}

			{events.length > 0 && (
				<ul className="admin-redesign-dashboard-rows">
					{events.map((event) => (
						<li key={event.url} className="admin-redesign-dashboard-event">
							<div>
								<a className="admin-redesign-dashboard-row__title" href={event.url} target="_blank" rel="noreferrer">
									{event.title}
								</a>
								<p className="admin-redesign-dashboard-row__meta">{event.location?.location}</p>
							</div>
							<span className="admin-redesign-dashboard-event__date">{eventDate(event)}</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
};

const News = () => {
	const [items, setItems] = useState(null);

	useEffect(() => {
		apiFetch({ path: CONFIG.newsPath })
			.then((response) => setItems(list(response)))
			.catch(() => setItems([]));
	}, []);

	if (items === null) {
		return <Spinner />;
	}

	if (!items.length) {
		return <Empty>{__('The news could not be loaded.', 'admin-redesign-exploration')}</Empty>;
	}

	return (
		<ul className="admin-redesign-dashboard-news">
			{items.map((item) => (
				<li key={item.url} className={`is-${item.type}`}>
					<a href={item.url} target="_blank" rel="noreferrer">
						{item.title}
					</a>
				</li>
			))}
		</ul>
	);
};

const EventsNewsWidget = () => (
	<div className="admin-redesign-dashboard-events-news">
		<Events />
		<div>
			<h3 className="admin-redesign-dashboard-subheading">{__('News', 'admin-redesign-exploration')}</h3>
			<News />
		</div>
		<p className="admin-redesign-dashboard-links">
			<a href="https://make.wordpress.org/community/meetups-landing-page" target="_blank" rel="noreferrer">
				{__('Meetups', 'admin-redesign-exploration')}
			</a>
			<a href="https://central.wordcamp.org/schedule/" target="_blank" rel="noreferrer">
				{__('WordCamps', 'admin-redesign-exploration')}
			</a>
			<a href={__('https://wordpress.org/news/', 'admin-redesign-exploration')} target="_blank" rel="noreferrer">
				{__('News', 'admin-redesign-exploration')}
			</a>
		</p>
	</div>
);

export default EventsNewsWidget;
