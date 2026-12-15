/**
 * The core screens whose markup core still prints (see AbstractAdoptedScreen): the About pages,
 * Authorize Application, the Privacy Policy Guide and All Settings. One bundle; the config's
 * `screen` says which one this is, and is handed down as props (read in the entry chunk, see
 * assets/js/README.md).
 */

import { withColorScheme } from '../../admin-shared/color-scheme';
import About from './about';
import Authorize from './authorize';
import PolicyGuide from './policy-guide';
import AllSettings from './all-settings';
import './admin.css';

const CONFIG = window.adminRedesignCorePage ?? {};

const SCREENS = {
	about: About,
	authorize: Authorize,
	'policy-guide': PolicyGuide,
	'all-settings': AllSettings,
};

const CorePageStage = () => {
	const Screen = SCREENS[CONFIG.screen];

	return Screen ? <Screen config={CONFIG} /> : null;
};

export const stage = withColorScheme(CorePageStage);
