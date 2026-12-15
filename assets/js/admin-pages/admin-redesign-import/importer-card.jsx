/**
 * An importer as a card: what it brings in, whether it is installed, and the one thing to do next.
 */

import { __, sprintf } from '@wordpress/i18n';
import { Button } from '@wordpress/components';

import MediaTile from '../../admin-shared/media-tile';

/** What a card says about where its importer stands, under its name. */
const STATUS = {
	run: __('Installed and active', 'admin-redesign-exploration'),
	activate: __('Installed', 'admin-redesign-exploration'),
	install: __('Not installed', 'admin-redesign-exploration'),
};

/**
 * The card's button, or what stands in for one when this person cannot act.
 *
 * @param {object}   props             Component props.
 * @param {object}   props.item        The importer.
 * @param {string}   [props.busy]      The request in flight for it.
 * @param {boolean}  props.canInstall  Whether this person may install plugins here.
 * @param {boolean}  props.canActivate Whether this person may activate plugins.
 * @param {Function} props.onAct       `( item )`.
 * @returns {object|null} The action.
 */
const Action = ({ item, busy, canInstall, canActivate, onAct }) => {
	if (item.state === 'run') {
		return (
			<Button
				variant="primary"
				size="compact"
				href={item.runUrl}
				aria-label={sprintf(
					/* translators: %s: importer name. */
					__('Run the %s importer', 'admin-redesign-exploration'),
					item.name,
				)}
			>
				{__('Run importer', 'admin-redesign-exploration')}
			</Button>
		);
	}

	if ((item.state === 'install' && !canInstall) || (item.state === 'activate' && !canActivate)) {
		return null;
	}

	const isInstall = item.state === 'install';

	return (
		<Button
			variant={isInstall ? 'secondary' : 'primary'}
			size="compact"
			isBusy={!!busy}
			disabled={!!busy}
			accessibleWhenDisabled
			aria-label={sprintf(
				isInstall
					? /* translators: %s: importer name. */
						__('Install the %s importer', 'admin-redesign-exploration')
					: /* translators: %s: importer name. */
						__('Run the %s importer', 'admin-redesign-exploration'),
				item.name,
			)}
			onClick={() => onAct(item)}
		>
			{busy === 'install' && __('Installing…', 'admin-redesign-exploration')}
			{busy === 'activate' && __('Activating…', 'admin-redesign-exploration')}
			{!busy && (isInstall ? __('Install', 'admin-redesign-exploration') : __('Run importer', 'admin-redesign-exploration'))}
		</Button>
	);
};

/**
 * @param {object}   props             Component props.
 * @param {object}   props.item        The importer, as it stands now.
 * @param {string}   [props.busy]      The request in flight for it.
 * @param {boolean}  props.canInstall  Whether this person may install plugins here.
 * @param {boolean}  props.canActivate Whether this person may activate plugins.
 * @param {Function} props.onAct       `( item )`.
 * @returns {object} The card.
 */
const ImporterCard = ({ item, busy, canInstall, canActivate, onAct }) => (
	<li className="admin-redesign-import__card">
		<div className="admin-redesign-import__card-top">
			<div className="admin-redesign-import__icon">
				<MediaTile src={item.icon} name={item.name} />
			</div>
			<div className="admin-redesign-import__heading">
				<h2 className="admin-redesign-import__name">{item.name}</h2>
				<p className="admin-redesign-import__status">{STATUS[item.state]}</p>
			</div>
			<Action item={item} busy={busy} canInstall={canInstall} canActivate={canActivate} onAct={onAct} />
		</div>
		{!!item.description && <p className="admin-redesign-import__description">{item.description}</p>}
		{!!item.detailsUrl && (
			<p className="admin-redesign-import__links">
				<a
					href={item.detailsUrl}
					// WordPress.org, when the Add Plugins screen is classic.
					{...(new URL(item.detailsUrl, window.location.href).origin !== window.location.origin
						? { target: '_blank', rel: 'noreferrer' }
						: {})}
					aria-label={sprintf(
						/* translators: %s: importer name. */
						__('More about the %s importer', 'admin-redesign-exploration'),
						item.name,
					)}
				>
					{__('Details', 'admin-redesign-exploration')}
				</a>
			</p>
		)}
	</li>
);

export default ImporterCard;
