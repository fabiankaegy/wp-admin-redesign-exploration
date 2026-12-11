/**
 * Filter-set comparison helpers.
 *
 * "Is the view still what this saved set describes" is the question the shelf's "Update"
 * button hangs off, and answering it needs an order-independent comparison: DataViews does
 * not promise a stable order for `view.filters`, so two identical sets can serialize
 * differently.
 */

/**
 * The longest name a saved set may have. Matches `SavedFilters::NAME_MAX_LENGTH` in PHP, which
 * enforces it — this copy only stops the input from accepting what the server would cut.
 *
 * @type {number}
 */
export const NAME_MAX_LENGTH = 100;

/**
 * Sort filters by field and operator, so two equivalent sets serialize identically.
 *
 * @param {Array} filters Filters.
 * @returns {Array} Normalized copy.
 */
export function normalizeFilters(filters = []) {
	return [...(filters || [])]
		.map((filter) => ({
			field: filter?.field ?? '',
			operator: filter?.operator ?? '',
			// A filter value is a list of slugs or IDs, so string collation is the right
			// order — and an explicit comparator is required anyway, because the default
			// sort's implicit string coercion is a footgun on numeric IDs.
			value: Array.isArray(filter?.value)
				? [...filter.value].sort((left, right) => String(left).localeCompare(String(right)))
				: filter?.value,
		}))
		.sort((left, right) =>
			`${left.field}:${left.operator}`.localeCompare(`${right.field}:${right.operator}`),
		);
}

/**
 * Whether two filter sets describe the same view.
 *
 * @param {Array} a Filters.
 * @param {Array} b Filters.
 * @returns {boolean} True when equivalent.
 */
export function filtersEqual(a = [], b = []) {
	return JSON.stringify(normalizeFilters(a)) === JSON.stringify(normalizeFilters(b));
}

/**
 * Whether there is anything worth saving.
 *
 * @param {Array} filters Filters.
 * @returns {boolean} True when non-empty.
 */
export function hasFilters(filters = []) {
	return Array.isArray(filters) && filters.length > 0;
}
