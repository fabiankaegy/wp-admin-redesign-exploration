/**
 * A theme in the directory, as a card: its screenshot first, because that is what a theme is
 * chosen by, then its name and author with the one action that applies.
 */

import { __, sprintf } from '@wordpress/i18n';
import { Skeleton } from '@wordpress/ui';

import MediaTile from '../../admin-shared/media-tile';
import ThemeAction from './theme-action';

/**
 * @param {object}   props        Component props.
 * @param {object}   props.item   The theme, as it stands now.
 * @param {string}   [props.busy] The request in flight for it.
 * @param {Function} props.onAct  `( item, kind )`.
 * @param {Function} props.onOpen Open the theme's details.
 * @returns {object} The card.
 */
const ThemeCard = ({ item, busy, onAct, onOpen }) => (
	<li className="admin-redesign-theme-install__card" data-state={item.state}>
		<div className="admin-redesign-theme-install__screenshot">
			<MediaTile src={item.screenshot} name={item.name} />
			{item.state === 'installed' && (
				<span className="admin-redesign-theme-install__badge">{__('Installed', 'admin-redesign-exploration')}</span>
			)}
		</div>
		<div className="admin-redesign-theme-install__card-body">
			<div className="admin-redesign-theme-install__heading">
				<h2 className="admin-redesign-theme-install__name">
					{/* The whole card opens the details; the name is what says so to a keyboard and a screen reader. */}
					<button type="button" onClick={() => onOpen(item.slug)}>
						{item.name}
					</button>
				</h2>
				{!!item.author && (
					<p className="admin-redesign-theme-install__author">
						{sprintf(
							/* translators: %s: theme author. */
							__('By %s', 'admin-redesign-exploration'),
							item.author,
						)}
					</p>
				)}
			</div>
			<ThemeAction item={item} busy={busy} onAct={onAct} />
		</div>
		{!!item.blocked && <p className="admin-redesign-directory__caveat is-blocking">{item.blocked}</p>}
	</li>
);

/** A card's outline while its list is on the way. */
export const ThemeCardSkeleton = () => (
	<li className="admin-redesign-theme-install__card is-skeleton" aria-hidden="true">
		<Skeleton className="admin-redesign-theme-install__screenshot" />
		<div className="admin-redesign-theme-install__card-body">
			<div className="admin-redesign-theme-install__heading">
				<Skeleton style={{ blockSize: 16, inlineSize: '60%' }} />
				<Skeleton style={{ blockSize: 12, inlineSize: '35%', marginBlockStart: 8 }} />
			</div>
		</div>
	</li>
);

export default ThemeCard;
