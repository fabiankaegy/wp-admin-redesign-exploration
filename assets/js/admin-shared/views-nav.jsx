/**
 * A row of views under a list's title.
 *
 * The admin redesign designs (Gutenberg #53322) make views a list's main navigation ("All",
 * "My pages", then one per status). They put them in a sidebar; this plugin leaves core's
 * admin menu alone, so they sit in the page header instead, as a row like the sub-navigation
 * in the settings spec (#63624). Rendered through `AdminPageLayout`'s `navigation` prop.
 *
 * A view is not a new kind of state: it is a set of filters on fields the list already
 * filters by (`ownFields`). Choosing one replaces the filters on those fields and keeps the
 * rest, so it composes with search and every other filter, survives a reload through the URL,
 * and shows up in the filter chips like any filter. A view is current when the filters on
 * `ownFields` are exactly its own; any other combination leaves none current.
 */

import { __, sprintf } from '@wordpress/i18n';

/**
 * Whether a view's filters are exactly the ones the list has on its own fields.
 *
 * @param {Array} current The list's filters on the views' fields.
 * @param {Array} wanted  The view's filters.
 * @returns {boolean} Whether they match.
 */
const isSameFilters = (current, wanted) =>
	current.length === wanted.length &&
	wanted.every((filter) =>
		current.some(
			(candidate) =>
				candidate.field === filter.field &&
				candidate.operator === filter.operator &&
				Array.isArray(candidate.value) &&
				candidate.value.length === filter.value.length &&
				filter.value.every((value) => candidate.value.includes(value)),
		),
	);

/**
 * @param {object}   props              Component props.
 * @param {Array}    props.views        `{ id, label, count?, filters }`, in order.
 * @param {string[]} props.ownFields    The fields the views filter on.
 * @param {object}   props.view         The DataViews view.
 * @param {Function} props.onChangeView View setter.
 * @returns {object} The views row.
 */
const ViewsNav = ({ views, ownFields, view, onChangeView }) => {
	const filters = view.filters ?? [];
	const own = filters.filter((filter) => ownFields.includes(filter.field));
	const others = filters.filter((filter) => !ownFields.includes(filter.field));

	return (
		<ul className="admin-redesign-views-nav">
			{views.map((entry) => (
				<li key={entry.id}>
					<button
						type="button"
						className="admin-redesign-views-nav__item"
						aria-current={isSameFilters(own, entry.filters) ? 'true' : undefined}
						onClick={() => onChangeView({ ...view, page: 1, filters: [...others, ...entry.filters] })}
					>
						{entry.label}
						{typeof entry.count === 'number' && (
							<span
								className="admin-redesign-views-nav__count"
								aria-label={sprintf(
									/* translators: %d: number of items. */
									__('(%d)', 'admin-redesign-exploration'),
									entry.count,
								)}
							>
								{entry.count}
							</span>
						)}
					</button>
				</li>
			))}
		</ul>
	);
};

export default ViewsNav;
