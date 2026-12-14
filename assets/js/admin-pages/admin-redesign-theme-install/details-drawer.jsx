/**
 * A theme's details, in a drawer over the list it was opened from.
 *
 * What core's "Details & Preview" overlay says: the screenshot, the description, the facts
 * (version, rating, requirements) and the features the theme is tagged with. The card it was
 * opened from fills the drawer at once; the rest arrives from `…/theme-directory/<slug>`.
 *
 * Core's overlay also frames the directory's demo of the theme. Here that is a link: the demo is
 * a whole site, and a drawer is too narrow to show one.
 */

import { __, sprintf } from '@wordpress/i18n';
import { humanTimeDiff } from '@wordpress/date';
import { Button } from '@wordpress/components';
import { external } from '@wordpress/icons';
import { Drawer, Skeleton } from '@wordpress/ui';

import RecordDrawer from '../../admin-shared/record-drawer';
import MediaTile from '../../admin-shared/media-tile';
import useDirectory from '../../admin-shared/directory/use-directory';
import Rating from '../../admin-shared/directory/rating';
import { CONFIG } from './config';
import ThemeAction from './theme-action';

/**
 * @param {object} props          Component props.
 * @param {string} props.label    What the fact is.
 * @param {object} props.children The fact.
 * @returns {object|null} A row of the facts list.
 */
const Fact = ({ label, children }) =>
	children ? (
		<div className="admin-redesign-directory-details__fact">
			<dt>{label}</dt>
			<dd>{children}</dd>
		</div>
	) : null;

/**
 * The drawer's inside, for one theme.
 *
 * @param {object}   props             Component props.
 * @param {string}   props.slug        Directory slug.
 * @param {object}   [props.preview]   The card the drawer was opened from, when there was one.
 * @param {Function} props.resolve     The theme as it stands now.
 * @param {object}   props.busy        Requests in flight, by slug.
 * @param {Function} props.onAct       `( item, kind )`.
 * @param {Function} props.onSearchTag Search the directory for a tag.
 * @returns {object} Header, content and footer.
 */
const Details = ({ slug, preview, resolve, busy, onAct, onSearchTag }) => {
	const { data, error, isLoading, reload } = useDirectory(`${CONFIG.directoryPath}/${encodeURIComponent(slug)}`);
	const item = resolve(data ?? preview);
	const tags = Object.entries(data?.tags ?? {});

	return (
		<>
			<Drawer.Header>
				<Drawer.Title>{item?.name ?? __('Theme details', 'admin-redesign-exploration')}</Drawer.Title>
				<Drawer.CloseIconButton />
			</Drawer.Header>
			<Drawer.Content>
				<div className="admin-redesign-directory-details__content">
					{!!item && (
						<div className="admin-redesign-theme-details__screenshot">
							<MediaTile src={item.screenshot} name={item.name} />
						</div>
					)}

					{!!item?.author && (
						<p className="admin-redesign-theme-details__author">
							{sprintf(
								/* translators: %s: theme author. */
								__('By %s', 'admin-redesign-exploration'),
								item.author,
							)}
						</p>
					)}

					{!!item?.blocked && <p className="admin-redesign-directory__caveat is-blocking">{item.blocked}</p>}

					{!!item && (
						<dl className="admin-redesign-directory-details__facts">
							<Fact label={__('Version', 'admin-redesign-exploration')}>{item.version}</Fact>
							<Fact label={__('Last updated', 'admin-redesign-exploration')}>
								{!!item.lastUpdated && <time dateTime={item.lastUpdated}>{humanTimeDiff(item.lastUpdated)}</time>}
							</Fact>
							<Fact label={__('Active installations', 'admin-redesign-exploration')}>{item.activeInstalls}</Fact>
							<Fact label={__('Rating', 'admin-redesign-exploration')}>
								<Rating rating={item.rating} numRatings={item.numRatings} />
							</Fact>
							<Fact label={__('Requires WordPress', 'admin-redesign-exploration')}>
								{!!item.requiresWp &&
									sprintf(
										/* translators: %s: version number. */
										__('%s or higher', 'admin-redesign-exploration'),
										item.requiresWp,
									)}
							</Fact>
							<Fact label={__('Requires PHP', 'admin-redesign-exploration')}>
								{!!item.requiresPhp &&
									sprintf(
										/* translators: %s: version number. */
										__('%s or higher', 'admin-redesign-exploration'),
										item.requiresPhp,
									)}
							</Fact>
							<Fact label={__('Parent theme', 'admin-redesign-exploration')}>{item.parent}</Fact>
						</dl>
					)}

					{!!item?.description && <p className="admin-redesign-theme-details__description">{item.description}</p>}

					{isLoading && (
						<div className="admin-redesign-directory-details__loading" aria-busy="true">
							<Skeleton style={{ blockSize: 14, inlineSize: '90%' }} />
							<Skeleton style={{ blockSize: 14, inlineSize: '75%' }} />
						</div>
					)}

					{!!error && (
						<div className="admin-redesign-screen__no-results">
							<h2>{__('The details could not be loaded', 'admin-redesign-exploration')}</h2>
							<p>{error}</p>
							<Button variant="secondary" onClick={reload}>
								{__('Try again', 'admin-redesign-exploration')}
							</Button>
						</div>
					)}

					{tags.length > 0 && (
						<div className="admin-redesign-directory-details__tags">
							<h3>{__('Features', 'admin-redesign-exploration')}</h3>
							<ul>
								{tags.map(([tag, label]) => (
									<li key={tag}>
										<Button variant="secondary" size="small" onClick={() => onSearchTag(tag)}>
											{label}
										</Button>
									</li>
								))}
							</ul>
						</div>
					)}
				</div>
			</Drawer.Content>
			{!!item && (
				<Drawer.Footer className="admin-redesign-directory-details__footer">
					<Button variant="tertiary" href={item.url} target="_blank" rel="noreferrer" icon={external} iconPosition="right">
						{__('View on WordPress.org', 'admin-redesign-exploration')}
					</Button>
					<div className="admin-redesign-theme-details__actions">
						{item.livePreviewUrl ? (
							// The theme on this site's own content, in the Site Editor or the Customizer.
							<Button variant="secondary" href={item.livePreviewUrl}>
								{__('Live Preview', 'admin-redesign-exploration')}
							</Button>
						) : (
							!!item.previewUrl &&
							item.state === 'install' && (
								<Button variant="secondary" href={item.previewUrl} target="_blank" rel="noreferrer">
									{__('Preview', 'admin-redesign-exploration')}
								</Button>
							)
						)}
						<ThemeAction item={item} busy={busy[item.slug]} onAct={onAct} size="default" />
					</div>
				</Drawer.Footer>
			)}
		</>
	);
};

/**
 * @param {object}      props         Component props.
 * @param {string|null} props.slug    The open theme, or null.
 * @param {Array}       props.items   The list on screen, for the card the drawer was opened from.
 * @param {Function}    props.onClose Close the drawer.
 * @returns {object} The drawer.
 */
const DetailsDrawer = ({ slug, items, onClose, ...rest }) => (
	<RecordDrawer record={slug ? { slug } : null} onClose={onClose} className="admin-redesign-theme-details">
		{(record) => (
			<Details key={record.slug} slug={record.slug} preview={items.find((item) => item.slug === record.slug)} {...rest} />
		)}
	</RecordDrawer>
);

export default DetailsDrawer;
