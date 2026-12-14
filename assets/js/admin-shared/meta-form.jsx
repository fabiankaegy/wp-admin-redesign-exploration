/**
 * The form half of a registered meta field: which control it edits through, and in what shape.
 *
 * The cell half is `meta-fields.jsx`; this is the other end of the same decision. Both are driven
 * by the SUBTYPE the server derived, so the two agree: a value shown as a swatch is edited with a
 * colour picker, one shown as a link gets a URL input, one shown as a date gets a date picker. A
 * field that reads one way and edits another is two fields wearing one label.
 *
 * Shared by the post list's quick edit and the term screens' form. Nothing here knows which — a
 * meta entry is a meta entry, and the row is read only for the attachment control's opening
 * preview.
 */

import buildMediaControl from './media-control';

/**
 * Whether one entry is edited as a fixed list of choices.
 *
 * A boolean has an implicit two-value element list — that is what its FILTER is built from — but a
 * two-option select is a worse control than a switch, so it is excluded here. The element list is
 * about what the value can be; this is about how to ask for it.
 *
 * @param {object} entry Meta entry from the config payload.
 * @returns {boolean} True when the control should be a select.
 */
export function usesElements(entry) {
	return entry.elements.length > 0 && entry.type !== 'boolean';
}

/**
 * The DataForm control one meta entry edits through.
 *
 * Driven by the same subtype the CELL renders from, so the two halves of a field agree: a value
 * shown as a swatch is edited with a colour picker, one shown as a link is edited in a URL input
 * with a link affordance, one shown as a date is edited in a date picker. A field that reads one way
 * and edits another is two fields wearing one label.
 *
 * A fixed vocabulary outranks the subtype — offering a free-text box for a value the server will
 * refuse is a trap, and that is true whether or not the value happens to be a colour.
 *
 * @param {object} entry Meta entry from the config payload.
 * @param {object} item  The row being edited.
 * @returns {string|object|Function} A DataForm control name, a configured control, or a component.
 */
export function metaControl(entry, item) {
	if (usesElements(entry)) {
		return 'select';
	}

	switch (entry.subtype) {
		case 'attachment':
			/*
			 * The one subtype with no DataViews control to name: its `media` field type is
			 * explicitly `Edit: null`. So this is a component of ours, and it needs the ROW as well
			 * as the entry — the draft holds only the attachment ID, and the current image comes
			 * from what the row already resolved.
			 */
			return buildMediaControl(entry, item);
		case 'color':
			return 'color';
		case 'url':
			return 'url';
		case 'email':
			return 'email';
		case 'date':
			/*
			 * `compact` for the same reason the post date uses it: the full always-open calendar is
			 * ~300px of permanently expanded chrome, and in a 480px panel it pushes everything below
			 * it off screen.
			 */
			return { control: 'datetime', compact: true };
		default:
			break;
	}

	if (entry.type === 'boolean') {
		return 'toggle';
	}

	if (entry.type === 'integer') {
		return 'integer';
	}

	if (entry.type === 'number') {
		return 'number';
	}

	return 'text';
}

/**
 * One meta value in the shape its control expects.
 *
 * Typed rather than stringified, because the rich controls are typed: the switch wants a real
 * boolean and the number inputs emit real numbers. That also makes the diff in `changedKeys()`
 * honest — a draft of `12` against a loaded `'12'` would otherwise read as a change on every save.
 *
 * An empty numeric value becomes `0` rather than blank, which is the same answer the COLUMN gives:
 * `wp_postmeta` is a text column, so an absent integer reads as `0` server-side too. One
 * representation, wherever the value is shown.
 *
 * @param {object} entry Meta entry from the config payload.
 * @param {*}      raw   Value as the REST record carried it.
 * @returns {string|number|boolean} Draft value.
 */
export function metaDraftValue(entry, raw) {
	if (entry.type === 'boolean') {
		return !!raw;
	}

	if (entry.type === 'integer') {
		return Number.parseInt(raw, 10) || 0;
	}

	if (entry.type === 'number') {
		return Number.parseFloat(raw) || 0;
	}

	return raw === null || raw === undefined ? '' : String(raw);
}
