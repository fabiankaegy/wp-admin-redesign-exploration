/**
 * Registered meta as DataViews cells and inline editors.
 *
 * Shared by the post list and the term screens, because the two halves of a meta field — how a
 * value RENDERS and how it is EDITED — are decided by its subtype, and a subtype is a property of
 * the registration rather than of the object it was registered against. `Providers\MetaSchema`
 * derives it once server-side for both; this is the client end of the same idea. Two copies would
 * be two chances for a colour to get a swatch on one screen and not the other.
 *
 * Nothing here knows what kind of row it is looking at. Both screens' rows carry meta in the same
 * three keys, and that is the whole interface:
 *
 * - `item.meta[ fieldId ]` — the stored scalar. What the query layer, the filter param and the
 *   write all address.
 * - `item.metaMedia[ fieldId ]` — the resolved attachment, when the ID pointed at an image. Beside
 *   the value, never instead of it.
 * - `item.metaEditable` — the field ids this actor may write ON THIS ROW. Per row because
 *   `edit_post_meta` / `edit_term_meta` genuinely vary down a single column.
 */

import { __ } from '@wordpress/i18n';
import { SelectControl, TextControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { dateI18n, getSettings } from '@wordpress/date';

import './meta-fields.css';

/**
 * Keep a click inside a cell from also selecting or opening the row.
 *
 * @param {object} event DOM event.
 */
export function stopRowInteraction(event) {
	event?.stopPropagation?.();
}

/**
 * The config payload's `meta` array, normalized into entries the fields and the form read.
 *
 * `fieldId` is the DataViews field id AND the row key under `item.meta`, so a cell needs no mapping
 * table. `key` is the real meta key, and `restKey` is the key it is exposed under in a core REST
 * response — `show_in_rest['name']` is allowed to differ from the meta key, so the two are not
 * interchangeable and neither is derivable from the other client-side.
 *
 * @param {*} raw The payload's `meta` value.
 * @returns {Array<{fieldId: string, key: string, restKey: string, label: string, description: string, type: string, subtype: string|null, elements: Array, sortable: boolean, filterable: boolean, editable: boolean}>} Meta entries.
 */
export function normalizeMetaEntries(raw) {
	return (Array.isArray(raw) ? raw : [])
		.map((entry) => ({
			fieldId: entry?.fieldId ?? '',
			key: entry?.key ?? '',
			restKey: entry?.restKey ?? entry?.key ?? '',
			label: entry?.label ?? entry?.fieldId ?? '',
			description: entry?.description ?? '',
			type: entry?.type ?? 'string',
			// How to RENDER, as distinct from what the value is: `color`, `attachment`, `url`,
			// `email`, `date`, or null for "print it". See MetaSchema::derive_subtype().
			subtype: typeof entry?.subtype === 'string' ? entry.subtype : null,
			elements: Array.isArray(entry?.elements) ? entry.elements : [],
			sortable: entry?.sortable === true,
			filterable: entry?.filterable === true,
			editable: entry?.editable === true,
		}))
		.filter((entry) => entry.fieldId !== '' && entry.key !== '');
}

/**
 * A meta field's stored value, as the row carries it.
 *
 * The row keys `meta` by FIELD id, not by meta key, so a cell needs no mapping table — see
 * `MetaProvider::add_meta_to_row()`.
 *
 * @param {object} item    Row.
 * @param {string} fieldId Meta field id.
 * @returns {string|number|boolean} Stored value.
 */
export const metaValue = (item, fieldId) =>
	// A post row is a core record, whose own `meta` is keyed by meta key; the list's values keyed
	// by field id come with its extras. A term row carries them as `meta` directly.
	(item?.admin_redesign?.meta ?? item?.meta)?.[fieldId] ?? '';

/**
 * A meta field's resolved attachment for one row, or null.
 *
 * Separate from the value on purpose: `meta[ fieldId ]` is the attachment ID — what the query layer
 * and the write address — and this is what a cell needs to draw it. Absent whenever the ID did not
 * resolve to an image, which is the signal a cell uses to fall back to printing the number rather
 * than rendering a broken `<img>`.
 *
 * @param {object} item    Row.
 * @param {string} fieldId Meta field id.
 * @returns {{id: number, url: string, alt: string}|null} Resolved attachment.
 */
export function metaMedia(item, fieldId) {
	const media = item?.metaMedia?.[fieldId];

	return media && typeof media === 'object' && media.url ? media : null;
}

/**
 * Whether this actor may change one meta field on one specific row.
 *
 * Per row, not per screen: `edit_post_meta` / `edit_term_meta` map through the object's own edit
 * capability AND the key's `auth_callback`, so the answer genuinely varies down a single column.
 * The server publishes the answer it computed rather than letting the client guess at one.
 *
 * @param {object} item    Row.
 * @param {string} fieldId Meta field id.
 * @returns {boolean} True when the cell should offer a control.
 */
export function canEditMeta(item, fieldId) {
	return Array.isArray(item?.metaEditable) && item.metaEditable.includes(fieldId);
}

/**
 * A meta value as text: the element's label where the field has a fixed value set, Yes/No for a
 * boolean, the value itself otherwise.
 *
 * `0` and `false` are values, not absences — the `?? ''` above is what distinguishes "no value" from
 * "a value that happens to be falsy", and the emptiness check below has to agree or a prep time of
 * zero renders as an em dash.
 *
 * @param {object} entry Meta entry from the config payload.
 * @param {*}      value Stored value.
 * @returns {string} Display text.
 */
export function metaText(entry, value) {
	if (value === '' || value === null || value === undefined) {
		return '';
	}

	if (entry.type === 'boolean') {
		return value ? __('Yes', 'admin-redesign-exploration') : __('No', 'admin-redesign-exploration');
	}

	const element = entry.elements.find((option) => String(option.value) === String(value));

	return element ? element.label : String(value);
}

/**
 * The form control a meta field edits through, or null where it has none.
 *
 * A field with a fixed value set gets a select — offering a free-text box for a value the server
 * will reject on write is a trap. Everything else gets a text input, typed `number` for the
 * numeric schemas so the browser contributes its own stepper and keypad.
 *
 * @param {object} entry Meta entry from the config payload.
 * @returns {string} Control kind: `select` or `text`.
 */
const metaControl = (entry) => (entry.elements.length > 0 ? 'select' : 'text');

/**
 * A meta field's image cell — the same treatment the featured image gets, so a meta image promoted
 * to a layout's `mediaField` lands in the grid's media slot looking like the thing it replaced.
 *
 * Falls back to the raw ID when the server could not resolve the value to an image. That fallback is
 * what lets `derive_subtype()` guess from a key's NAME without the guess ever becoming a lie: a
 * field called `hero_image_id` pointing at a PDF prints its number instead of a broken `<img>`.
 *
 * @param {object} props         Component props.
 * @param {object} props.item    Row.
 * @param {string} props.fieldId Meta field id.
 * @returns {object} The cell element.
 */
function MetaAttachmentCell({ item, fieldId }) {
	const media = metaMedia(item, fieldId);

	if (!media) {
		const raw = metaValue(item, fieldId);

		return raw ? (
			<span>{String(raw)}</span>
		) : (
			<div
				className="admin-redesign__thumbnail admin-redesign__thumbnail--empty"
				aria-hidden="true"
			/>
		);
	}

	return (
		<img
			className="admin-redesign__thumbnail"
			src={media.url}
			// The attachment's own alt text, or nothing: an image beside a title that already names
			// the row is decorative, and a filename read aloud is worse than silence.
			alt={media.alt ?? ''}
			loading="lazy"
			decoding="async"
		/>
	);
}

/**
 * Anything CSS would accept as a colour, which is the only thing worth drawing a swatch for.
 *
 * `CSS.supports` is the browser's own parser rather than a hex regex of ours, so `#c8102e`,
 * `rebeccapurple`, `rgb(…)` and `oklch(…)` all pass and the string `dark` does not. That check is
 * what makes the key-name heuristic safe: `color_scheme` holding `dark` gets its text, not a
 * transparent square pretending to be a colour.
 *
 * @param {*} value Stored value.
 * @returns {boolean} True when a swatch would mean something.
 */
function isRenderableColor(value) {
	if (typeof value !== 'string' || value.trim() === '') {
		return false;
	}

	if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
		// No parser to ask — accept the shapes a hex colour takes and nothing else.
		return /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim());
	}

	return CSS.supports('color', value.trim());
}

/**
 * A meta field's colour cell: the swatch, then the value as written.
 *
 * The text stays because the swatch alone is not readable — two brand reds are one square each, and
 * an editor scanning the column needs the value to tell them apart. It is also the only part a
 * screen reader can convey, which is why the swatch is `aria-hidden`.
 *
 * @param {object} props         Component props.
 * @param {object} props.item    Row.
 * @param {string} props.fieldId Meta field id.
 * @returns {object} The cell element.
 */
function MetaColorCell({ item, fieldId }) {
	const value = metaValue(item, fieldId);

	if (value === '' || value === null || value === undefined) {
		return <span className="admin-redesign__empty">—</span>;
	}

	if (!isRenderableColor(value)) {
		return <span>{String(value)}</span>;
	}

	return (
		<span className="admin-redesign__color">
			<span
				className="admin-redesign__color-swatch"
				style={{ background: String(value) }}
				aria-hidden="true"
			/>
			<span className="admin-redesign__color-value">{String(value)}</span>
		</span>
	);
}

/**
 * A meta field's link cell — a URL to itself, an email to `mailto:`.
 *
 * `rel="noreferrer"` and `target="_blank"` on the URL case only: a meta URL points off this site by
 * definition, and opening it in place would lose the editor's list.
 *
 * @param {object} props         Component props.
 * @param {object} props.item    Row.
 * @param {string} props.fieldId Meta field id.
 * @param {string} props.subtype Either `url` or `email`.
 * @returns {object} The cell element.
 */
function MetaLinkCell({ item, fieldId, subtype }) {
	const value = String(metaValue(item, fieldId) ?? '').trim();

	if (value === '') {
		return <span className="admin-redesign__empty">—</span>;
	}

	if (subtype === 'email') {
		return (
			<a
				className="admin-redesign__meta-link"
				href={`mailto:${encodeURIComponent(value)}`}
				onClick={stopRowInteraction}
				onKeyDown={stopRowInteraction}
			>
				{value}
			</a>
		);
	}

	/*
	 * Only http(s) becomes an anchor. A meta string is not a vetted URL, and `javascript:` in an
	 * href is the one shape of that which is actively dangerous — so anything else prints as text.
	 */
	if (!/^https?:\/\//i.test(value)) {
		return <span>{value}</span>;
	}

	return (
		<a
			className="admin-redesign__meta-link"
			href={value}
			target="_blank"
			rel="noreferrer"
			onClick={stopRowInteraction}
			onKeyDown={stopRowInteraction}
		>
			{value}
		</a>
	);
}

/**
 * A meta field's date cell, in the site's own admin date format.
 *
 * The stored string is left alone when it is not a date the formatter accepts — the same
 * proposes-but-does-not-decide rule every other subtype follows.
 *
 * @param {object} props         Component props.
 * @param {object} props.item    Row.
 * @param {string} props.fieldId Meta field id.
 * @returns {object} The cell element.
 */
function MetaDateCell({ item, fieldId }) {
	const value = String(metaValue(item, fieldId) ?? '').trim();

	if (value === '') {
		return <span className="admin-redesign__empty">—</span>;
	}

	const parsed = new Date(value);

	if (Number.isNaN(parsed.getTime())) {
		return <span>{value}</span>;
	}

	return <time dateTime={value}>{dateI18n(getSettings().formats.date, value)}</time>;
}

/**
 * The cell renderer for one meta entry: its subtype's, or the plain text one.
 *
 * @param {object} entry Meta entry from the config payload.
 * @returns {Function} A DataViews `render` component.
 */
export function buildMetaRender(entry) {
	if (entry.subtype === 'attachment') {
		return function MetaAttachmentField({ item }) {
			return <MetaAttachmentCell item={item} fieldId={entry.fieldId} />;
		};
	}

	if (entry.subtype === 'color') {
		return function MetaColorField({ item }) {
			return <MetaColorCell item={item} fieldId={entry.fieldId} />;
		};
	}

	if (entry.subtype === 'url' || entry.subtype === 'email') {
		return function MetaLinkField({ item }) {
			return <MetaLinkCell item={item} fieldId={entry.fieldId} subtype={entry.subtype} />;
		};
	}

	if (entry.subtype === 'date') {
		return function MetaDateField({ item }) {
			return <MetaDateCell item={item} fieldId={entry.fieldId} />;
		};
	}

	return function MetaField({ item }) {
		const text = metaText(entry, metaValue(item, entry.fieldId));

		if (text === '') {
			return <span className="admin-redesign__empty">—</span>;
		}

		return <span>{text}</span>;
	};
}

/**
 * Build a meta field's inline editor.
 *
 * The same shape as the title's: local state while typing, one write on blur or Enter rather than
 * one per keystroke, and the commit goes through the field endpoint so the cell settles on what was
 * actually stored. A select commits on change — there is no intermediate state worth debouncing.
 *
 * Renders the value as plain text when the actor cannot write this key on THIS row. The server
 * publishes that per row (`item.metaEditable`) because `edit_post_meta` genuinely varies down a
 * column, and rendering a control that 403s on submit is worse than rendering none.
 *
 * @param {object}   entry         Meta entry from the config payload.
 * @param {Function} [onCommit]    Called as `(item, fieldId, nextValue, previousValue)`.
 * @returns {Function} A DataViews `Edit` component.
 */
export function buildMetaEdit(entry, onCommit) {
	return function MetaEdit({ data, field, onChange, hideLabelFromVision }) {
		const stored = metaValue(data, entry.fieldId);
		const [value, setValue] = useState(stored === '' ? '' : String(stored));

		if (!canEditMeta(data, entry.fieldId)) {
			return <span>{metaText(entry, stored) || '—'}</span>;
		}

		const commit = (next) => {
			if (String(next) === String(stored)) {
				return;
			}

			onChange({ [field.id]: next });
			onCommit?.(data, entry.fieldId, next, stored);
		};

		if (metaControl(entry) === 'select') {
			return (
				<div
					onClick={stopRowInteraction}
					onKeyDown={stopRowInteraction}
					role="presentation"
				>
					<SelectControl
						__nextHasNoMarginBottom
						__next40pxDefaultSize
						label={field.label}
						hideLabelFromVision={hideLabelFromVision}
						value={value}
						options={[
							// An empty option only where "no value" is reachable: a boolean is
							// always one of two, and offering a third would store an empty string
							// the filter then reads as "No".
							...(entry.type === 'boolean'
								? []
								: [{ value: '', label: __('— Select —', 'admin-redesign-exploration') }]),
							...entry.elements.map((option) => ({
								value: String(option.value),
								label: option.label,
							})),
						]}
						onChange={(next) => {
							setValue(next);
							commit(next);
						}}
					/>
				</div>
			);
		}

		return (
			<div onClick={stopRowInteraction} onKeyDown={stopRowInteraction} role="presentation">
				<TextControl
					__nextHasNoMarginBottom
					__next40pxDefaultSize
					label={field.label}
					hideLabelFromVision={hideLabelFromVision}
					type={entry.type === 'integer' || entry.type === 'number' ? 'number' : 'text'}
					step={entry.type === 'number' ? 'any' : undefined}
					value={value}
					onChange={setValue}
					onBlur={() => commit(value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') {
							event.preventDefault();
							commit(value);
						}
					}}
				/>
			</div>
		);
	};
}
