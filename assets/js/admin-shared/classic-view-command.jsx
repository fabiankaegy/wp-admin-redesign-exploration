/**
 * Command palette entry: "switch to the classic screen".
 *
 * The split layout has no room for a "Classic view" button in its list header, so there the way
 * back is a command instead.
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
import { list as listIcon } from '@wordpress/icons';

const useCommand = commands?.useCommand;

/**
 * Registers the command. Renders nothing.
 *
 * @param {object}   props          Component props.
 * @param {string}   props.name     Unique command name.
 * @param {string}   props.label    What the palette shows.
 * @param {string[]} props.keywords Extra search terms.
 * @param {string}   [props.url]    The classic screen; the command is disabled without one.
 * @returns {null} Nothing.
 */
function ClassicViewCommand({ name, label, keywords, url }) {
	useCommand({
		name,
		label,
		icon: listIcon,
		category: 'site',
		keywords: ['classic', ...keywords],
		disabled: !url,
		callback: ({ close }) => {
			window.location.assign(url);
			close();
		},
	});

	return null;
}

/**
 * The command registration, or a no-op on a build without `wp.commands`.
 */
export default useCommand ? ClassicViewCommand : () => null;
