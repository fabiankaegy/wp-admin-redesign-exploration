/**
 * The term form — one DataForm serving both "add new" and "edit".
 *
 * Add and edit differ in exactly three things: the starting values, where the request goes, and what
 * the snackbar says afterwards. Everything else — the fields, their order, the validation, the
 * parent control's options — is identical, and two forms would be two places for the taxonomy's own
 * rules to drift apart.
 *
 * The first four fields are the ones `edit-tags.php` offers, which is the whole surface a term has
 * of its own: name, slug, parent, description. After them come the taxonomy's registered meta —
 * derived by `Providers\TermMetaProvider`, controlled by the same subtype the CELL renders from
 * (see `admin-shared/meta-form.jsx`), and narrowed to the keys the server said this actor may write
 * on this row. A key it cannot write is left out rather than disabled: a form exists to be filled
 * in, and a dead control in one is a question with no answer.
 *
 * On EDIT the form starts from the row rather than re-reading the term. The row already carries
 * every field this form edits — name, slug, description, parent, and each meta value — so a re-read
 * would buy nothing but a spinner. The save still sends ONLY the keys that changed, which is what
 * stops a stale row from writing an old value back over somebody else's edit.
 *
 * Meta is the one field group whose id is not its own request key: core exposes term meta under a
 * single nested `meta` object, so a flat form field cannot BE the body key. Each one keeps its
 * DataViews field id here and is folded into `body.meta` under its own `restKey` at the request
 * boundary — see `requestBody()`.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState, useCallback, useEffect, useMemo } from '@wordpress/element';
import { Button, Flex, FlexItem, Modal, Notice } from '@wordpress/components';
import { Button as UIButton } from '@wordpress/ui';
import { DataForm, useFormValidity } from '@wordpress/dataviews';
import { applyFilters } from '@wordpress/hooks';
import apiFetch from '@wordpress/api-fetch';
import { decodeEntities } from '@wordpress/html-entities';

import {
	CONFIG,
	TOP_LEVEL_LABEL,
	canDelete,
	collectionPath,
	getEditableMetaEntries,
	itemPath,
} from './config';
import { metaControl, metaDraftValue } from '../../admin-shared/meta-form';
import DeleteModal from './delete-modal';
import { rowFromTerm } from './use-update-term';

/**
 * DataForm's `regular` layout, with labels above their controls.
 *
 * Not `panel`, which renders each field as a button that opens a popover: that is the right trade in
 * the editor sidebar, where vertical space is scarce and most fields are rarely touched, and the
 * wrong one here — a panel exists to put four controls in front of somebody who came to fill them
 * in, and two clicks per field is not that.
 */
const REGULAR_LAYOUT = { type: 'regular', labelPosition: 'top' };

/**
 * A field id as an inline control.
 *
 * @param {string} id Field id.
 * @returns {object} Form field entry.
 */
const regular = (id) => ({ id, layout: REGULAR_LAYOUT });

/**
 * The parent control's options, with the term being edited and its descendants removed.
 *
 * A term cannot be its own parent or its own grandparent. Core's `wp_update_term()` does notice a
 * loop, but it resolves one by silently rewriting the parent — so an option left in the list would
 * appear to work and then do something else. Dropping the subtree is the honest control.
 *
 * @param {number|null} excludeId Term being edited, or null when creating.
 * @returns {Array<{value: string, label: string}>} Options, top level first.
 */
function parentOptions(excludeId) {
	const options = [{ value: '0', label: TOP_LEVEL_LABEL }];

	if (!CONFIG.hierarchical || !CONFIG.parentElements.length) {
		return options;
	}

	const excluded = new Set();

	if (excludeId) {
		excluded.add(String(excludeId));

		/*
		 * The payload is depth-first, parents before children (see
		 * `TermsScreen::flatten_parent_elements()`), so one forward pass is enough to close the
		 * subtree: a term whose parent is already excluded is excluded too.
		 */
		CONFIG.parentElements.forEach((element) => {
			if (excluded.has(String(element?.parent))) {
				excluded.add(String(element?.value));
			}
		});
	}

	CONFIG.parentElements.forEach((element) => {
		const value = String(element?.value ?? '');

		if (value === '' || excluded.has(value)) {
			return;
		}

		options.push({ value, label: String(element?.label ?? '') });
	});

	return options;
}

/**
 * The fields the form edits.
 *
 * Field ids are the core REST body keys, so the diff that becomes the request body needs no mapping
 * table.
 *
 * @param {object|null} item The row being edited, or null when creating.
 * @returns {Array} DataViews field definitions.
 */
function buildFields(item) {
	const termId = item?.id ?? null;
	const fields = [
		{
			id: 'name',
			type: 'text',
			label: __('Name', 'admin-redesign-exploration'),
			Edit: 'text',
			// The one required field, and required on the server too: `wp_insert_term()` refuses an
			// empty name. Declaring it here means the actor finds out before the request.
			isValid: { required: true },
		},
		{
			id: 'slug',
			type: 'text',
			label: __('Slug', 'admin-redesign-exploration'),
			Edit: 'text',
			description: __('Leave empty to let WordPress derive one from the name.', 'admin-redesign-exploration'),
		},
	];

	/*
	 * Only where there is something to pick from: a hierarchical taxonomy above the server's element
	 * cap ships no options, and a parent control with nothing in it is a question with no answers.
	 * The classic table stays the escape hatch for reparenting on a taxonomy that large — which is
	 * what `parentElementsCapped` is for on the panel's notice.
	 */
	if (CONFIG.hierarchical && CONFIG.parentElements.length > 0) {
		fields.push({
			id: 'parent',
			type: 'text',
			label: __('Parent', 'admin-redesign-exploration'),
			// `adaptiveSelect` is a plain select up to ten options and a searchable combobox beyond
			// it, which is exactly the shape of this control's problem: some taxonomies have four
			// terms and some have two hundred.
			Edit: 'adaptiveSelect',
			elements: parentOptions(termId),
		});
	}

	fields.push({
		id: 'description',
		type: 'text',
		label: __('Description', 'admin-redesign-exploration'),
		// Four rows: enough that a couple of sentences are visible at once, short enough that the
		// actions row stays in view in a 480px panel.
		Edit: { control: 'textarea', rows: 4 },
		description: __('Shown on the term archive by themes that display it.', 'admin-redesign-exploration'),
	});

	/*
	 * The taxonomy's own data, last: the four fields above are what an editor most likely opened the
	 * form to change, and they are the ones core's own screen has. Pushing a project's meta above
	 * them would reorder a form people already know.
	 */
	getEditableMetaEntries(item).forEach((entry) => {
		fields.push({
			id: entry.fieldId,
			type: entry.subtype === 'attachment' ? 'media' : (entry.type ?? 'text'),
			label: entry.label,
			description: entry.description || undefined,
			/*
			 * A boolean's two elements ('1' / '0') are for the list's filter. Its control is a
			 * toggle holding a real boolean, which no element matches, so passing them here would
			 * fail the form's "one of the elements" check and keep Save disabled.
			 */
			elements: entry.type !== 'boolean' && entry.elements.length > 0 ? entry.elements : undefined,
			Edit: metaControl(entry, item),
		});
	});

	return fields;
}

/**
 * The draft the form starts from.
 *
 * Every value is a string, including the parent: a select's value is a string, and coercing at the
 * request boundary in one place beats a form whose fields disagree about their own types.
 *
 * @param {object|null} item The row being edited, or null when creating.
 * @returns {object} Draft.
 */
function draftFromItem(item) {
	const draft = {
		name: item?.name ?? '',
		slug: item?.slug ?? '',
		parent: String(item?.parentId ?? 0),
		description: item?.description ?? '',
	};

	/*
	 * Meta is typed rather than stringified, because the rich controls are: the switch wants a real
	 * boolean and the number inputs emit real numbers. That also makes the diff in `requestBody()`
	 * honest — a draft of `12` against a loaded `'12'` would otherwise read as a change on every
	 * save. The row already carries every value, keyed by field id.
	 */
	getEditableMetaEntries(item).forEach((entry) => {
		draft[entry.fieldId] = metaDraftValue(entry, item?.meta?.[entry.fieldId]);
	});

	return draft;
}

/**
 * The request body: the keys that differ from where the form started.
 *
 * On a create there is nothing to differ from, so everything the actor filled in is sent — minus the
 * empties, so WordPress derives the slug rather than being handed a blank one to honour.
 *
 * @param {object}      draft  Current draft.
 * @param {object|null} loaded The draft as it opened, or null on a create.
 * @returns {object} Request body.
 */
function requestBody(draft, loaded, metaKeys) {
	const body = {};
	const meta = {};

	Object.keys(draft).forEach((key) => {
		const value = draft[key];

		if (loaded) {
			if (String(value) === String(loaded[key])) {
				return;
			}
		} else if (value === '' || (key === 'parent' && String(value) === '0')) {
			// A create sends only what was answered: an empty slug is "derive one", and a parent of
			// zero is the default core already applies.
			return;
		}

		/*
		 * Meta goes into ONE nested object under the key core exposes it as, which is why the map
		 * exists at all: `show_in_rest['name']` may differ from both the meta key and this form's
		 * field id, and only the server knows.
		 */
		if (metaKeys[key] !== undefined) {
			meta[metaKeys[key]] = value;
			return;
		}

		body[key] = 'parent' === key ? parseInt(value, 10) || 0 : value;
	});

	if (Object.keys(meta).length) {
		body.meta = meta;
	}

	return body;
}

/**
 * The form's state and its one write, without any chrome around them.
 *
 * Shared by the add/edit form below (the split view's pane and the table's drawer) and by the
 * single term editor on `term.php`, which puts the same fields in a settings section and saves
 * them from the page's save bar. One field list, one draft, one request body: two copies would be
 * two places for the taxonomy's rules to drift apart.
 *
 * @param {object|null} item The row being edited, or null to create.
 * @returns {object} `{ draft, fields, form, validity, isValid, isDirty, isCreate, onChange, save, rebase }`.
 */
export function useTermForm(item) {
	const isCreate = !item?.id;

	const [draft, setDraft] = useState(() => draftFromItem(item));
	// The values the form opened with, so the save can send only what moved. Null on a create, which
	// is what `requestBody()` reads to mean "send everything that was filled in".
	const [loaded, setLoaded] = useState(() => (isCreate ? null : draftFromItem(item)));

	/*
	 * Field id -> the key core exposes that meta under. `show_in_rest['name']` may differ from the
	 * meta key, so the map is the server's answer and not something derivable here.
	 */
	const metaKeys = useMemo(
		() =>
			Object.fromEntries(
				getEditableMetaEntries(item).map((entry) => [entry.fieldId, entry.restKey]),
			),
		[item],
	);

	const fields = useMemo(() => {
		/**
		 * The term form's field definitions.
		 *
		 * Field ids are core REST body keys — a field added here is written to that key — except a
		 * meta field id, which is folded into the nested `meta` object under its own `restKey`.
		 *
		 * @param {Array}  fields  Field definitions.
		 * @param {object} context `{ taxonomy, config, item }`.
		 */
		return applyFilters('adminRedesign.termFormFields', buildFields(item), {
			taxonomy: CONFIG.taxonomy,
			config: CONFIG,
			item,
		});
	}, [item]);

	const form = useMemo(() => {
		const known = fields.map((field) => field.id);

		/**
		 * The term form's layout.
		 *
		 * One continuous stack of inline controls. A consumer that genuinely wants `panel` popovers
		 * or cards can say so here.
		 *
		 * @param {object} form    DataForm form config.
		 * @param {object} context `{ taxonomy, config }`.
		 */
		return applyFilters(
			'adminRedesign.termForm',
			{
				layout: REGULAR_LAYOUT,
				// Driven by the field list rather than a literal, so a field a filter added is in
				// the form without the filter having to describe the layout too.
				fields: known.map(regular),
			},
			{ taxonomy: CONFIG.taxonomy, config: CONFIG },
		);
	}, [fields]);

	const { isValid, validity } = useFormValidity(draft, fields, form);

	/*
	 * Whether the draft holds anything a save would send — the same question `requestBody()`
	 * answers, so "dirty" and "a save would change something" can never disagree.
	 */
	const isDirty = useMemo(
		() => Object.keys(requestBody(draft, loaded, metaKeys)).length > 0,
		[draft, loaded, metaKeys],
	);

	const onChange = useCallback((edits) => {
		setDraft((current) => ({ ...current, ...edits }));
	}, []);

	/**
	 * Write what changed. Resolves with `{ row, name }`, or with null when an edit had nothing to
	 * send; rejects with core's error.
	 */
	const save = useCallback(async () => {
		const data = requestBody(draft, loaded, metaKeys);

		if (!isCreate && !Object.keys(data).length) {
			return null;
		}

		const saved = await apiFetch({
			path: isCreate ? collectionPath() : itemPath(item.id),
			method: 'POST',
			data,
		}).catch((error) => {
			// Core's messages arrive texturized ("The slug &#8220;news&#8221; is already in use").
			throw error?.message ? { ...error, message: decodeEntities(error.message) } : error;
		});
		const row = rowFromTerm(saved);

		// The row's name, not core's: core returns it HTML-escaped (`&amp;`).
		return { row, name: row?.name || draft.name };
	}, [draft, loaded, metaKeys, isCreate, item]);

	/**
	 * Start over from a row: the draft and the baseline both become its values. What a form that
	 * stays on screen after a save calls, so the next save diffs against what was stored.
	 */
	const rebase = useCallback((next) => {
		setDraft(draftFromItem(next));
		setLoaded(draftFromItem(next));
	}, []);

	return { draft, fields, form, validity, isValid, isDirty, isCreate, onChange, save, rebase };
}

/**
 * The form's body: a failure, the parent-picker notice, and the fields.
 *
 * @param {object}   props                  Component props.
 * @param {object}   props.state            What `useTermForm()` returned.
 * @param {string}   [props.failure]        The last write's error, if any.
 * @param {Function} [props.onClearFailure] Dismiss the error.
 * @returns {object} The body.
 */
export const TermFormBody = ({ state, failure, onClearFailure }) => (
	<>
		{!!failure && (
			<Notice status="error" isDismissible={false} onRemove={onClearFailure}>
				{failure}
			</Notice>
		)}

		{CONFIG.hierarchical && CONFIG.parentElementsCapped && (
			<Notice status="info" isDismissible={false}>
				{__(
					'This taxonomy has too many terms to offer a parent picker here. Use the classic term table to change a term’s parent.',
					'admin-redesign-exploration',
				)}
			</Notice>
		)}

		<DataForm
			data={state.draft}
			fields={state.fields}
			form={state.form}
			onChange={state.onChange}
			validity={state.validity}
		/>
	</>
);

/**
 * The add/edit form, rendered inside the drawer.
 *
 * @param {object}      props             Component props.
 * @param {object|null} props.item        The row being edited, or null to create.
 * @param {Function}    props.onSaved     Called as `(row, message)` after a successful write.
 * @param {Function}    props.onCancel    Called when the actor backs out.
 * @param {Function}    [props.onError]   Called with a human-readable failure message.
 * @param {Function}    [props.onDeleted] Called after the term this form was editing is deleted.
 * @param {Function}    [props.notifySuccess] Success snackbar dispatcher, for the delete.
 * @param {Function}    [props.notifyError]   Error snackbar dispatcher, for the delete.
 * @returns {object} The form.
 */
const TermForm = ({
	item,
	onSaved,
	onCancel,
	onError,
	onDeleted,
	notifySuccess,
	notifyError,
	onDirtyChange,
}) => {
	const state = useTermForm(item);
	const { isCreate, isValid, isDirty, save } = state;
	const [isSaving, setIsSaving] = useState(false);
	const [failure, setFailure] = useState('');
	const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

	/*
	 * Offered only where the row says it is possible. `canDelete()` is the taxonomy's capability and
	 * `isDefault` is the one term `wp_delete_term()` refuses — the same two conditions the row's own
	 * Delete action gates on, so the two paths agree about what can be deleted.
	 */
	const canDeleteThis =
		!isCreate && canDelete() && !!item?.id && item?.isDefault !== true && !!onDeleted;

	// Reported up so the split view can ask before a row click throws the draft away.
	useEffect(() => {
		onDirtyChange?.(isDirty);
	}, [isDirty, onDirtyChange]);

	// An unmounted form holds no draft.
	useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

	const onSubmit = useCallback(
		(event) => {
			event.preventDefault();

			if (!isValid || isSaving) {
				return;
			}

			if (!isCreate && !isDirty) {
				onCancel?.();
				return;
			}

			setIsSaving(true);
			setFailure('');

			save()
				.then((result) => {
					onSaved(
						result?.row ?? null,
						isCreate
							? sprintf(
									/* translators: %s: term name. */
									__('Added “%s”.', 'admin-redesign-exploration'),
									result?.name,
								)
							: sprintf(
									/* translators: %s: term name. */
									__('Saved “%s”.', 'admin-redesign-exploration'),
									result?.name,
								),
						{ isCreate },
					);
				})
				.catch((error) => {
					const message =
						error?.message ??
						(isCreate
							? __('This term could not be added.', 'admin-redesign-exploration')
							: __('This term could not be saved.', 'admin-redesign-exploration'));

					setFailure(message);
					onError?.(message);
				})
				.finally(() => setIsSaving(false));
		},
		[isCreate, isDirty, isValid, isSaving, save, onCancel, onError, onSaved],
	);

	return (
		<form className="admin-redesign__quick-edit" onSubmit={onSubmit} noValidate>
			{/*
			 * The scrolling region and the actions row are separate children so the panel's CSS can
			 * pin the row as a non-scrolling footer — the form scrolls, the buttons do not.
			 */}
			<div className="admin-redesign__quick-edit-body">
				<TermFormBody state={state} failure={failure} onClearFailure={() => setFailure('')} />
			</div>

			{/*
			 * The footer spans the pane and its actions sit at the two ends of it: Save and Cancel
			 * on the trailing edge, where a form's actions belong and where the eye already goes to
			 * finish; Delete on the leading edge, a footer's width away, because the one
			 * irreversible action on the screen should not be a slip away from the one an actor
			 * presses without looking — and there is no trash to undo it from.
			 */}
			<Flex className="admin-redesign__quick-edit-actions" justify="space-between">
				<FlexItem>
					{canDeleteThis && (
						<Button
							variant="tertiary"
							isDestructive
							onClick={() => setIsConfirmingDelete(true)}
							disabled={isSaving}
						>
							{__('Delete', 'admin-redesign-exploration')}
						</Button>
					)}
				</FlexItem>
				<FlexItem>
					<Flex gap={2} justify="flex-end">
						{/*
						 * The same button system as quick edit's drawer footer (`@wordpress/ui`
						 * outline + solid), so the two drawers' actions look like one product.
						 */}
						<FlexItem>
							<UIButton
								variant="outline"
								tone="neutral"
								onClick={onCancel}
								disabled={isSaving}
							>
								{__('Cancel', 'admin-redesign-exploration')}
							</UIButton>
						</FlexItem>
						<FlexItem>
							<UIButton
								variant="solid"
								type="submit"
								loading={isSaving}
								disabled={!isValid || isSaving}
							>
								{isCreate ? __('Add', 'admin-redesign-exploration') : __('Save', 'admin-redesign-exploration')}
							</UIButton>
						</FlexItem>
					</Flex>
				</FlexItem>
			</Flex>

			{/*
			 * The row action's own modal body, not a second confirmation of this form's own: a term
			 * deletion costs the same thing wherever it is asked for, and it says so once — see
			 * `delete-modal.jsx`.
			 */}
			{isConfirmingDelete && (
				<Modal
					title={__('Delete term', 'admin-redesign-exploration')}
					onRequestClose={() => setIsConfirmingDelete(false)}
					size="small"
				>
					<DeleteModal
						items={[item]}
						closeModal={() => setIsConfirmingDelete(false)}
						onRefresh={onDeleted}
						notifySuccess={notifySuccess}
						notifyError={notifyError}
					/>
				</Modal>
			)}
		</form>
	);
};

export default TermForm;
