/**
 * A plugin's details, in a drawer over the list it was opened from.
 *
 * What core's plugin information dialog shows: the banner, the facts (version, last update,
 * requirements, installs, rating), and the directory's sections as tabs. The card it was opened
 * from fills the header at once; the rest arrives from `…/plugin-directory/<slug>`.
 *
 * The sections are the directory's HTML, sanitized on the server with the tags core's dialog
 * allows. Their links leave the admin, so they open in a new tab.
 */

import { __, sprintf } from '@wordpress/i18n';
import { RawHTML, useEffect, useRef } from '@wordpress/element';
import { humanTimeDiff } from '@wordpress/date';
import { Button } from '@wordpress/components';
import { external } from '@wordpress/icons';
import { Drawer, Skeleton, Tabs } from '@wordpress/ui';

import RecordDrawer from '../../admin-shared/record-drawer';
import MediaTile from '../../admin-shared/media-tile';
import useDirectory from '../../admin-shared/directory/use-directory';
import Rating from '../../admin-shared/directory/rating';
import { CONFIG } from './config';
import PluginAction from './plugin-action';
import { Caveat } from './plugin-card';

/**
 * One section of the directory's page.
 *
 * @param {object} props         Component props.
 * @param {string} props.content Sanitized HTML.
 * @returns {object} The section.
 */
const Section = ({ content }) => {
	const ref = useRef(null);

	useEffect(() => {
		ref.current?.querySelectorAll('a[href]').forEach((link) => {
			link.target = '_blank';
			link.rel = 'noreferrer';
		});
	}, [content]);

	return (
		<div ref={ref}>
			<RawHTML className="admin-redesign-plugin-details__prose">{content}</RawHTML>
		</div>
	);
};

/**
 * @param {object} props       Component props.
 * @param {string} props.label What the fact is.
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
 * The drawer's inside, for one plugin.
 *
 * @param {object}   props             Component props.
 * @param {string}   props.slug        Directory slug.
 * @param {object}   [props.preview]   The card the drawer was opened from, when there was one.
 * @param {Function} props.resolve     The plugin as it stands now.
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
				<Drawer.Title>{item?.name ?? __('Plugin details', 'admin-redesign-exploration')}</Drawer.Title>
				<Drawer.CloseIconButton />
			</Drawer.Header>
			<Drawer.Content>
				<div className="admin-redesign-directory-details__content">
				{!!data?.banner && <img className="admin-redesign-plugin-details__banner" src={data.banner} alt="" />}

				{!!item && (
					<div className="admin-redesign-plugin-details__summary">
						<div className="admin-redesign-plugin-install__icon">
							<MediaTile src={item.icon} name={item.name} />
						</div>
						<div>
							{!!item.author && (
								<p className="admin-redesign-plugin-details__author">
									{sprintf(
										/* translators: %s: plugin author. */
										__('By %s', 'admin-redesign-exploration'),
										item.author,
									)}
								</p>
							)}
							<p className="admin-redesign-plugin-details__description">{item.description}</p>
						</div>
					</div>
				)}

				{!!item && <Caveat item={item} />}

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
						<Fact label={__('Tested up to', 'admin-redesign-exploration')}>{item.tested}</Fact>
						<Fact label={__('Requires PHP', 'admin-redesign-exploration')}>
							{!!item.requiresPhp &&
								sprintf(
									/* translators: %s: version number. */
									__('%s or higher', 'admin-redesign-exploration'),
									item.requiresPhp,
								)}
						</Fact>
						<Fact label={__('Requires plugins', 'admin-redesign-exploration')}>
							{item.requires?.map((dependency) => dependency.name).join(', ')}
						</Fact>
					</dl>
				)}

				{isLoading && (
					<div className="admin-redesign-directory-details__loading" aria-busy="true">
						<Skeleton style={{ blockSize: 14, inlineSize: '90%' }} />
						<Skeleton style={{ blockSize: 14 }} />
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

				{!!data?.sections?.length && (
					<Tabs.Root defaultValue={data.sections[0].id}>
						<Tabs.List className="admin-redesign-plugin-details__tabs">
							{data.sections.map((section) => (
								<Tabs.Tab key={section.id} value={section.id}>
									{section.title}
								</Tabs.Tab>
							))}
						</Tabs.List>
						{data.sections.map((section) => (
							<Tabs.Panel key={section.id} value={section.id}>
								<Section content={section.content} />
							</Tabs.Panel>
						))}
					</Tabs.Root>
				)}

				{tags.length > 0 && (
					<div className="admin-redesign-directory-details__tags">
						<h3>{__('Tags', 'admin-redesign-exploration')}</h3>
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
					<PluginAction item={item} busy={busy[item.slug]} onAct={onAct} size="default" />
				</Drawer.Footer>
			)}
		</>
	);
};

/**
 * @param {object}      props         Component props.
 * @param {string|null} props.slug    The open plugin, or null.
 * @param {Array}       props.items   The list on screen, for the card the drawer was opened from.
 * @param {Function}    props.onClose Close the drawer.
 * @returns {object} The drawer.
 */
const DetailsDrawer = ({ slug, items, onClose, ...rest }) => (
	<RecordDrawer record={slug ? { slug } : null} onClose={onClose} className="admin-redesign-plugin-details">
		{(record) => (
			<Details key={record.slug} slug={record.slug} preview={items.find((item) => item.slug === record.slug)} {...rest} />
		)}
	</RecordDrawer>
);

export default DetailsDrawer;
