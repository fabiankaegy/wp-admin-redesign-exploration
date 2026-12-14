/**
 * Quick views: the three looks at a library people ask for by name.
 *
 * "All media", "Mine" and "Unattached" are the top of the sidebar in the design this screen follows,
 * and the classic library's own shortcuts. They are not a second kind of state: each is a set of
 * filters, so choosing one edits the view, the filter bar shows what it did, and the URL carries it.
 */

import { __ } from '@wordpress/i18n';
import {
	__experimentalToggleGroupControl as ToggleGroupControl,
	__experimentalToggleGroupControlOption as ToggleGroupControlOption,
} from '@wordpress/components';

import { CONFIG } from './config';
import { ATTACHED_FIELD } from './view-url';

/**
 * The filters a quick view owns. Everything else in the view (search, type, dates) is left alone.
 */
const OWNED = ['author', ATTACHED_FIELD];

const VIEWS = {
	all: [],
	mine: [{ field: 'author', operator: 'isAny', value: [CONFIG.currentUserId] }],
	unattached: [{ field: ATTACHED_FIELD, operator: 'is', value: 'no' }],
};

/**
 * Which quick view a set of filters is, or an empty string when it is none of them.
 *
 * @param {Array} filters The view's filters.
 * @returns {string} Quick view id.
 */
function currentView(filters = []) {
	const owned = filters.filter((filter) => OWNED.includes(filter.field));
	const same = (a, b) =>
		a.field === b.field &&
		a.operator === b.operator &&
		[].concat(a.value).map(String).join() === [].concat(b.value).map(String).join();

	return (
		Object.keys(VIEWS).find(
			(id) => VIEWS[id].length === owned.length && VIEWS[id].every((f, i) => same(f, owned[i])),
		) ?? ''
	);
}

/**
 * @param {object}   props              Component props.
 * @param {object}   props.view         The DataViews view.
 * @param {Function} props.onChangeView Change the view.
 * @returns {object} The control.
 */
export default function QuickViews({ view, onChangeView }) {
	return (
		<ToggleGroupControl
			__next40pxDefaultSize={false}
			__nextHasNoMarginBottom
			className="admin-redesign-media__quick-views"
			label={__('Quick views', 'admin-redesign-exploration')}
			hideLabelFromVision
			size="__unstable-large"
			value={currentView(view.filters)}
			onChange={(id) =>
				onChangeView({
					...view,
					filters: [
						...(view.filters ?? []).filter((filter) => !OWNED.includes(filter.field)),
						...(VIEWS[id] ?? []),
					],
				})
			}
		>
			<ToggleGroupControlOption value="all" label={__('All media', 'admin-redesign-exploration')} />
			<ToggleGroupControlOption value="mine" label={__('Mine', 'admin-redesign-exploration')} />
			<ToggleGroupControlOption
				value="unattached"
				label={__('Unattached', 'admin-redesign-exploration')}
			/>
		</ToggleGroupControl>
	);
}
