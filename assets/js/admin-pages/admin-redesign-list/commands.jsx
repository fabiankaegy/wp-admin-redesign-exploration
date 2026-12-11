/**
 * Command palette entry: "switch to the classic table".
 *
 * `@wordpress/commands` is a classic wp global (`wp.commands`), rewritten by the build to
 * `window.wp.commands` with `wp-commands` recorded as a script dependency. That dependency
 * is what guarantees the global exists here — but a namespace import plus a module-scope
 * capability check is still cheaper than a broken page on a build where it does not, and
 * deciding at module scope keeps the component identity stable so no hook is ever called
 * conditionally.
 */

// eslint-disable-next-line import/no-extraneous-dependencies -- resolved to the wp.commands global by the build, not bundled.
import * as commands from '@wordpress/commands';
import { __, sprintf } from '@wordpress/i18n';
import { list as listIcon } from '@wordpress/icons';

import { CONFIG } from './config';

const useCommand = commands?.useCommand;

/**
 * Registers the command. Renders nothing.
 *
 * @returns {null} Nothing.
 */
function ClassicViewCommand() {
	useCommand({
		name: 'adminRedesign/switch-to-classic-' + CONFIG.postType,
		label: sprintf(
			/* translators: %s: lowercase singular post type name, e.g. "post" or "recipe". */
			__('Switch to the classic %s table', 'admin-redesign-exploration'),
			CONFIG.singularLabel,
		),
		icon: listIcon,
		category: 'site',
		keywords: ['classic', 'list table', CONFIG.postType],
		disabled: !CONFIG.classicUrl,
		callback: ({ close }) => {
			window.location.assign(CONFIG.classicUrl);
			close();
		},
	});

	return null;
}

/**
 * The command registration, or a no-op on a build without `wp.commands`.
 */
const ClassicViewCommandRegistration = useCommand ? ClassicViewCommand : () => null;

export default ClassicViewCommandRegistration;
