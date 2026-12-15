/**
 * What every core Settings screen (General, Writing, Reading, …) shares on the client.
 *
 * The PHP side is `AbstractCoreSettingsScreen`. These are the parts of a screen that are not
 * its own fields: the admin notices adopted into the page, the plugin form PHP printed (moved
 * in, not copied, so plugin scripts stay bound to it), settings errors placed under the field
 * they are about, the summary that points at them, and the save bar.
 */

import { useEffect, useRef } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import useNotices from './use-notices';
import './core-settings.css';

export const list = (value) => (Array.isArray(value) ? value : []);

/**
 * Short fields that belong together, side by side and top-aligned so a description under one
 * doesn't push the other off its baseline.
 *
 * @param {string}   id       Row id.
 * @param {string[]} children Field ids.
 * @returns {object} DataForm combined field.
 */
export const row = (id, children) => ({
	id,
	layout: { type: 'row', alignment: 'start' },
	children,
});

/**
 * Link to a WordPress documentation article, for a description.
 *
 * @param {string} href Article URL.
 * @returns {object} The link element, for `createInterpolateElement`.
 */
export const docLink = (href) => (
	// The interpolated text is the link's content.
	// eslint-disable-next-line jsx-a11y/anchor-has-content
	<a href={href} target="_blank" rel="noreferrer" />
);

/**
 * Admin notices printed by PHP (plugin notices, `settings_errors()` after a save), moved into
 * the page. The boot page's critical CSS hides everything else in `#wpbody-content`.
 *
 * Core's own "Settings saved." is turned into a snackbar instead, so a save confirms itself the
 * same way whichever path it took. `inline` keeps common.js from moving the rest again.
 *
 * @param {object} props                 Component props.
 * @param {string} props.legacyElementId Id of the plugin form's wrapper, whose notices stay put.
 * @returns {object} The notices region.
 */
export const AdoptedNotices = ({ legacyElementId }) => {
	const ref = useRef(null);
	const { notifySuccess } = useNotices();

	useEffect(() => {
		const region = ref.current;
		const mount = region?.closest('.boot-layout-container');

		if (!region) {
			return;
		}

		document
			.querySelectorAll('#wpbody-content div.notice, #wpbody-content div.error, #wpbody-content div.updated')
			.forEach((notice) => {
				// `.hide-if-js` is the page's own no-JavaScript fallback. The last frame painted
				// while the page boots (`BootSnapshot`) holds copies of notices adopted last time.
				if (
					mount?.contains(notice) ||
					notice.closest('admin-redesign-snapshot') ||
					(legacyElementId && notice.closest(`#${legacyElementId}`)) ||
					notice.closest('.hide-if-js')
				) {
					return;
				}

				if (notice.id === 'setting-error-settings_updated' && notice.classList.contains('notice-success')) {
					notifySuccess(notice.textContent.replace(/Dismiss this notice\.?/, '').trim());
					notice.remove();
					return;
				}

				notice.classList.add('inline');
				region.appendChild(notice);
			});
	}, [notifySuccess, legacyElementId]);

	return <div ref={ref} className="admin-redesign-core-settings__notices" />;
};

/**
 * Put each settings error from the last classic save under the field it is about.
 *
 * `add_settings_error()` names a setting, which is normally the option, which is normally the
 * field's `name`. When that field is in the plugin form, the message goes under its control,
 * before the help text (Gutenberg #63624: errors come first for screen reader users), the
 * control is marked invalid, and core's copy of the message is removed from the notices.
 * Errors that match no field stay as notices.
 *
 * @param {HTMLFormElement} form   The plugin form.
 * @param {Array}           errors Settings errors from the payload.
 * @returns {HTMLElement[]} The controls now marked invalid, in page order.
 */
const placeInlineErrors = (form, errors) => {
	const invalid = [];

	list(errors).forEach((error) => {
		if (error.type !== 'error' || !error.setting) {
			return;
		}

		const name = CSS.escape(error.setting);
		const control = form.querySelector(`[name="${name}"], [name^="${name}["]`);
		const cell = control?.closest('td');

		if (!control || !cell) {
			return;
		}

		const message = document.createElement('p');
		message.className = 'admin-redesign-field-error';
		message.id = `admin-redesign-error-${error.setting}`;
		message.textContent = error.message;

		const help = cell.querySelector(':scope > .description:not(span)');
		cell.insertBefore(message, help ?? null);

		control.setAttribute('aria-invalid', 'true');
		control.setAttribute(
			'aria-describedby',
			[message.id, control.getAttribute('aria-describedby')].filter(Boolean).join(' '),
		);

		document.getElementById(`setting-error-${error.code}`)?.remove();
		invalid.push(control);
	});

	return invalid;
};

/**
 * The form PHP printed (plugin sections, and on a classic-saving screen the save target),
 * adopted: MOVED here, not copied, so plugin event handlers bound to it survive. Reports edits
 * so the Save button knows the form needs submitting, and the fields that came back with an
 * error.
 *
 * @param {object}   props                 Component props.
 * @param {string}   props.legacyElementId Id of the printed wrapper.
 * @param {Array}    props.settingsErrors  Settings errors from the payload.
 * @param {Function} props.onChange        Called when the form is edited.
 * @param {Function} props.onErrors        Called with the controls marked invalid.
 * @param {object}   props.formRef         Receives the `<form>`.
 * @returns {object} The host element.
 */
export const LegacySections = ({ legacyElementId, settingsErrors, onChange, onErrors, formRef }) => {
	const ref = useRef(null);

	useEffect(() => {
		const element = document.getElementById(legacyElementId);
		const host = ref.current;

		if (!element || !host) {
			return undefined;
		}

		host.appendChild(element);
		element.hidden = false;

		const form = element.querySelector('form');
		formRef.current = form;

		if (form) {
			onErrors(placeInlineErrors(form, settingsErrors));
		}

		form?.addEventListener('input', onChange);
		form?.addEventListener('change', onChange);

		return () => {
			form?.removeEventListener('input', onChange);
			form?.removeEventListener('change', onChange);
		};
	}, [legacyElementId, settingsErrors, onChange, onErrors, formRef]);

	return <div ref={ref} className="admin-redesign-core-settings__legacy" />;
};

/**
 * The summary at the top of the page when settings further down came back with an error.
 *
 * @param {object}        props         Component props.
 * @param {HTMLElement[]} props.invalid Controls marked invalid.
 * @returns {object|null} The summary.
 */
export const ErrorSummary = ({ invalid }) => {
	if (invalid.length === 0) {
		return null;
	}

	return (
		<div className="admin-redesign-core-settings__summary notice notice-error inline" role="alert">
			<p>
				{sprintf(
					/* translators: %d: number of settings that were not saved. */
					_n(
						'%d setting wasn’t saved. The reason is shown under it.',
						'%d settings weren’t saved. The reasons are shown under them.',
						invalid.length,
						'admin-redesign-exploration',
					),
					invalid.length,
				)}{' '}
				<Button
					variant="link"
					onClick={() => {
						invalid[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
						invalid[0].focus({ preventScroll: true });
					}}
				>
					{_n('Go to it', 'Go to the first one', invalid.length, 'admin-redesign-exploration')}
				</Button>
			</p>
		</div>
	);
};

/**
 * The sticky save bar: whether anything is unsaved, and Save.
 *
 * @param {object}   props          Component props.
 * @param {boolean}  props.isDirty  Whether anything changed.
 * @param {boolean}  props.isSaving Whether a save is running.
 * @param {Function} props.onSave   Save.
 * @param {string}   [props.label] Button label, when not "Save".
 * @param {string}   [props.hint]  What the button does, in place of the unsaved-changes note.
 * @returns {object} The footer content.
 */
export const SaveBar = ({ isDirty, isSaving, onSave, label, hint }) => (
	<>
		<span className="admin-redesign-core-settings__status" aria-live="polite">
			{hint ?? (isDirty ? __('You have unsaved changes.', 'admin-redesign-exploration') : '')}
		</span>
		<Button variant="primary" onClick={onSave} isBusy={isSaving} disabled={!isDirty || isSaving} accessibleWhenDisabled>
			{label || __('Save', 'admin-redesign-exploration')}
		</Button>
	</>
);

/**
 * "Classic view" in the header.
 *
 * @param {object} props     Component props.
 * @param {string} props.url The classic screen.
 * @returns {object|null} The link.
 */
export const ClassicViewLink = ({ url }) =>
	url ? (
		<Button variant="tertiary" href={url}>
			{__('Classic view', 'admin-redesign-exploration')}
		</Button>
	) : null;
