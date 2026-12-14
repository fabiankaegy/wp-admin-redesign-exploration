/**
 * Quick edit as a DataForm — the fields worth changing without opening the editor.
 *
 * Everything here is derived from the config payload, so one built form serves every registered
 * post type: the statuses come from the site's registered statuses, the taxonomy controls come
 * from the taxonomies the post type actually has, the meta controls come from the keys the post
 * type registers for REST, and a post type with neither simply has fewer fields at the end of the
 * form.
 *
 * Meta controls are chosen by the SAME subtype the cell renders from, so the two halves of a field
 * agree: a value shown as a swatch is edited with a colour picker, one shown as a link gets a URL
 * input, one shown as a date gets a date picker, a boolean gets a switch. A field that reads one way
 * and edits another is two fields wearing one label.
 *
 * The draft is re-read from `GET /wp/v2/{restBase}/{id}?context=edit` on open rather than taken
 * from the list row. Two reasons: the row carries a rendered title and no slug, and the row is a
 * page fetched at some earlier point — re-reading means the panel never saves a stale value over
 * somebody else's edit. The save then sends ONLY the keys that changed, so a field this form does
 * not offer cannot be cleared by a form that never showed it.
 *
 * Not offered, deliberately:
 *
 * - **Author.** There is no cheap element source — the config ships no user list, because a site
 *   with 4,000 contributors cannot serialize them into a script tag — and a typeahead that owns
 *   its own search is a bigger thing than this panel. Better absent than half-built.
 * - **Parent**, on hierarchical types, for the same reason: a numeric ID input is not an editing
 *   affordance, it is a database field with a label.
 * - **Taxonomies above the term cap.** A taxonomy with more than 250 terms ships no element list,
 *   so it gets no control here either; a token field with no suggestions is a spelling test.
 * - **Meta this actor cannot write on this row.** Left out rather than disabled — see
 *   `editableMeta()`.
 *
 * Attachment fields ARE offered here, unlike in the table's inline cells: a media modal launched
 * from a 120px table column is a modal in a 120px table column, whereas this panel has room for a
 * thumbnail and two buttons. See `media-control.jsx`.
 */

import { __, sprintf } from '@wordpress/i18n';
import { useState, useCallback, useMemo, useEffect } from '@wordpress/element';
import { Notice, Spinner } from '@wordpress/components';
import { useInstanceId } from '@wordpress/compose';
import { Button, Drawer } from '@wordpress/ui';
import { DataForm, useFormValidity } from '@wordpress/dataviews';
import { applyFilters } from '@wordpress/hooks';
import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';

import {
	CONFIG,
	getAssignableStatuses,
	getMetaEntries,
	getTaxonomyEntries,
	itemPath,
} from './config';
import { canEditMeta } from '../../admin-shared/meta-fields';
import { getViewConfig } from './layouts';
import { metaControl, metaDraftValue, usesElements } from '../../admin-shared/meta-form';
import { renderedTitle } from './fields';
import useSaveRow from './save-row';

/**
 * Taxonomies this form offers a control for: the ones whose whole term list is already in the
 * payload, so the control has something to suggest.
 *
 * @returns {Array} Taxonomy entries.
 */
function editableTaxonomies() {
	return getTaxonomyEntries().filter((entry) => entry.elements.length > 0);
}

/**
 * Meta keys this form offers a control for: the ones the server said THIS actor may write on THIS
 * row.
 *
 * Row-scoped, not screen-scoped, because `edit_post_meta` maps through `edit_post` on the
 * individual post as well as the key's own `auth_callback` — so the answer genuinely differs
 * between two rows of the same list. A key the actor cannot write is left out of the form
 * entirely rather than rendered disabled: a form exists to be filled in, and a dead control in one
 * is a question with no answer.
 *
 * @param {object} item The row being edited.
 * @returns {Array} Meta entries.
 */
function editableMeta(item) {
	return getMetaEntries().filter((entry) => entry.editable && canEditMeta(item, entry.fieldId));
}

/**
 * The fields the form edits.
 *
 * Field ids are the core REST body keys, so the diff that becomes the request body needs no
 * mapping table. Taxonomy values are term IDs as STRINGS — the `array` control's validity rule
 * requires strings — and are coerced back to integers at the request boundary.
 *
 * Meta is the one exception, and it has to be: core exposes meta under a single nested `meta`
 * object, so a flat form field cannot BE the body key. Each one keeps its DataViews field id here
 * and is folded into `body.meta` under its own `restKey` at the request boundary — see
 * `changedKeys()`.
 *
 * @param {object} item The row being edited.
 * @returns {Array} DataViews field definitions.
 */
function buildFields(item) {
	const fields = [
		{
			id: 'title',
			type: 'text',
			label: __('Title', 'admin-redesign-exploration'),
			Edit: 'text',
		},
		{
			id: 'slug',
			type: 'text',
			label: __('Slug', 'admin-redesign-exploration'),
			Edit: 'text',
			description: __('Leave empty to let WordPress derive one from the title.', 'admin-redesign-exploration'),
		},
		{
			id: 'status',
			type: 'text',
			label: __('Status', 'admin-redesign-exploration'),
			Edit: 'select',
			elements: getAssignableStatuses(),
		},
		{
			id: 'date',
			type: 'datetime',
			label: __('Date', 'admin-redesign-exploration'),
			/*
			 * `compact` drops the always-open month calendar and leaves the `datetime-local`
			 * input on its own. The full calendar is ~300px of permanently expanded chrome for a
			 * field most quick edits never touch, and in a 480px panel it pushed everything below
			 * it off screen. The browser's own date picker is one click away from the input.
			 */
			Edit: { control: 'datetime', compact: true },
		},
	];

	editableTaxonomies().forEach((entry) => {
		fields.push({
			id: entry.restBase,
			type: 'array',
			label: entry.label,
			Edit: 'array',
			elements: entry.elements.map((element) => ({
				value: String(element.id ?? element.value),
				label: element.label,
			})),
		});
	});

	editableMeta(item).forEach((entry) => {
		fields.push({
			id: entry.fieldId,
			/*
			 * `text` for every meta field, whatever control it uses. The control is what makes the
			 * input rich; the TYPE is what DataViews validates against, and a strict one here would
			 * be a trap: a row whose `source_url` already holds a bad value would fail validation
			 * and lock the whole panel — including the title — over a field nobody touched. Only
			 * keys the actor actually edits should be able to block a save, and the control's own
			 * input validity already tells them what is wrong.
			 */
			type: 'text',
			label: entry.label,
			...(entry.description ? { description: entry.description } : {}),
			Edit: metaControl(entry, item),
			...(usesElements(entry)
				? {
						elements: [
							{ value: '', label: __('— Select —', 'admin-redesign-exploration') },
							...entry.elements.map((element) => ({
								value: String(element.value),
								label: element.label,
							})),
						],
					}
				: {}),
		});
	});

	return fields;
}

/**
 * The only layout this panel uses.
 *
 * `regular` means the control is rendered in place with its label above it. The alternative,
 * `panel`, renders each field as a BUTTON that opens a popover to edit it — which is the right
 * trade in the editor sidebar, where vertical space is scarce and most fields are rarely touched,
 * and the wrong one here: a drawer exists to put a handful of controls in front of someone who
 * came to change them. Two clicks per field is not a quick edit. `card`, the other alternative,
 * wraps fields in titled sub-surfaces — the right trade for a settings screen with named
 * sections, and the wrong one for a form this short: one continuous form reads faster in a 480px
 * drawer than a stack of titled boxes holding a field or two each.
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
 * The form's own flat field list, used when the entity view configuration has nothing usable.
 *
 * One continuous form rather than titled sub-surfaces: a form this short gains nothing from
 * sectioning, and a narrow drawer reads faster as a single stack the eye can run down than as a
 * set of named boxes to scan past. Order is identity first, then publishing, then taxonomies —
 * roughly the order an actor decides them in.
 *
 * @param {string[]} taxonomyIds Field ids of the taxonomy controls.
 * @param {string[]} metaIds     Field ids of the meta controls.
 * @returns {object} DataForm form config.
 */
function baseForm(taxonomyIds, metaIds) {
	return {
		layout: REGULAR_LAYOUT,
		fields: [
			regular('title'),
			regular('slug'),
			regular('status'),
			regular('date'),
			...taxonomyIds.map(regular),
			// Last: the post type's own data is what the actor most likely opened the panel to
			// change, but it is also the part core's own form config has no opinion about, and
			// pushing it above the publishing fields would reorder a panel people already know.
			...metaIds.map(regular),
		],
	};
}

/**
 * Every leaf field id a form config references.
 *
 * @param {Array} entries `form.fields` entries.
 * @returns {string[]} Field ids.
 */
function formLeafIds(entries) {
	return (entries ?? []).flatMap((entry) => {
		if (typeof entry === 'string') {
			return [entry];
		}

		return entry?.children ? formLeafIds(entry.children) : [entry?.id].filter(Boolean);
	});
}

/**
 * Prune a form config down to the fields this form actually has.
 *
 * WordPress 7.1's entity view configuration always ships a `form`, and core's default one is the
 * EDITOR sidebar's layout: it names `featured_media`, `password`, `sticky`, `revisions` and other
 * ids that mean nothing here. DataForm silently skips a field with no definition, so an unpruned
 * core form would still shape the field order around ids that render as nothing.
 *
 * @param {Array}    entries `form.fields` entries.
 * @param {string[]} known   Field ids this form defines.
 * @returns {Array} Pruned entries.
 */
function pruneForm(entries, known) {
	return (entries ?? []).reduce((kept, entry) => {
		if (typeof entry === 'string') {
			return known.includes(entry) ? [...kept, entry] : kept;
		}

		if (entry?.children) {
			const children = pruneForm(entry.children, known);

			// A group whose every field was pruned away contributes nothing once flattened —
			// drop it now rather than hand flattenFields an empty branch.
			return children.length ? [...kept, { ...entry, children }] : kept;
		}

		return known.includes(entry?.id) ? [...kept, entry] : kept;
	}, []);
}

/**
 * Flatten a form config to a single-level list of inline controls, dropping whatever grouping and
 * layout it carried.
 *
 * This is what keeps a borrowed form's structure from bringing popovers — or sections — with it.
 * Core's default post-type form is `{ layout: { type: 'panel' }, fields: [ … ] }`, and DataForm's
 * layout is INHERITED: an entry with no `layout` of its own takes the form's, so adopting that
 * form verbatim turns every field into a button that opens a popover. Individual entries carry
 * their own overrides too — core's `excerpt` is `{ type: 'panel' }` and its `status` child is
 * `labelPosition: 'none'`, which would render a control with no label at all. Groups fare no
 * better here: rendering them as sections would import the EDITOR SIDEBAR's grouping into a panel
 * that is meant to read as one continuous form.
 *
 * So neither the layout nor the grouping is negotiated: what is taken from a borrowed form is
 * which fields appear and in what order. A group entry contributes its own (recursively
 * flattened) children in its place; the group's id, label and description are dropped along with
 * it. How the surviving fields are RENDERED is this panel's decision.
 *
 * @param {Array} entries `form.fields` entries.
 * @returns {Array} Flat list of leaf entries with `regular` layouts throughout.
 */
function flattenFields(entries) {
	return (entries ?? []).flatMap((entry) => {
		if (typeof entry === 'string') {
			return [regular(entry)];
		}

		if (entry?.children) {
			return flattenFields(entry.children);
		}

		return [
			{
				...regular(entry?.id),
				...(entry?.label ? { label: entry.label } : {}),
				...(entry?.description ? { description: entry.description } : {}),
			},
		];
	});
}

/**
 * The form layout: the entity view configuration's field selection, flattened to this panel's one
 * continuous form — or this form's own field list when the configuration prunes to nothing.
 *
 * Fields the configuration omitted lead rather than trail. Core's `form` is the EDITOR SIDEBAR's
 * layout, and it leaves out the title because the editor has a separate title area; a quick-edit
 * panel has no such area, so what that form omitted is not a set of extras, it is the fields the
 * form had no reason to mention. Burying them under the site's sidebar ordering would put the
 * title — the row's identity — at the bottom of the panel.
 *
 * @param {string[]} known       Field ids this form defines.
 * @param {string[]} taxonomyIds Field ids of the taxonomy controls.
 * @param {string[]} metaIds     Field ids of the meta controls.
 * @returns {object} DataForm form config.
 */
function resolveForm(known, taxonomyIds, metaIds) {
	const configForm = getViewConfig().form;
	const pruned = pruneForm(configForm?.fields, known);

	if (!pruned.length) {
		return baseForm(taxonomyIds, metaIds);
	}

	const covered = formLeafIds(pruned);
	const missing = known.filter((id) => !covered.includes(id));

	return {
		// Always this panel's regular layout, never the configuration's — see flattenFields().
		layout: REGULAR_LAYOUT,
		fields: flattenFields([...missing, ...pruned]),
	};
}

/**
 * Flatten a fetched record into the draft the form edits.
 *
 * @param {object} record Core REST post record, fetched with `context=edit`.
 * @param {object} item   The row being edited.
 * @returns {object} Draft.
 */
function draftFromRecord(record, item) {
	const draft = {
		title: record?.title?.raw ?? '',
		slug: record?.slug ?? '',
		status: record?.status ?? 'draft',
		date: record?.date ?? '',
	};

	editableTaxonomies().forEach((entry) => {
		const terms = record?.[entry.restBase];

		draft[entry.restBase] = Array.isArray(terms) ? terms.map(String) : [];
	});

	editableMeta(item).forEach((entry) => {
		draft[entry.fieldId] = metaDraftValue(entry, record?.meta?.[entry.restKey]);
	});

	return draft;
}

/**
 * The keys that actually changed, as a core REST body.
 *
 * Only the diff, so a field this form does not offer cannot be cleared by a save that never
 * showed it — and a slug the actor did not touch is never resent, which would regenerate a URL
 * the site may have published.
 *
 * @param {object}   draft       Current draft.
 * @param {object}   loaded      The draft as loaded.
 * @param {string[]} taxonomyIds Field ids of the taxonomy controls.
 * @param {object}   metaKeys    Meta field id → the key it is exposed under in a REST post body.
 * @returns {object} REST body.
 */
function changedKeys(draft, loaded, taxonomyIds, metaKeys) {
	const body = {};

	Object.keys(draft).forEach((key) => {
		const isTaxonomy = taxonomyIds.includes(key);
		const next = draft[key];
		const previous = loaded[key];

		/*
		 * Meta collapses into one nested object, because that is the only shape core's post
		 * endpoint accepts — and only the keys that changed go into it, so a save cannot clear a
		 * meta value this form never showed.
		 */
		if (metaKeys[key]) {
			if (next !== previous) {
				body.meta = { ...body.meta, [metaKeys[key]]: next };
			}

			return;
		}

		if (isTaxonomy) {
			const a = (Array.isArray(next) ? next : []).map(String);
			const b = (Array.isArray(previous) ? previous : []).map(String);

			if (a.length === b.length && a.every((value, index) => value === b[index])) {
				return;
			}

			// Strings on the way in, integers on the way out: core's REST schema types these as
			// integers, and the `array` control's validity rule requires strings.
			body[key] = a.map((value) => parseInt(value, 10)).filter(Number.isInteger);
			return;
		}

		if (next !== previous) {
			body[key] = next;
		}
	});

	return body;
}

/**
 * The quick-edit form, rendered inside the edit panel.
 *
 * @param {object}   props            Component props.
 * @param {object}   props.item       The row being edited.
 * @param {Function} props.onSaved    Called as `(savedRecord, message)` after a successful write.
 * @param {Function} props.onCancel   Called when the actor backs out.
 * @param {Function} [props.onError]  Called with a human-readable failure message.
 * @returns {object} The form.
 */
const QuickEditForm = ({ item, onSaved, onCancel, onError }) => {
	const [draft, setDraft] = useState(null);
	const [loaded, setLoaded] = useState(null);
	const [isSaving, setIsSaving] = useState(false);
	const [failure, setFailure] = useState('');
	const saveRow = useSaveRow();

	const taxonomyIds = useMemo(() => editableTaxonomies().map((entry) => entry.restBase), []);

	const metaEntries = useMemo(() => editableMeta(item), [item]);
	const metaIds = useMemo(() => metaEntries.map((entry) => entry.fieldId), [metaEntries]);

	/*
	 * Field id -> the key core exposes that meta under. `show_in_rest['name']` may differ from the
	 * meta key, so the map is the server's answer and not something derivable here.
	 */
	const metaKeys = useMemo(
		() => Object.fromEntries(metaEntries.map((entry) => [entry.fieldId, entry.restKey])),
		[metaEntries],
	);

	const fields = useMemo(() => {
		/**
		 * The quick-edit panel's field definitions.
		 *
		 * Field ids are core REST body keys — a field added here is written to that key, so a
		 * `meta` field id emits a nested partial and is sent as `meta`.
		 *
		 * @param {Array}  fields  Field definitions.
		 * @param {object} context `{ postType, config }`.
		 */
		return applyFilters('adminRedesign.quickEditFields', buildFields(item), {
			postType: CONFIG.postType,
			config: CONFIG,
		});
	}, [item]);

	const form = useMemo(() => {
		const known = fields.map((field) => field.id);

		/**
		 * The quick-edit panel's form layout.
		 *
		 * Runs LAST, after the entity view configuration has been pruned to the fields that exist
		 * and flattened to inline controls — so the incoming value is a flat `regular` form, one
		 * continuous stack with no sections, and a consumer that genuinely wants `panel` popovers
		 * (or cards, or a `row`) can still say so. That is a deliberate opt-in rather than
		 * something inherited from a form written for the editor sidebar.
		 *
		 * @param {object} form    DataForm form config.
		 * @param {object} context `{ postType, config }`.
		 */
		return applyFilters(
			'adminRedesign.quickEditForm',
			resolveForm(known, taxonomyIds, metaIds),
			{ postType: CONFIG.postType, config: CONFIG },
		);
	}, [fields, taxonomyIds, metaIds]);

	/*
	 * Re-read on open. `context=edit` is what carries `title.raw` and the slug; a view-context
	 * response has neither.
	 *
	 * Keyed on the whole `item`, not `item.id`: the draft now also reads the row's own
	 * `metaEditable`. That is safe rather than a refetch loop because the row IS the panel's open
	 * state in content.jsx — one `setEditing(item)` per open, so the reference holds still for as
	 * long as the panel is on screen.
	 */
	useEffect(() => {
		let active = true;

		setDraft(null);
		setLoaded(null);

		apiFetch({ path: addQueryArgs(itemPath(item.id), { context: 'edit' }) })
			.then((record) => {
				if (!active) {
					return;
				}

				const next = draftFromRecord(record, item);

				/* eslint-disable promise/no-callback-in-promise -- React state setters, not
				   node-style callbacks: settling the fetch is exactly when the freshly loaded
				   record should reach state. */
				setDraft(next);
				setLoaded(next);
				/* eslint-enable promise/no-callback-in-promise */
			})
			.catch((error) => {
				if (active) {
					setFailure(error?.message ?? __('This item could not be loaded.', 'admin-redesign-exploration'));
				}
			});

		return () => {
			active = false;
		};
	}, [item]);

	const { isValid, validity } = useFormValidity(draft ?? {}, fields, form);

	const onChange = useCallback((edits) => {
		setDraft((current) => ({ ...current, ...edits }));
	}, []);

	/*
	 * Edits live only in this component until Save, so closing the drawer (Cancel, Escape, the
	 * backdrop, a swipe) discards them without a prompt. Leaving the page is the one exit that
	 * would lose them unannounced, so that asks first.
	 */
	const isDirty = useMemo(
		() =>
			!!draft &&
			!!loaded &&
			Object.keys(changedKeys(draft, loaded, taxonomyIds, metaKeys)).length > 0,
		[draft, loaded, taxonomyIds, metaKeys],
	);

	useEffect(() => {
		if (!isDirty) {
			return undefined;
		}

		const warn = (event) => {
			event.preventDefault();
			event.returnValue = '';
		};

		window.addEventListener('beforeunload', warn);

		return () => window.removeEventListener('beforeunload', warn);
	}, [isDirty]);

	const onSubmit = useCallback(
		(event) => {
			event.preventDefault();

			if (!draft || !loaded || !isValid || isSaving) {
				return;
			}

			const data = changedKeys(draft, loaded, taxonomyIds, metaKeys);

			if (!Object.keys(data).length) {
				onCancel?.();
				return;
			}

			setIsSaving(true);
			setFailure('');

			saveRow({ id: item.id, ...data })
				.then((saved) => {
					onSaved(
						saved,
						sprintf(
							/* translators: %s: item title. */
							__('Saved “%s”.', 'admin-redesign-exploration'),
							draft.title || __('(no title)', 'admin-redesign-exploration'),
						),
						item.id,
					);
				})
				.catch((error) => {
					const message =
						error?.message ?? __('This item could not be saved.', 'admin-redesign-exploration');

					setFailure(message);
					onError?.(message);
				})
				.finally(() => setIsSaving(false));
		},
		[
			draft,
			loaded,
			taxonomyIds,
			metaKeys,
			isValid,
			isSaving,
			item.id,
			onCancel,
			onError,
			onSaved,
			saveRow,
		],
	);

	const formId = useInstanceId(QuickEditForm, 'admin-redesign-quick-edit-form');
	const title = sprintf(
		/* translators: %s: item title. */
		__('Quick edit: %s', 'admin-redesign-exploration'),
		renderedTitle(item) || __('(no title)', 'admin-redesign-exploration'),
	);

	const header = (
		<Drawer.Header>
			<Drawer.Title>{title}</Drawer.Title>
			<Drawer.CloseIconButton />
		</Drawer.Header>
	);

	if (!draft) {
		return (
			<>
				{header}
				<Drawer.Content>
					<div className="admin-redesign__quick-edit-state">
						{failure ? (
							<Notice status="error" isDismissible={false}>
								{failure}
							</Notice>
						) : (
							<Spinner />
						)}
					</div>
				</Drawer.Content>
			</>
		);
	}

	return (
		<>
			{header}
			<Drawer.Content>
				{/*
				 * The footer's Save sits outside the form and submits it through `form={ formId }`,
				 * so Enter in a text field saves too.
				 */}
				<form
					id={formId}
					className="admin-redesign-quick-edit-form"
					onSubmit={onSubmit}
					noValidate
				>
					{!!failure && (
						<Notice status="error" isDismissible={false}>
							{failure}
						</Notice>
					)}

					<DataForm
						data={draft}
						fields={fields}
						form={form}
						onChange={onChange}
						validity={validity}
					/>
				</form>
			</Drawer.Content>
			<Drawer.Footer>
				{/* `Drawer.Action` closes the drawer: Cancel discards the local edits. */}
				<Drawer.Action variant="outline" tone="neutral" disabled={isSaving}>
					{__('Cancel', 'admin-redesign-exploration')}
				</Drawer.Action>
				<Button
					type="submit"
					form={formId}
					variant="solid"
					loading={isSaving}
					disabled={!isValid || isSaving}
				>
					{__('Save', 'admin-redesign-exploration')}
				</Button>
			</Drawer.Footer>
		</>
	);
};

export default QuickEditForm;
