/**
 * A plugin in the directory, as a card: what it is, who made it, how widely it is used and how
 * recently it was looked after, with the one action that applies beside its name.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { humanTimeDiff } from '@wordpress/date';
import { Icon, starFilled } from '@wordpress/icons';
import { Skeleton } from '@wordpress/ui';

import MediaTile from '../../admin-shared/media-tile';
import { formatNumber } from '../../admin-shared/format-number';
import PluginAction from './plugin-action';

/**
 * A rating out of five, with how many people gave one.
 *
 * @param {object} props            Component props.
 * @param {number} props.rating     The directory's rating, 0–100.
 * @param {number} props.numRatings How many ratings.
 * @returns {object} The rating.
 */
export const Rating = ({ rating, numRatings }) => {
	if (!numRatings) {
		return <span>{__('No ratings yet', 'admin-redesign-exploration')}</span>;
	}

	const outOfFive = (rating / 20).toFixed(1);

	return (
		<span
			className="admin-redesign-plugin-install__rating"
			aria-label={sprintf(
				/* translators: 1: rating out of five, 2: number of ratings. */
				_n('Rated %1$s out of 5 by %2$s person', 'Rated %1$s out of 5 by %2$s people', numRatings, 'admin-redesign-exploration'),
				outOfFive,
				formatNumber(numRatings),
			)}
		>
			<Icon icon={starFilled} size={16} />
			<span aria-hidden="true">
				<strong>{outOfFive}</strong> ({formatNumber(numRatings)})
			</span>
		</span>
	);
};

/**
 * When a plugin was last updated, in words.
 *
 * @param {object} props      Component props.
 * @param {string} props.date ISO 8601 date.
 * @returns {object|null} The time.
 */
const Updated = ({ date }) =>
	date ? (
		<time dateTime={date}>
			{sprintf(
				/* translators: %s: how long ago, e.g. "3 days ago". */
				__('Updated %s', 'admin-redesign-exploration'),
				humanTimeDiff(date),
			)}
		</time>
	) : null;

/**
 * What to know before acting on a plugin, if anything: it cannot run here, it needs other plugins
 * first, a newer version is waiting, or nobody has tested it with this version of WordPress.
 *
 * @param {object} props      Component props.
 * @param {object} props.item The plugin.
 * @returns {object|null} A line of text.
 */
export const Caveat = ({ item }) => {
	if (item.blocked) {
		return <p className="admin-redesign-plugin-install__caveat is-blocking">{item.blocked}</p>;
	}

	if (item.state === 'update' && item.newVersion) {
		return (
			<p className="admin-redesign-plugin-install__caveat">
				{sprintf(
					/* translators: %s: version number. */
					__('Version %s is available.', 'admin-redesign-exploration'),
					item.newVersion,
				)}
			</p>
		);
	}

	if (!item.isTested && item.state !== 'active') {
		return (
			<p className="admin-redesign-plugin-install__caveat">
				{__('Untested with your version of WordPress.', 'admin-redesign-exploration')}
			</p>
		);
	}

	return null;
};

/**
 * @param {object}   props        Component props.
 * @param {object}   props.item   The plugin, as it stands now.
 * @param {string}   [props.busy] The request in flight for it.
 * @param {Function} props.onAct  `( item, kind )`.
 * @param {Function} props.onOpen Open the plugin's details.
 * @returns {object} The card.
 */
const PluginCard = ({ item, busy, onAct, onOpen }) => (
	<li className="admin-redesign-plugin-install__card">
		<div className="admin-redesign-plugin-install__card-top">
			<div className="admin-redesign-plugin-install__icon">
				<MediaTile src={item.icon} name={item.name} />
			</div>
			<div className="admin-redesign-plugin-install__heading">
				<h2 className="admin-redesign-plugin-install__name">
					{/* The whole card opens the details; the name is what says so to a keyboard and a screen reader. */}
					<button type="button" onClick={() => onOpen(item.slug)}>
						{item.name}
					</button>
				</h2>
				{!!item.author && (
					<p className="admin-redesign-plugin-install__author">
						{sprintf(
							/* translators: %s: plugin author. */
							__('By %s', 'admin-redesign-exploration'),
							item.author,
						)}
					</p>
				)}
			</div>
			<PluginAction item={item} busy={busy} onAct={onAct} />
		</div>
		<p className="admin-redesign-plugin-install__description">{item.description}</p>
		<Caveat item={item} />
		<div className="admin-redesign-plugin-install__meta">
			<Rating rating={item.rating} numRatings={item.numRatings} />
			<span>
				{sprintf(
					/* translators: %s: number of installations, e.g. "5+ Million". */
					__('%s installs', 'admin-redesign-exploration'),
					item.activeInstalls,
				)}
			</span>
			<Updated date={item.lastUpdated} />
		</div>
	</li>
);

/** A card's outline while its list is on the way. */
export const PluginCardSkeleton = () => (
	<li className="admin-redesign-plugin-install__card is-skeleton" aria-hidden="true">
		<div className="admin-redesign-plugin-install__card-top">
			<Skeleton className="admin-redesign-plugin-install__icon" />
			<div className="admin-redesign-plugin-install__heading">
				<Skeleton style={{ blockSize: 16, inlineSize: '70%' }} />
				<Skeleton style={{ blockSize: 12, inlineSize: '40%', marginBlockStart: 8 }} />
			</div>
		</div>
		<Skeleton style={{ blockSize: 12 }} />
		<Skeleton style={{ blockSize: 12, inlineSize: '85%' }} />
		<Skeleton style={{ blockSize: 12, inlineSize: '55%', marginBlockStart: 'auto' }} />
	</li>
);

export default PluginCard;
