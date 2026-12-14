/**
 * The single term editor: `term.php` (Edit Category, Edit Tag, …) as this page's edit mode.
 *
 * The same form the split view puts beside the list (`useTermForm()` and `TermFormBody` from
 * `term-form.jsx`), as a settings section, with what plugins print on the classic screen below it.
 * PHP prints that as core prints it, inside core's own `edittag` form (`TermEditScreen`), and the
 * page moves the form in as it is, so plugin scripts bound to it keep working.
 *
 * One Save, two writes, as on the core Settings screens: the term's own fields and registered meta
 * go to core's term endpoint over REST, then, when a plugin field changed, the plugin form is
 * submitted to `edit-tags.php` (`editedtag`, with core's nonce). Core saves, runs the `edit_term`
 * callbacks that read the plugin fields, and redirects back here with its message.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { createInterpolateElement, useCallback, useEffect, useRef, useState } from '@wordpress/element';
import { Button, Modal } from '@wordpress/components';
import { arrowLeft, external } from '@wordpress/icons';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import SettingsSection from '../../admin-shared/settings-section';
import { AdoptedNotices, ClassicViewLink, ErrorSummary, LegacySections, SaveBar } from '../../admin-shared/core-settings';
import { formatNumber } from '../../admin-shared/format-number';
import useNotices from '../../admin-shared/use-notices';
import { CONFIG, canDelete } from './config';
import { termName } from './fields';
import { TermFormBody, useTermForm } from './term-form';
import DeleteModal from './delete-modal';
import useCoreFields from './use-core-fields';

const EDITOR = CONFIG.editor ?? {};
const NO_SETTINGS_ERRORS = [];

/**
 * Follow a link the way a click would, so the app shell moves between screens without a page
 * load and the snackbar that announced what happened stays on screen.
 *
 * @param {string} url Admin URL.
 */
function followLink(url) {
	const link = document.createElement('a');
	link.href = url;
	link.hidden = true;
	document.body.appendChild(link);
	link.click();
	link.remove();
}

/**
 * Hide a plugin section that has nothing left in it. A plugin script can move its markup out
 * (Yoast SEO moves its description editor into core's description row), which would leave a
 * heading over an empty column.
 *
 * @param {HTMLElement} root The plugin form's wrapper.
 */
function hideEmptySections(root) {
	root.querySelectorAll('.admin-redesign-legacy-section').forEach((section) => {
		const fields = section.querySelector('.admin-redesign-settings-section__fields');
		const isEmpty =
			!!fields &&
			![...fields.childNodes].some((node) =>
				node.nodeType === Node.TEXT_NODE
					? node.textContent.trim() !== ''
					: node.nodeType === Node.ELEMENT_NODE && !node.matches('script, style, input[type="hidden"]'),
			);

		section.style.display = isEmpty ? 'none' : '';
	});
}

/**
 * Submit the plugin form the way its Update button would: the browser checks required fields
 * first, and plugin `submit` handlers run (ACF validates its fields there, the editor saves
 * TinyMCE into its textarea).
 *
 * @param {HTMLFormElement} form The plugin form.
 * @returns {boolean} Whether the form is on its way; false when something stopped it.
 */
function submitLegacyForm(form) {
	if (!form.checkValidity()) {
		form.reportValidity();
		return false;
	}

	let stopped = false;
	// On the window, so it runs after every handler on the form and the document.
	const watch = (event) => {
		stopped = event.target === form && event.defaultPrevented;
	};

	window.addEventListener('submit', watch);
	form.requestSubmit();
	window.removeEventListener('submit', watch);

	return !stopped;
}

/**
 * What the term is used by, linking to that list.
 *
 * @param {object} item Row.
 * @returns {object|string} Description.
 */
function describe(item) {
	const count = Number(item?.count ?? 0);

	if (!count) {
		return __('Nothing is assigned to it yet.', 'admin-redesign-exploration');
	}

	const text = sprintf(
		/* translators: %s: number of items. */
		_n('Assigned to <a>%s item</a>.', 'Assigned to <a>%s items</a>.', count, 'admin-redesign-exploration'),
		formatNumber(count),
	);

	// The interpolated text is the link's content.
	// eslint-disable-next-line jsx-a11y/anchor-has-content
	return item.postsUrl ? createInterpolateElement(text, { a: <a href={item.postsUrl} /> }) : text.replace(/<\/?a>/g, '');
}

const TermEditor = () => {
	const [item, setItem] = useState(CONFIG.term);
	const state = useTermForm(item);
	const { notifySuccess, notifyError } = useNotices();
	const [isLegacyDirty, setIsLegacyDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [failure, setFailure] = useState('');
	const [invalidControls, setInvalidControls] = useState([]);
	const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
	const legacyFormRef = useRef(null);

	const onLegacyChange = useCallback(() => setIsLegacyDirty(true), []);

	useCoreFields(legacyFormRef, state.draft, state.onChange);

	useEffect(() => {
		const root = EDITOR.legacyElementId && document.getElementById(EDITOR.legacyElementId);

		if (!root) {
			return undefined;
		}

		let frame = 0;
		const observer = new window.MutationObserver(() => {
			window.cancelAnimationFrame(frame);
			frame = window.requestAnimationFrame(() => hideEmptySections(root));
		});

		hideEmptySections(root);
		observer.observe(root, { childList: true, subtree: true });

		return () => {
			observer.disconnect();
			window.cancelAnimationFrame(frame);
		};
	}, []);

	// The result of the classic save this page came back from.
	const announced = useRef(false);
	useEffect(() => {
		if (announced.current || !EDITOR.message) {
			return;
		}

		announced.current = true;
		(EDITOR.message.type === 'error' ? notifyError : notifySuccess)(EDITOR.message.text);
	}, [notifySuccess, notifyError]);

	const onSave = useCallback(async () => {
		if (!state.isValid || isSaving) {
			return;
		}

		setIsSaving(true);
		setFailure('');

		let name = termName(item);

		if (state.isDirty) {
			try {
				const result = await state.save();

				if (result?.row) {
					// The response carries the fields a write changes; the rest of the row
					// (its URLs, which meta this person may edit) stays what PHP said.
					const next = { ...item, ...result.row };
					setItem(next);
					state.rebase(next);
					name = result.name;
				}
			} catch (error) {
				const message = error?.message || __('This term could not be saved.', 'admin-redesign-exploration');

				setIsSaving(false);
				setFailure(message);
				notifyError(message);
				return;
			}
		}

		// Core saves the plugin fields, then comes back here with its own message.
		if (isLegacyDirty && legacyFormRef.current) {
			if (submitLegacyForm(legacyFormRef.current)) {
				return;
			}

			// A plugin stopped the submission to check its fields first (ACF does), and shows
			// what is wrong itself. Whatever went over REST is saved.
			setIsSaving(false);
			return;
		}

		setIsSaving(false);
		notifySuccess(
			sprintf(
				/* translators: %s: term name. */
				__('Saved “%s”.', 'admin-redesign-exploration'),
				name,
			),
		);
	}, [state, item, isSaving, isLegacyDirty, notifySuccess, notifyError]);

	const canDeleteThis = canDelete() && item?.isDefault !== true;

	return (
		<AdminPageLayout
			title={termName(item) || __('(no name)', 'admin-redesign-exploration')}
			description={describe(item)}
			actions={
				<>
					{!!EDITOR.backUrl && (
						<Button variant="tertiary" icon={arrowLeft} href={EDITOR.backUrl}>
							{EDITOR.backLabel || __('Back to the list', 'admin-redesign-exploration')}
						</Button>
					)}
					{!!item?.viewUrl && (
						<Button variant="tertiary" icon={external} iconPosition="right" href={item.viewUrl} target="_blank" rel="noreferrer">
							{__('View', 'admin-redesign-exploration')}
						</Button>
					)}
					{canDeleteThis && (
						<Button variant="tertiary" isDestructive onClick={() => setIsConfirmingDelete(true)} disabled={isSaving}>
							{__('Delete', 'admin-redesign-exploration')}
						</Button>
					)}
					<ClassicViewLink url={CONFIG.classicUrl} />
				</>
			}
			footer={
				<SaveBar
					isDirty={(state.isDirty || isLegacyDirty) && state.isValid}
					isSaving={isSaving}
					onSave={onSave}
					hint={state.isValid ? undefined : __('Fill in the required fields to save.', 'admin-redesign-exploration')}
				/>
			}
		>
			<div className="admin-redesign-core-settings admin-redesign-term-editor">
				<AdoptedNotices legacyElementId={EDITOR.legacyElementId} />
				<ErrorSummary invalid={invalidControls} />
				<div className="admin-redesign-settings-sections">
					<SettingsSection
						id="term"
						title={__('Details', 'admin-redesign-exploration')}
						description={sprintf(
							/* translators: %s: lowercase singular taxonomy label, e.g. "category". */
							__('What the %s is called, its address on the site, and how it is described.', 'admin-redesign-exploration'),
							CONFIG.singularLabel,
						)}
					>
						<TermFormBody state={state} failure={failure} onClearFailure={() => setFailure('')} />
					</SettingsSection>
				</div>
				{!!EDITOR.legacyElementId && (
					<LegacySections
						legacyElementId={EDITOR.legacyElementId}
						settingsErrors={NO_SETTINGS_ERRORS}
						onChange={onLegacyChange}
						onErrors={setInvalidControls}
						formRef={legacyFormRef}
					/>
				)}
			</div>

			{isConfirmingDelete && (
				<Modal
					title={__('Delete term', 'admin-redesign-exploration')}
					onRequestClose={() => setIsConfirmingDelete(false)}
					size="small"
				>
					<DeleteModal
						items={[item]}
						closeModal={() => setIsConfirmingDelete(false)}
						notifySuccess={notifySuccess}
						notifyError={notifyError}
						onComplete={({ succeeded }) => succeeded && EDITOR.backUrl && followLink(EDITOR.backUrl)}
					/>
				</Modal>
			)}
		</AdminPageLayout>
	);
};

export default TermEditor;
