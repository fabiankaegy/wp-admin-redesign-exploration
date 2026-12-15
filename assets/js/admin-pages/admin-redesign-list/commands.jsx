/**
 * Command palette entry: "switch to the classic table" for this post type.
 */

import { __, sprintf } from '@wordpress/i18n';

import ClassicViewCommand from '../../admin-shared/classic-view-command';
import { CONFIG } from './config';

const PostClassicViewCommand = () => (
	<ClassicViewCommand
		name={'adminRedesign/switch-to-classic-' + CONFIG.postType}
		label={sprintf(
			/* translators: %s: lowercase singular post type name, e.g. "post" or "recipe". */
			__('Switch to the classic %s table', 'admin-redesign-exploration'),
			CONFIG.singularLabel,
		)}
		keywords={['list table', CONFIG.postType]}
		url={CONFIG.classicUrl}
	/>
);

export default PostClassicViewCommand;
