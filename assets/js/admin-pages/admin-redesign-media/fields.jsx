/**
 * The Media screen's fields.
 *
 * Almost all of them are core's: WordPress registers the attachment's fields (thumbnail, title, alt
 * text, caption, description, file name, type, size, dimensions, author, dates, attached to) in its
 * entity fields registry, with the cells and the form controls that go with them. This screen reads
 * that registry, so a field another plugin registers for attachments is a column and a form control
 * here with no code.
 *
 * What is added is what the registry does not have: a Format column, a filter for the kind of file, a filter for
 * attached or not, a field per taxonomy registered on attachments, and a form control per labelled
 * meta key.
 */

import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import { memo } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { BaseControl, ProgressBar } from '@wordpress/components';
import { Icon, caution, file as fileIcon, video as videoIcon } from '@wordpress/icons';
import { addQueryArgs, getFilename } from '@wordpress/url';

import { stopRowInteraction } from '../../admin-shared/meta-fields';
import { metaControl } from '../../admin-shared/meta-form';
import { CONFIG, KIND_ELEMENTS, getEditUrl, getMetaEntries, kindOf } from './config';
import { useIsOpenFile } from './open-file';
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
 * A video's tile: its first frame, and the video itself while the pointer is over it.
 *
 * Core's thumbnail draws a generic icon for a video, which makes ten videos ten identical tiles.
 * `preload="metadata"` with a time fragment gets the browser to fetch just enough to paint a frame,
 * so a screen of videos does not download them. Hovering plays it muted, which is how a clip is
 * told from its neighbour without opening either.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Attachment.
 * @returns {object} The tile.
 */
function VideoThumbnail({ item }) {
	return (
		<span className="admin-redesign-media__tile">
			<video
				src={`${item.source_url}#t=0.1`}
				muted
				loop
				playsInline
				preload="metadata"
				tabIndex={-1}
				aria-hidden="true"
				onMouseEnter={(event) => {
					// Refused when the browser will not autoplay; the still frame stands.
					event.currentTarget.play()?.catch(() => {});
				}}
				onMouseLeave={(event) => {
					event.currentTarget.pause();
					event.currentTarget.currentTime = 0.1;
				}}
			/>
			<span className="admin-redesign-media__tile-badge">
				<Icon icon={videoIcon} size={16} />
			</span>
		</span>
	);
}

/**
 * The preview image WordPress generated for a file that is not an image, such as the first page of
 * a PDF, or an empty string when it made none.
 *
 * @param {object} item Attachment.
 * @returns {string} Image URL.
 */
function generatedPreviewUrl(item) {
	const sizes = item?.media_details?.sizes ?? {};

	return (
		sizes.medium?.source_url ||
		sizes.thumbnail?.source_url ||
		sizes.large?.source_url ||
		sizes.full?.source_url ||
		''
	);
}

/**
 * A document's tile: the page WordPress rendered for it, marked with its format so it is not taken
 * for a picture.
 *
 * @param {object} props      Component props.
 * @param {object} props.item Attachment.
 * @returns {object} The tile.
 */
function DocumentThumbnail({ item }) {
	return (
		<span className="admin-redesign-media__tile is-document">
			<img src={generatedPreviewUrl(item)} alt="" loading="lazy" />
			<span className="admin-redesign-media__tile-badge">{formatOf(item)}</span>
		</span>
	);
}

/**
 * A file's format as people say it: the extension of its file name, in capitals.
 *
 * Not the MIME type, which reads `application/vnd.openxmlformats-officedocument…` for a Word file
 * and `image/jpeg` for what everyone calls a JPG.
 *
 * @param {object} item Attachment.
 * @returns {string} Format, or an empty string for a file with no extension.
 */
export function formatOf(item) {
	const name = getFilename(item?.source_url ?? '') ?? '';
	const dot = name.lastIndexOf('.');

	return dot > 0 ? name.slice(dot + 1).toUpperCase() : '';
}

/**
 * Marks the tile or row of the file the details panel is showing.
 *
 * An empty element the stylesheet looks for (`:has([data-media-open])`), rendered by the one cell
 * every layout draws. It subscribes for its own file only, so opening a file re-renders two of
 * these and nothing else in the library.
 *
 * @param {object} props    Component props.
 * @param {number} props.id Attachment ID.
 * @returns {object|null} The mark, for the open file.
 */
function OpenMark({ id }) {
	return useIsOpenFile(id) ? <span data-media-open="" hidden /> : null;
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
 * The image width a thumbnail should be fetched at, as core's `config.sizes`.
 *
 * DataViews asks every grid tile for an image 900px wide, whatever size the grid draws its tiles
 * at, and core's thumbnail fetches the smallest registered size at least that wide: `large`, about
 * 200 KB, for a tile this screen draws at about 140px. So a screen of tiles was tens of megabytes of
 * pictures shown at an eighth of their width.
 *
 * A tile is square and its image covers it, so a landscape image has to be wider than the tile by
 * its aspect ratio to fill the height. Only ever smaller than what DataViews asked for: the table's
 * and the list's small sizes stand.
 *
 * @param {object} item     Attachment.
 * @param {object} config   The config DataViews gave the field, `{ sizes }`.
 * @param {number} tileSize Widest the grid draws a tile, in CSS pixels.
 * @returns {object} The config to render with.
 */
function sizeForTile(item, config, tileSize) {
	const asked = parseInt(config?.sizes, 10);
	const { width, height } = item?.media_details ?? {};
	const ratio = width > 0 && height > 0 ? Math.max(1, width / height) : 1;
	const needed = Math.ceil(tileSize * ratio * (window.devicePixelRatio || 1));

	return needed < asked ? { ...config, sizes: `${needed}px` } : config;
}

/**
 * The fields with the thumbnail fetched at the size the grid's tiles are drawn at (see
 * `sizeForTile()`).
 *
 * Separate from `getFields()` because the tile size is part of the view, and the view is checked
 * against the fields: the fields cannot wait for it.
 *
 * @param {Array<object>} fields   Every field the screen knows.
 * @param {number}        tileSize Widest the grid draws a tile, in CSS pixels.
 * @returns {Array<object>} Fields.
 */
export function sizeThumbnails(fields, tileSize) {
	return fields.map((field) => {
		if (field.id !== 'media_thumbnail' || !field.render) {
			return field;
		}

		const Render = field.render;

		return {
			...field,
			render: (props) => (
				<Render {...props} config={sizeForTile(props.item, props.config, tileSize)} />
			),
		};
	});
}

/**
 * Whether two rows are the same file in the same state, for the thumbnail's memo.
 *
 * Comparing the rows themselves never matches: DataViews hands its layouts a shallow copy of every
 * item on every render (`useData` spreads each one), so a tile is never given the same object twice.
 * The copy keeps each value, nested ones included, so comparing the values is as good.
 * `permissions` is left out: `useMedia` rebuilds it for every row whenever a batch arrives, and
 * the thumbnail does not read it.
 *
 * @param {object} a A row.
 * @param {object} b Another row.
 * @returns {boolean} Whether nothing the thumbnail could read differs.
 */
function isSameRow(a, b) {
	if (a === b) {
		return true;
	}

	const keys = Object.keys(a ?? {});

	return (
		!!a &&
		!!b &&
		keys.length === Object.keys(b).length &&
		keys.every((key) => key === 'permissions' || a[key] === b[key])
	);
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

			/*
			 * Memoized on the row and the size it is drawn at, because DataViews re-renders every
			 * tile when the selection changes. It saves little: with 286 files loaded, a selection
			 * costs about 100 ms, and the thumbnails were about 2 ms of it. The rest is DataViews'
			 * own card (its checkbox, tooltips and actions), which this screen cannot skip.
			 */
			const Thumbnail = memo(
				function Thumbnail(props) {
					const { item } = props;
					const type = String(item?.mime_type ?? '').split('/')[0];

					if (isUpload(item)) {
						return <UploadThumbnail {...props} />;
					}

					let thumbnail = <Render {...props} />;

					if (type === 'video') {
						thumbnail = <VideoThumbnail item={item} />;
					} else if (type !== 'image' && generatedPreviewUrl(item)) {
						thumbnail = <DocumentThumbnail item={item} />;
					}

					return (
						<>
							<OpenMark id={item.id} />
							{thumbnail}
						</>
					);
				},
				(before, after) =>
					isSameRow(before.item, after.item) &&
					before.config?.sizes === after.config?.sizes,
			);

			return { ...field, render: Thumbnail };
		}

		// Core's control for this one draws no label of its own; in a form of labelled fields it
		// would be the one box nobody could name.
		if (field.id === 'attached_to' && field.Edit) {
			const Edit = field.Edit;

			const Render = field.render;

			return withoutUploads({
				...field,
				enableSorting: false,
				// A link to the post, so "where is this used" is one click from the row.
				render: (props) =>
					props.item?.post && Render ? (
						<a
							className="admin-redesign-media__attached-link"
							href={getEditUrl(props.item.post)}
							onClick={stopRowInteraction}
							onKeyDown={stopRowInteraction}
						>
							<Render {...props} />
						</a>
					) : (
						!!Render && <Render {...props} />
					),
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
			id: 'format',
			type: 'text',
			label: __('Format', 'admin-redesign-exploration'),
			enableSorting: false,
			filterBy: false,
			getValue: ({ item }) => formatOf(item),
			render: ({ item }) => (isUpload(item) ? null : formatOf(item) || '—'),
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
			// `isAny`, so the filter's value is a list like every other filter's, which is what
			// the views row compares. Both values chosen is no filter at all.
			filterBy: { operators: ['isAny'] },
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
