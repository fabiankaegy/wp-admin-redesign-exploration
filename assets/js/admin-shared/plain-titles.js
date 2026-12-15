/**
 * Fields for a list layout: each field's `renderPlain`, where it has one, in place of `render`.
 *
 * In the table and the grid a row's title is a link to its editor. In a list layout it is not:
 * there the whole row selects the item for the panel beside the list (the preview, or the form),
 * and a title that opened the editor made most of the row do something else. The editor stays a
 * click away, in the panel and in the row's actions.
 *
 * @param {Array} fields DataViews fields.
 * @returns {Array} The same fields, plain where a field says how.
 */
export default function plainTitles(fields) {
	return fields.map((field) =>
		typeof field.renderPlain === 'function' ? { ...field, render: field.renderPlain } : field,
	);
}
