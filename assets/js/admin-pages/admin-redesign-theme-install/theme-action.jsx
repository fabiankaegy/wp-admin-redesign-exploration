/**
 * The one thing that can be done with a theme from here: install it, or activate it once it is
 * installed. The theme the site is using says so instead.
 */

import { __, sprintf } from '@wordpress/i18n';
import { Button } from '@wordpress/components';
import { Icon, check } from '@wordpress/icons';

const ACTIONS = {
	install: {
		kind: 'install',
		variant: 'secondary',
		label: __('Install', 'admin-redesign-exploration'),
		busyLabel: __('Installing…', 'admin-redesign-exploration'),
		/* translators: %s: theme name. */
		describe: __('Install %s', 'admin-redesign-exploration'),
	},
	installed: {
		kind: 'activate',
		variant: 'primary',
		label: __('Activate', 'admin-redesign-exploration'),
		busyLabel: __('Activating…', 'admin-redesign-exploration'),
		/* translators: %s: theme name. */
		describe: __('Activate %s', 'admin-redesign-exploration'),
	},
};

/**
 * @param {object}   props        Component props.
 * @param {object}   props.item   The theme, as it stands now.
 * @param {string}   [props.busy] The request in flight for it.
 * @param {Function} props.onAct  `( item, kind )`.
 * @param {string}   [props.size] Button size.
 * @returns {object} A button, or the theme's status.
 */
const ThemeAction = ({ item, busy, onAct, size = 'compact' }) => {
	const action = ACTIONS[item.state];

	if (!action) {
		return (
			<span className="admin-redesign-directory__status">
				<Icon icon={check} size={20} />
				{__('Active', 'admin-redesign-exploration')}
			</span>
		);
	}

	// Installed, and nothing this person may do about it.
	if (item.state === 'installed' && !item.canAct && !item.blocked) {
		return <span className="admin-redesign-directory__status">{__('Installed', 'admin-redesign-exploration')}</span>;
	}

	return (
		<Button
			className="admin-redesign-directory__action"
			variant={action.variant}
			size={size}
			isBusy={!!busy}
			disabled={!item.canAct || !!busy}
			accessibleWhenDisabled
			aria-label={sprintf(action.describe, item.name)}
			onClick={() => onAct(item, action.kind)}
		>
			{busy ? action.busyLabel : action.label}
		</Button>
	);
};

export default ThemeAction;
