/**
 * The Media screen's fields.
 *
 * Almost all of them are core's: WordPress registers the attachment's fields (thumbnail, title, alt
 * text, caption, description, file name, type, size, dimensions, author, dates, attached to) in its
 * entity fields registry, with the cells and the form controls that go with them. This screen reads
 * that registry, so a field another plugin registers for attachments is a column and a form control
 * here with no code.
 *
 * What is added is what the registry does not have: a filter for the kind of file, a filter for
 * attached or not, a field per taxonomy registered on attachments, and a form control per labelled
 * meta key.
 */

import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import { applyFilters } from '@wordpress/hooks';
import { BaseControl, ProgressBar } from '@wordpress/components';
import { Icon, caution, file as fileIcon } from '@wordpress/icons';
import { addQueryArgs } from '@wordpress/url';

import { metaControl } from '../../admin-shared/meta-form';
import { CONFIG, KIND_ELEMENTS, getMetaEntries, kindOf } from './config';
import { isUpload } from './use-uploads';
import { ATTACHED_FIELD, KIND_FIELD, SORTABLE } from './view-url';

/**
 * The tile for a file that is still uploading: its local preview, dimmed, under a progress bar.
 *
 * The bar is indeterminate. The queue reports no byte count, and a bar that estimates one from the
 * number of steps left would jump rather than move.
 *
 * @param {object} props      Component props.
 * @param {object} props.item An upload row.
 * @returns {object} The tile.
 */
function UploadThumbnail({ item }) {
	const { name, previewUrl, status, error } = item.upload;

	return (
		<div className="admin-redesign-media__upload" data-status={status}>
			{previewUrl ? (
				<img className="admin-redesign-media__upload-image" src={previewUrl} alt="" />
			) : (
				<Icon icon={fileIcon} size={24} />
			)}
			<div className="admin-redesign-media__upload-status">
				{status === 'error' ? (
					<>
						<Icon icon={caution} size={20} />
						<span>{error}</span>
					</>
				) : (
					<>
						<span className="admin-redesign-media__upload-name">{name}</span>
						<ProgressBar className="admin-redesign-media__upload-progress" />
					</>
				)}
			</div>
		</div>
	);
}

/**
 * Keep a core field's cell away from an upload row, which is not an attachment yet.
 *
 * @param {object} field A field.
 * @returns {object} The field, safe to render for any row.
 */
function withoutUploads(field) {
	const Render = field.render;

	if (!Render) {
		return field;
	}

	return {
		...field,
		render: (props) => (isUpload(props.item) ? null : <Render {...props} />),
	};
}

/**
 * The fields a taxonomy on attachments gets: a column, a filter and a form control in one.
 *
 * The value is the list of term IDs core's REST response already carries under the taxonomy's REST
 * base, and writing that same list back is how terms are assigned.
 *
 * @param {object} taxonomy `{ restBase, label, canAssign }`.
 * @returns {object} Field.
 */
function taxonomyField({ restBase, label, canAssign }) {
	let request;
	let terms = [];

	return {
		id: restBase,
		type: 'array',
		label,
		enableSorting: false,
		readOnly: !canAssign,
		// IDs as strings: the token control the form edits a list with compares and displays
		// its values as text, and shows a number as the number rather than as its label.
		getValue: ({ item }) => (item?.[restBase] ?? []).map(String),
		// A token is a term's ID when it was picked from the suggestions and its name when it
		// was typed. Anything that is neither is not a term, and is dropped rather than created.
		setValue: ({ value }) => ({
			[restBase]: [].concat(value ?? []).flatMap((token) => {
				const match = terms.find(
					(term) =>
						term.value === String(token) ||
						term.label.toLowerCase() === String(token).trim().toLowerCase(),
				);

				return match ? [Number(match.value)] : [];
			}),
		}),
		// One request, shared by the column, the filter and the form. 100 is the route's
		// ceiling; a taxonomy larger than that still shows and filters by its first hundred.
		getElements: () => {
			request ??= apiFetch({
				path: addQueryArgs(`/wp/v2/${restBase}`, {
					per_page: 100,
					orderby: 'name',
					_fields: 'id,name',
				}),
			}).then((records) => {
				terms = records.map(({ id, name }) => ({ value: String(id), label: name }));

				return terms;
			});

			return request;
		},
		isValid: { elements: true },
		filterBy: { operators: ['isAny'] },
	};
}

/**
 * A form control for one labelled, REST-visible meta key registered on attachments.
 *
 * @param {object} entry A meta entry from the config payload.
 * @returns {object} Field.
 */
function metaField(entry) {
	const types = { boolean: 'boolean', integer: 'integer', number: 'number' };

	return {
		id: entry.fieldId,
		type: types[entry.type] ?? 'text',
		label: entry.label,
		description: entry.description || undefined,
		elements: entry.elements.length > 0 ? entry.elements : undefined,
		enableSorting: false,
		filterBy: false,
		getValue: ({ item }) => item?.meta?.[entry.restKey] ?? '',
		setValue: ({ item, value }) => ({ meta: { ...item?.meta, [entry.restKey]: value } }),
		Edit: metaControl(entry),
	};
}

/**
 * Every field the screen knows.
 *
 * @param {object} options            Options.
 * @param {Array}  options.coreFields Core's registered attachment fields.
 * @returns {Array<object>} Fields.
 */
export default function getFields({ coreFields = [] } = {}) {
	const fields = coreFields.map((field) => {
		if (field.id === 'media_thumbnail') {
			const Render = field.render;

			return {
				...field,
				render: (props) =>
					isUpload(props.item) ? <UploadThumbnail {...props} /> : <Render {...props} />,
			};
		}

		// Core's control for this one draws no label of its own; in a form of labelled fields it
		// would be the one box nobody could name.
		if (field.id === 'attached_to' && field.Edit) {
			const Edit = field.Edit;

			return withoutUploads({
				...field,
				enableSorting: false,
				Edit: (props) => (
					<BaseControl
						__nextHasNoMarginBottom
						className="admin-redesign-media__attached-to"
					>
						<BaseControl.VisualLabel>{field.label}</BaseControl.VisualLabel>
						<Edit {...props} />
					</BaseControl>
				),
			});
		}

		if (field.id === 'title') {
			const Render = field.render;

			return {
				...field,
				enableHiding: false,
				render: (props) =>
					isUpload(props.item) ? props.item.upload.name : <Render {...props} />,
			};
		}

		return withoutUploads({
			...field,
			// The registry says "sortable" for anything it does not say otherwise about, but the
			// REST route orders by a short list.
			enableSorting: SORTABLE.includes(field.id) && field.enableSorting !== false,
		});
	});

	fields.push(
		{
			id: KIND_FIELD,
			type: 'text',
			label: __('Type', 'admin-redesign-exploration'),
			elements: KIND_ELEMENTS,
			enableSorting: false,
			// Always in the filter bar: narrowing to images or to documents is the first thing
			// anybody does in a library with both.
			filterBy: { operators: ['isAny'], isPrimary: true },
			getValue: ({ item }) => kindOf(item?.mime_type),
		},
		{
			id: ATTACHED_FIELD,
			type: 'text',
			label: __('Attachment', 'admin-redesign-exploration'),
			elements: [
				{ value: 'yes', label: __('Attached to a post', 'admin-redesign-exploration') },
				{ value: 'no', label: __('Unattached', 'admin-redesign-exploration') },
			],
			enableSorting: false,
			// A filter only. The "Attached to" column already says which post.
			enableHiding: false,
			filterBy: { operators: ['is'] },
			getValue: ({ item }) => (item?.post ? 'yes' : 'no'),
			render: () => null,
		},
		...CONFIG.taxonomies.map(taxonomyField).map(withoutUploads),
		// An attachment ID stored on an attachment would need a media picker inside the media
		// library; nothing registers one, and the control is not worth it for the case.
		...getMetaEntries()
			.filter((entry) => entry.subtype !== 'attachment')
			.map(metaField),
	);

	/**
	 * Filters the Media screen's fields.
	 *
	 * @param {Array<object>} fields  Fields.
	 * @param {object}        context `{ config }`.
	 */
	return applyFilters('adminRedesign.mediaFields', fields, { config: CONFIG });
}

/**
 * An attachment's title as plain text, whether the record is raw or edited.
 *
 * @param {object} item Attachment.
 * @returns {string} Title.
 */
export function titleOf(item) {
	const title = item?.title;

	return (typeof title === 'string' ? title : (title?.raw ?? title?.rendered)) || '';
}
