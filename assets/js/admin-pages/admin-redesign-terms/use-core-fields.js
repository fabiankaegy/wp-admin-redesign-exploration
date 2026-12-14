/**
 * Core's own term fields on the single term editor, kept in step with the form.
 *
 * `TermEditScreen::render_core_fields()` prints core's `#name`, `#slug`, `#parent` and
 * `#description` hidden inside the plugin form, because plugin scripts written for the classic
 * screen read and write them by id. Yoast SEO's analysis is the common case: it reads the name,
 * slug and description for its snippet preview, writes the slug from its snippet editor, and
 * moves its own description editor into core's description row.
 *
 * The form is what the editor edits, so values flow from it into those fields as it changes, with
 * the `input` and `change` events a plugin listens for (not bubbling, so the plugin form does not
 * count them as its own edits). A script that sets `#name` or `#slug` flows back into the form.
 * And since they are posted with the plugin form, a classic save stores what the form shows.
 */

import { useEffect, useRef } from '@wordpress/element';

const KEYS = ['name', 'slug', 'parent', 'description'];
const WRITABLE = ['name', 'slug'];

const descriptor = (element) =>
	Object.getOwnPropertyDescriptor(
		element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
		'value',
	);

/**
 * @param {object}   formRef  Holds the plugin form once it is adopted.
 * @param {object}   draft    The form's current values.
 * @param {Function} onChange The form's change handler.
 */
export default function useCoreFields(formRef, draft, onChange) {
	const lastEditorValue = useRef(null);

	// Form -> core's fields.
	useEffect(() => {
		const form = formRef.current;

		if (!form) {
			return;
		}

		KEYS.forEach((key) => {
			const value = String(draft[key] ?? '');

			form.querySelectorAll(`[name="${key}"]`).forEach((element) => {
				if (element.value === value) {
					return;
				}

				descriptor(element).set.call(element, value);
				element.dispatchEvent(new Event('input'));
				element.dispatchEvent(new Event('change'));
			});
		});

		// A plugin's TinyMCE editor in core's description row (Yoast SEO puts one there).
		const editor = window.tinymce?.get?.('description');
		const description = String(draft.description ?? '');

		if (editor?.initialized && lastEditorValue.current !== description) {
			lastEditorValue.current = description;
			editor.setContent(description);
		}
	}, [formRef, draft]);

	// A script writing `#name` or `#slug` -> the form.
	useEffect(() => {
		const form = formRef.current;

		if (!form) {
			return undefined;
		}

		const elements = WRITABLE.map((key) => [key, form.querySelector(`input#${key}`)]).filter(([, element]) => element);

		elements.forEach(([key, element]) => {
			const native = descriptor(element);

			Object.defineProperty(element, 'value', {
				configurable: true,
				get() {
					return native.get.call(this);
				},
				set(value) {
					native.set.call(this, value);
					onChange({ [key]: String(value ?? '') });
				},
			});
		});

		return () => elements.forEach(([, element]) => delete element.value);
	}, [formRef, onChange]);
}
