/**
 * Pages › Site structure — content module.
 *
 * Every page on the site in one tree, in three sections: the site menu (what the Site Menu block
 * shows, in order, nesting as submenus), the pages and dynamic pages that are not in it, and the
 * system pages. Drag between and within the sections, or use each row's actions, which are the
 * keyboard route to everything dragging does. See Gutenberg #88791.
 *
 * Every change to the menu is saved at once: the whole tree is sent to the site structure route,
 * which answers with the structure resolved again (and the pages whose URL changed).
 */

import { __, sprintf } from '@wordpress/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import {
	Button,
	DropdownMenu,
	MenuGroup,
	MenuItem,
	Modal,
	RadioControl,
	SearchControl,
	SelectControl,
	TextControl,
	__experimentalHStack as HStack, // eslint-disable-line @wordpress/no-unsafe-wp-apis -- the modal's button row.
} from '@wordpress/components';
import {
	Icon,
	archive,
	category,
	dragHandle,
	error as errorIcon,
	external,
	folder,
	home,
	link as linkIcon,
	moreVertical,
	page as pageIcon,
	plus,
	postList,
	search,
	tag,
} from '@wordpress/icons';

import { withColorScheme } from '../../admin-shared/color-scheme';
import useNotices from '../../admin-shared/use-notices';
import { find, flatten, insert, move, newUid, remove, shift, toStored, unwrap, update } from './tree';
import '../../admin-shared/boot-layout.css';
import '../../admin-shared/split-layout.css';
import './admin.css';

const CONFIG = window.adminRedesignSiteStructure ?? {};

const MAX_LEVEL = 3;

const KIND_ICONS = {
	homepage: home,
	page: pageIcon,
	'posts-page': postList,
	archive,
	'products-archive': archive,
	category,
	tag,
	term: tag,
	link: linkIcon,
	folder,
	system: search,
};

const iconFor = (node) => (node.key === '404' ? errorIcon : (KIND_ICONS[node.kind] ?? pageIcon));

/** Pages and dynamic pages can move between the menu and Not in menu; links and folders only exist in the menu. */
const isPageLike = (node) => node.type === 'page' || node.type === 'dynamic';

/** Every node in a subtree, the root included. */
const subtree = (node) => [node, ...(node.children ?? []).flatMap(subtree)];

/** Where in a row the pointer is: the top and bottom thirds place beside it, the middle nests in it. */
const dropPosition = (event, level) => {
	const rect = event.currentTarget.getBoundingClientRect();
	const y = (event.clientY - rect.top) / rect.height;
	if (y < 0.3) {
		return 'before';
	}
	if (y > 0.7 || level >= MAX_LEVEL) {
		return 'after';
	}
	return 'inside';
};

/* -------------------------------------------------------------------------------------------- */
/* Modals                                                                                        */
/* -------------------------------------------------------------------------------------------- */

const FormModal = ({ title, submitLabel, onSubmit, onClose, isBusy, isDestructive, children }) => (
	<Modal title={title} onRequestClose={onClose} size="small">
		<form
			className="admin-redesign-site-structure__form"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit();
			}}
		>
			{children}
			<HStack justify="flex-end" spacing={3}>
				<Button variant="tertiary" onClick={onClose} __next40pxDefaultSize>
					{__('Cancel', 'admin-redesign-exploration')}
				</Button>
				<Button
					variant="primary"
					type="submit"
					isBusy={isBusy}
					disabled={isBusy}
					isDestructive={isDestructive}
					accessibleWhenDisabled
					__next40pxDefaultSize
				>
					{submitLabel}
				</Button>
			</HStack>
		</form>
	</Modal>
);

const TextModal = ({ title, label, initial = '', submitLabel, onSubmit, onClose }) => {
	const [value, setValue] = useState(initial);
	const [isBusy, setIsBusy] = useState(false);

	return (
		<FormModal
			title={title}
			submitLabel={submitLabel}
			isBusy={isBusy}
			onClose={onClose}
			onSubmit={async () => {
				if (!value.trim()) {
					return;
				}
				setIsBusy(true);
				await onSubmit(value.trim());
				onClose();
			}}
		>
			<TextControl label={label} value={value} onChange={setValue} __next40pxDefaultSize __nextHasNoMarginBottom data-autofocus />
		</FormModal>
	);
};

const LinkModal = ({ node, onSubmit, onClose }) => {
	const [label, setLabel] = useState(node?.label ?? '');
	const [url, setUrl] = useState(node?.url ?? '');

	return (
		<FormModal
			title={node ? __('Edit link', 'admin-redesign-exploration') : __('Add link', 'admin-redesign-exploration')}
			submitLabel={node ? __('Save', 'admin-redesign-exploration') : __('Add link', 'admin-redesign-exploration')}
			onClose={onClose}
			onSubmit={() => {
				if (!url.trim()) {
					return;
				}
				onSubmit({ label: label.trim() || url.trim(), url: url.trim() });
				onClose();
			}}
		>
			<TextControl
				label={__('Label', 'admin-redesign-exploration')}
				value={label}
				onChange={setLabel}
				__next40pxDefaultSize
				__nextHasNoMarginBottom
			/>
			<TextControl
				label={__('URL', 'admin-redesign-exploration')}
				type="url"
				value={url}
				onChange={setUrl}
				placeholder="https://"
				__next40pxDefaultSize
				__nextHasNoMarginBottom
			/>
		</FormModal>
	);
};

const ConfirmModal = ({ title, message, confirmLabel, onConfirm, onClose }) => {
	const [isBusy, setIsBusy] = useState(false);

	return (
		<FormModal
			title={title}
			submitLabel={confirmLabel}
			isDestructive
			isBusy={isBusy}
			onClose={onClose}
			onSubmit={async () => {
				setIsBusy(true);
				await onConfirm();
				onClose();
			}}
		>
			<p className="admin-redesign-site-structure__confirm">{message}</p>
		</FormModal>
	);
};

const HomepageModal = ({ structure, onSaved, onClose }) => {
	const { homepage } = structure;
	const [showOnFront, setShowOnFront] = useState(homepage.showOnFront === 'page' ? 'page' : 'posts');
	const [pageOnFront, setPageOnFront] = useState(String(homepage.pageOnFront || ''));
	const [pageForPosts, setPageForPosts] = useState(String(homepage.pageForPosts || ''));
	const [isBusy, setIsBusy] = useState(false);

	const pages = [...flatten(structure.menu).map(({ node }) => node), ...structure.notInMenu]
		.filter((node) => node.id && node.status === 'publish')
		.sort((a, b) => a.label.localeCompare(b.label));
	const options = [
		{ value: '', label: __('— Select —', 'admin-redesign-exploration') },
		...pages.map((node) => ({ value: String(node.id), label: node.label })),
	];

	return (
		<FormModal
			title={__('Homepage settings', 'admin-redesign-exploration')}
			submitLabel={__('Save', 'admin-redesign-exploration')}
			isBusy={isBusy}
			onClose={onClose}
			onSubmit={async () => {
				setIsBusy(true);
				await onSaved({
					show_on_front: showOnFront,
					page_on_front: Number(pageOnFront) || 0,
					page_for_posts: Number(pageForPosts) || 0,
				});
				onClose();
			}}
		>
			<RadioControl
				label={__('Your homepage shows', 'admin-redesign-exploration')}
				selected={showOnFront}
				onChange={setShowOnFront}
				options={[
					{ value: 'posts', label: __('Your latest posts', 'admin-redesign-exploration') },
					{ value: 'page', label: __('A static page', 'admin-redesign-exploration') },
				]}
			/>
			{showOnFront === 'page' && (
				<>
					<SelectControl
						label={__('Homepage', 'admin-redesign-exploration')}
						value={pageOnFront}
						options={options}
						onChange={setPageOnFront}
						__next40pxDefaultSize
						__nextHasNoMarginBottom
					/>
					<SelectControl
						label={__('Posts page', 'admin-redesign-exploration')}
						value={pageForPosts}
						options={options}
						onChange={setPageForPosts}
						__next40pxDefaultSize
						__nextHasNoMarginBottom
					/>
				</>
			)}
		</FormModal>
	);
};

/* -------------------------------------------------------------------------------------------- */
/* Rows                                                                                          */
/* -------------------------------------------------------------------------------------------- */

const Rails = ({ level, rails, isLast }) => {
	if (!level) {
		return null;
	}
	return (
		<span className="admin-redesign-site-structure__rails" aria-hidden="true">
			{rails.slice(1).map((continues, index) => (
				<span key={index} className={`admin-redesign-site-structure__rail${continues ? ' is-continuing' : ''}`} />
			))}
			<span className={`admin-redesign-site-structure__rail is-branch${isLast ? ' is-last' : ''}`} />
		</span>
	);
};

const Row = ({ row, section, actions, drag, drop, selectedUid, canDrag: canDragHere, onSelect, onDragStart, onDragEnd, onDragOver, onDrop }) => {
	const { node, level } = row;
	const canDrag = canDragHere && section !== 'system';
	const isSelected = selectedUid === node.uid;
	const ref = useRef(null);

	// Keep the selected row in sight when a move takes it out of the list's view.
	useEffect(() => {
		if (isSelected) {
			ref.current?.scrollIntoView({ block: 'nearest' });
		}
	}, [isSelected, level, section]);
	const dropHere = drop?.uid === node.uid ? drop.position : null;
	const isDragging = drag?.uid === node.uid;

	const className = [
		'admin-redesign-site-structure__row',
		dropHere && `is-drop-${dropHere}`,
		isDragging && 'is-dragging',
		isSelected && 'is-selected',
	]
		.filter(Boolean)
		.join(' ');

	const label = (
		<>
			<Icon icon={iconFor(node)} size={20} className="admin-redesign-site-structure__icon" />
			<span className="admin-redesign-site-structure__label">{node.label}</span>
		</>
	);

	return (
		<li
			ref={ref}
			className={className}
			draggable={canDrag}
			onDragStart={canDrag ? (event) => onDragStart(event, node, section) : undefined}
			onDragEnd={onDragEnd}
			onDragOver={(event) => onDragOver(event, row, section)}
			onDrop={(event) => onDrop(event, row, section)}
			style={{ '--level': level }}
		>
			{canDrag ? (
				<Icon icon={dragHandle} size={20} className="admin-redesign-site-structure__handle" />
			) : (
				<span className="admin-redesign-site-structure__handle" />
			)}
			<Rails level={level} rails={row.rails} isLast={row.isLast} />
			<button
				type="button"
				className="admin-redesign-site-structure__main"
				aria-current={isSelected || undefined}
				onClick={() => onSelect(node)}
			>
				{label}
			</button>
			{!!node.statusLabel && <span className="admin-redesign-site-structure__status">{node.statusLabel}</span>}
			<span className="admin-redesign-site-structure__kind">{node.kindLabel}</span>
			{actions.length > 0 && (
				<DropdownMenu
					icon={moreVertical}
					label={sprintf(
						/* translators: %s: page or link name. */
						__('Actions for %s', 'admin-redesign-exploration'),
						node.label,
					)}
					toggleProps={{ size: 'small', className: 'admin-redesign-site-structure__actions' }}
					popoverProps={{ placement: 'bottom-end' }}
				>
					{({ onClose }) =>
						actions.map((group, index) => (
							<MenuGroup key={index}>
								{group.map((action) => (
									<MenuItem
										key={action.label}
										href={action.href}
										target={action.href ? '_blank' : undefined}
										isDestructive={action.isDestructive}
										disabled={action.disabled}
										onClick={
											action.onClick
												? () => {
														onClose();
														action.onClick();
													}
												: undefined
										}
									>
										{action.label}
									</MenuItem>
								))}
							</MenuGroup>
						))
					}
				</DropdownMenu>
			)}
		</li>
	);
};

const Section = ({ id, title, count, hint, empty, className, children, onDragOver, onDrop, isDropTarget }) => (
	<section className={`admin-redesign-site-structure__section ${className ?? ''}`} aria-labelledby={`${id}-title`}>
		<header className="admin-redesign-site-structure__section-header">
			<h2 id={`${id}-title`}>{title}</h2>
			{!!hint && <p>{hint}</p>}
		</header>
		<ul
			className={`admin-redesign-site-structure__list${isDropTarget ? ' is-drop-target' : ''}`}
			onDragOver={onDragOver}
			onDrop={onDrop}
		>
			{children}
			{!count && !!empty && <li className="admin-redesign-site-structure__empty">{empty}</li>}
		</ul>
	</section>
);

/* -------------------------------------------------------------------------------------------- */
/* Preview                                                                                       */
/* -------------------------------------------------------------------------------------------- */

/** The URL the frame loads for a node, flagged so the front end drops the admin bar. */
const previewUrl = (node) => {
	const url = node?.previewUrl || node?.url;
	if (!url || node.type === 'link' || node.type === 'folder') {
		return '';
	}
	const next = new URL(url, window.location.origin);
	if (next.origin !== window.location.origin) {
		return '';
	}
	next.searchParams.set('site-structure-preview', '1');
	return next.toString();
};

/** What the preview says about a row that has no page of its own to show. */
const previewNote = (node) => {
	if (node.type === 'folder') {
		return __('A folder groups items under one heading in the site menu. It has no page of its own.', 'admin-redesign-exploration');
	}
	if (node.type === 'link') {
		return __('A link takes visitors to another address. It has no page on this site.', 'admin-redesign-exploration');
	}
	return __('This page has no address to preview.', 'admin-redesign-exploration');
};

const Preview = ({ node, reloadKey }) => {
	if (!node) {
		return <div className="admin-redesign-site-structure__preview-empty">{__('Select a page to preview it.', 'admin-redesign-exploration')}</div>;
	}

	const src = previewUrl(node);
	const path = node.path || (node.url ? new URL(node.url, window.location.origin).pathname + new URL(node.url, window.location.origin).search : '');
	const edit = node.type === 'page' && node.canEdit && node.editUrl !== node.templateUrl ? node.editUrl : '';

	return (
		<>
			<header className="admin-redesign-site-structure__preview-header">
				<div className="admin-redesign-site-structure__preview-title">
					<span className="admin-redesign-site-structure__preview-kind">{node.kindLabel}</span>
					<h2>{node.label}</h2>
					{!!path && node.type !== 'link' && <code>{path}</code>}
				</div>
				<HStack spacing={2} expanded={false}>
					{node.type === 'link' && !!node.url && (
						<Button variant="tertiary" href={node.url} target="_blank" icon={external} iconPosition="right" __next40pxDefaultSize>
							{__('Open link', 'admin-redesign-exploration')}
						</Button>
					)}
					{!!node.templateUrl && (
						<Button variant={edit ? 'secondary' : 'primary'} href={node.templateUrl} __next40pxDefaultSize>
							{__('Edit template', 'admin-redesign-exploration')}
						</Button>
					)}
					{!!edit && (
						<Button variant="primary" href={edit} __next40pxDefaultSize>
							{__('Edit', 'admin-redesign-exploration')}
						</Button>
					)}
				</HStack>
			</header>
			{src ? (
				<iframe
					key={`${src}-${reloadKey}`}
					className="admin-redesign-site-structure__frame"
					src={src}
					title={sprintf(
						/* translators: %s: page name. */
						__('Preview of %s', 'admin-redesign-exploration'),
						node.label,
					)}
				/>
			) : (
				<div className="admin-redesign-site-structure__preview-empty">{previewNote(node)}</div>
			)}
		</>
	);
};

/* -------------------------------------------------------------------------------------------- */
/* Screen                                                                                        */
/* -------------------------------------------------------------------------------------------- */

const SiteStructureStage = () => {
	const [structure, setStructure] = useState(CONFIG.structure);
	const [modal, setModal] = useState(null);
	const [drag, setDrag] = useState(null);
	const [drop, setDrop] = useState(null);
	const [selected, setSelected] = useState(() => CONFIG.structure?.menu?.[0] ?? null);
	const [query, setQuery] = useState('');
	const [reloadKey, setReloadKey] = useState(0);
	const saveSequence = useRef(0);
	const { notifySuccess, notifyError } = useNotices();

	const refresh = useCallback(async () => {
		setStructure(await apiFetch({ path: CONFIG.path }));
	}, []);

	/**
	 * Show a new menu at once, then save it. `notInMenu` is the list to show meanwhile, when the
	 * change moves pages in or out of the menu.
	 */
	const saveMenu = useCallback(
		async (menu, { notInMenu, message } = {}) => {
			setStructure((current) => ({ ...current, menu, ...(notInMenu ? { notInMenu } : {}) }));
			const sequence = ++saveSequence.current;

			try {
				const response = await apiFetch({ path: CONFIG.path, method: 'PUT', data: { menu: toStored(menu) } });
				if (sequence === saveSequence.current) {
					setStructure(response);
					setReloadKey((key) => key + 1);
				}
				(response.moved ?? []).forEach((moved) =>
					notifySuccess(
						sprintf(
							/* translators: 1: page title, 2: new path. */
							__('“%1$s” now lives at %2$s. Its old address redirects there.', 'admin-redesign-exploration'),
							moved.title,
							moved.to,
						),
					),
				);
				if (message) {
					notifySuccess(message);
				}
			} catch (error) {
				notifyError(error?.message || __('The site menu could not be saved.', 'admin-redesign-exploration'));
				refresh();
			}
		},
		[notifySuccess, notifyError, refresh],
	);

	const run = useCallback(
		async (request, message) => {
			try {
				await request();
				await refresh();
				setReloadKey((key) => key + 1);
				if (message) {
					notifySuccess(message);
				}
			} catch (error) {
				notifyError(error?.message || __('Something went wrong.', 'admin-redesign-exploration'));
			}
		},
		[refresh, notifySuccess, notifyError],
	);

	const { menu, notInMenu, system } = structure;

	const current = useMemo(() => {
		if (!selected) {
			return null;
		}
		const all = [...flatten(menu).map(({ node }) => node), ...notInMenu, ...system];
		return (
			all.find((node) => node.uid === selected.uid) ??
			(selected.identity ? all.find((node) => node.identity === selected.identity) : null) ??
			null
		);
	}, [selected, menu, notInMenu, system]);

	/* Menu changes -------------------------------------------------------------------------- */

	const addToMenu = (item, targetUid = null, position = 'after') => {
		const added = { ...item, uid: newUid(), children: [] };
		if (selected?.uid === item.uid) {
			setSelected(added);
		}
		return saveMenu(insert(menu, added, targetUid, position), {
			notInMenu: notInMenu.filter((candidate) => candidate.uid !== item.uid),
		});
	};

	/** Take a subtree out of the menu. Its pages and dynamic pages go to Not in menu; its links and folders are deleted. */
	const takeOut = (uid, message) => {
		const [tree, node] = remove(menu, uid);
		if (!node) {
			return;
		}
		const freed = subtree(node)
			.filter(isPageLike)
			.map((item) => ({ ...item, children: [] }));
		saveMenu(tree, { notInMenu: [...freed, ...notInMenu], message });
	};

	const requestTakeOut = (node) => {
		const lost = subtree(node).filter((item) => !isPageLike(item));
		if (!lost.length) {
			takeOut(node.uid);
			return;
		}
		const isOwn = !isPageLike(node);
		setModal({
			kind: 'confirm',
			title: isOwn
				? sprintf(
						/* translators: %s: link or folder name. */
						__('Delete “%s”?', 'admin-redesign-exploration'),
						node.label,
					)
				: sprintf(
						/* translators: %s: page name. */
						__('Remove “%s” from the site menu?', 'admin-redesign-exploration'),
						node.label,
					),
			message:
				node.type === 'folder'
					? __('The pages in this folder move to Not in menu. Links in it are deleted.', 'admin-redesign-exploration')
					: node.type === 'link'
						? __('Links only exist in the menu, so this deletes it. Pages in its submenu move to Not in menu.', 'admin-redesign-exploration')
						: __('Pages in its submenu move to Not in menu. Links and folders in it are deleted.', 'admin-redesign-exploration'),
			confirmLabel: isOwn ? __('Delete', 'admin-redesign-exploration') : __('Remove', 'admin-redesign-exploration'),
			onConfirm: () => takeOut(node.uid),
		});
	};

	/* Drag and drop ------------------------------------------------------------------------- */

	const onDragStart = (event, node, section) => {
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', node.label);
		setDrag({ uid: node.uid, section });
	};

	const onDragEnd = () => {
		setDrag(null);
		setDrop(null);
	};

	const onRowDragOver = (event, row, section) => {
		if (!drag) {
			return;
		}
		if (section === 'menu') {
			event.preventDefault();
			event.stopPropagation();
			if (drag.uid === row.node.uid) {
				setDrop(null);
				return;
			}
			const position = dropPosition(event, row.level);
			if (drop?.uid !== row.node.uid || drop?.position !== position) {
				setDrop({ uid: row.node.uid, position });
			}
		}
	};

	const onRowDrop = (event, row, section) => {
		if (!drag || section !== 'menu') {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		const position = drop?.uid === row.node.uid ? drop.position : 'after';
		if (drag.section === 'menu') {
			if (drag.uid !== row.node.uid) {
				saveMenu(move(menu, drag.uid, row.node.uid, position));
			}
		} else if (drag.section === 'notInMenu') {
			const item = notInMenu.find((candidate) => candidate.uid === drag.uid);
			if (item) {
				addToMenu(item, row.node.uid, position);
			}
		}
		onDragEnd();
	};

	const onMenuListDragOver = (event) => {
		if (!drag || drag.section === 'system') {
			return;
		}
		event.preventDefault();
		if (drop?.section !== 'menu') {
			setDrop({ section: 'menu' });
		}
	};

	const onMenuListDrop = (event) => {
		if (!drag) {
			return;
		}
		event.preventDefault();
		if (drag.section === 'menu') {
			saveMenu(move(menu, drag.uid, null));
		} else if (drag.section === 'notInMenu') {
			const item = notInMenu.find((candidate) => candidate.uid === drag.uid);
			if (item) {
				addToMenu(item);
			}
		}
		onDragEnd();
	};

	const onNotInMenuDragOver = (event) => {
		if (drag?.section !== 'menu') {
			return;
		}
		event.preventDefault();
		if (drop?.section !== 'notInMenu') {
			setDrop({ section: 'notInMenu' });
		}
	};

	const onNotInMenuDrop = (event) => {
		if (drag?.section !== 'menu') {
			return;
		}
		event.preventDefault();
		const found = find(menu, drag.uid);
		if (found) {
			requestTakeOut(found.node);
		}
		onDragEnd();
	};

	/* Row actions --------------------------------------------------------------------------- */

	const pageWrite = (node, data, message) =>
		run(() => apiFetch({ path: `/wp/v2/pages/${node.id}`, method: 'POST', data }), message);

	const saveHomepage = (settings) =>
		run(() => apiFetch({ path: '/wp/v2/settings', method: 'POST', data: settings }), __('Homepage settings saved.', 'admin-redesign-exploration'));

	const duplicate = (node) =>
		run(async () => {
			const source = await apiFetch({ path: `/wp/v2/pages/${node.id}?context=edit` });
			await apiFetch({
				path: '/wp/v2/pages',
				method: 'POST',
				data: {
					title: sprintf(
						/* translators: %s: page title. */
						__('%s (copy)', 'admin-redesign-exploration'),
						source.title?.raw ?? node.label,
					),
					content: source.content?.raw ?? '',
					excerpt: source.excerpt?.raw ?? '',
					template: source.template ?? '',
					parent: source.parent ?? 0,
					status: 'draft',
				},
			});
		}, sprintf(
			/* translators: %s: page title. */
			__('“%s” duplicated as a draft in Not in menu.', 'admin-redesign-exploration'),
			node.label,
		));

	const trash = (node, inMenu) =>
		setModal({
			kind: 'confirm',
			title: sprintf(
				/* translators: %s: page title. */
				__('Move “%s” to the trash?', 'admin-redesign-exploration'),
				node.label,
			),
			message: inMenu && node.children?.length
				? __('Its submenu moves up to take its place in the site menu.', 'admin-redesign-exploration')
				: __('You can restore it from the trash for 30 days.', 'admin-redesign-exploration'),
			confirmLabel: __('Move to trash', 'admin-redesign-exploration'),
			onConfirm: async () => {
				try {
					await apiFetch({ path: `/wp/v2/pages/${node.id}`, method: 'DELETE' });
					if (inMenu) {
						await saveMenu(unwrap(menu, node.uid));
					} else {
						await refresh();
					}
					notifySuccess(
						sprintf(
							/* translators: %s: page title. */
							__('“%s” moved to the trash.', 'admin-redesign-exploration'),
							node.label,
						),
					);
				} catch (error) {
					notifyError(error?.message || __('The page could not be moved to the trash.', 'admin-redesign-exploration'));
				}
			},
		});

	const renameModal = (node) =>
		setModal({
			kind: 'text',
			title: node.type === 'folder' ? __('Rename folder', 'admin-redesign-exploration') : __('Rename page', 'admin-redesign-exploration'),
			label: __('Name', 'admin-redesign-exploration'),
			initial: node.label,
			submitLabel: __('Save', 'admin-redesign-exploration'),
			onSubmit: (value) =>
				node.type === 'folder' ? saveMenu(update(menu, node.uid, { label: value })) : pageWrite(node, { title: value }),
		});

	const actionsFor = (row, section) => {
		const { node } = row;
		const inMenu = section === 'menu';
		const groups = [];
		const isHomepage = node.kind === 'homepage';
		const isStaticPage = !!node.id;

		if (isHomepage) {
			groups.push([
				...(CONFIG.canSettings ? [{ label: __('Homepage settings…', 'admin-redesign-exploration'), onClick: () => setModal({ kind: 'homepage' }) }] : []),
				{ label: __('View', 'admin-redesign-exploration'), href: node.url },
				...(isStaticPage && node.canEdit ? [{ label: __('Rename…', 'admin-redesign-exploration'), onClick: () => renameModal(node) }] : []),
			]);
		} else if (node.type === 'page') {
			groups.push(
				[
					...(node.url ? [{ label: __('View', 'admin-redesign-exploration'), href: node.url }] : []),
					...(node.templateUrl ? [{ label: __('Edit template', 'admin-redesign-exploration'), href: node.templateUrl }] : []),
					...(node.canEdit ? [{ label: __('Rename…', 'admin-redesign-exploration'), onClick: () => renameModal(node) }] : []),
					...(node.canEdit ? [{ label: __('Duplicate', 'admin-redesign-exploration'), onClick: () => duplicate(node) }] : []),
					...(CONFIG.canSettings && node.status === 'publish' && node.kind === 'page'
						? [
								{
									label: __('Set as homepage', 'admin-redesign-exploration'),
									onClick: () =>
										saveHomepage({
											show_on_front: 'page',
											page_on_front: node.id,
										}),
								},
							]
						: []),
				],
				node.canDelete ? [{ label: __('Move to trash', 'admin-redesign-exploration'), isDestructive: true, onClick: () => trash(node, inMenu) }] : [],
			);
		} else if (node.type === 'dynamic' || node.type === 'system') {
			groups.push([
				...(node.url ? [{ label: __('View', 'admin-redesign-exploration'), href: node.url }] : []),
				...(node.templateUrl ? [{ label: __('Edit template', 'admin-redesign-exploration'), href: node.templateUrl }] : []),
			]);
		} else if (node.type === 'link') {
			groups.push([
				{ label: __('Edit link…', 'admin-redesign-exploration'), onClick: () => setModal({ kind: 'link', node }) },
				{ label: __('Delete link', 'admin-redesign-exploration'), isDestructive: true, onClick: () => requestTakeOut(node) },
			]);
		} else if (node.type === 'folder') {
			groups.push([
				{ label: __('Rename…', 'admin-redesign-exploration'), onClick: () => renameModal(node) },
				{ label: __('Delete folder', 'admin-redesign-exploration'), isDestructive: true, onClick: () => requestTakeOut(node) },
			]);
		}

		if (inMenu) {
			groups.push([
				{ label: __('Move up', 'admin-redesign-exploration'), disabled: row.isFirst, onClick: () => saveMenu(shift(menu, node.uid, -1)) },
				{ label: __('Move down', 'admin-redesign-exploration'), disabled: row.isLast, onClick: () => saveMenu(shift(menu, node.uid, 1)) },
				...(isPageLike(node)
					? [{ label: __('Remove from site menu', 'admin-redesign-exploration'), onClick: () => requestTakeOut(node) }]
					: []),
			]);
		} else if (section === 'notInMenu') {
			groups.push([{ label: __('Add to site menu', 'admin-redesign-exploration'), onClick: () => addToMenu(node) }]);
		}

		return groups.filter((group) => group.length);
	};

	/* Render -------------------------------------------------------------------------------- */

	const needle = query.trim().toLowerCase();
	const matches = (node) => !needle || node.label.toLowerCase().includes(needle);
	const rowProps = { drag, drop, selectedUid: current?.uid, canDrag: !needle, onSelect: setSelected, onDragStart, onDragEnd, onDragOver: onRowDragOver, onDrop: onRowDrop };

	// Searching shows matching rows flat, without the tree around them, and turns dragging off.
	const menuRows = needle
		? flatten(menu)
				.filter(({ node }) => matches(node))
				.map((row) => ({ ...row, level: 0, rails: [] }))
		: flatten(menu);
	const notInMenuRows = notInMenu.filter(matches);
	const systemRows = system.filter(matches);

	const addMenu = (
		<DropdownMenu
			icon={plus}
			label={__('Add', 'admin-redesign-exploration')}
			toggleProps={{ size: 'compact' }}
			popoverProps={{ placement: 'bottom-end' }}
			controls={[
				{
					title: __('Add page', 'admin-redesign-exploration'),
					icon: pageIcon,
					onClick: () =>
						setModal({
							kind: 'text',
							title: __('Add page', 'admin-redesign-exploration'),
							label: __('Title', 'admin-redesign-exploration'),
							submitLabel: __('Add page', 'admin-redesign-exploration'),
							onSubmit: (title) =>
								run(
									() => apiFetch({ path: '/wp/v2/pages', method: 'POST', data: { title, status: 'draft' } }),
									sprintf(
										/* translators: %s: page title. */
										__('“%s” added as a draft in Not in menu.', 'admin-redesign-exploration'),
										title,
									),
								),
						}),
				},
				{
					title: __('Add link', 'admin-redesign-exploration'),
					icon: linkIcon,
					onClick: () => setModal({ kind: 'link', node: null }),
				},
				{
					title: __('Add folder', 'admin-redesign-exploration'),
					icon: folder,
					onClick: () =>
						setModal({
							kind: 'text',
							title: __('Add folder', 'admin-redesign-exploration'),
							label: __('Name', 'admin-redesign-exploration'),
							submitLabel: __('Add folder', 'admin-redesign-exploration'),
							onSubmit: (label) => saveMenu([...menu, { uid: newUid(), type: 'folder', label, kind: 'folder', kindLabel: __('Folder', 'admin-redesign-exploration'), children: [] }]),
						}),
				},
			]}
		/>
	);

	return (
		<div className="admin-redesign-boot admin-redesign-boot--split">
			<div className="admin-redesign-split admin-redesign-site-structure">
				<section className={`admin-redesign-split__list admin-redesign-site-structure__panel${drag ? ' is-dragging' : ''}`}>
					<header className="admin-redesign-site-structure__panel-header">
						<div className="admin-redesign-site-structure__panel-title">
							<h1>{__('Pages', 'admin-redesign-exploration')}</h1>
							{addMenu}
						</div>
						<p>
							{__(
								'Every page on your site, including archives and system pages. Drag items in or out of the site menu to change what the Site Menu block shows.',
								'admin-redesign-exploration',
							)}
						</p>
						<SearchControl
							value={query}
							onChange={setQuery}
							label={__('Search pages', 'admin-redesign-exploration')}
							placeholder={__('Search', 'admin-redesign-exploration')}
							size="compact"
							__nextHasNoMarginBottom
						/>
					</header>

					<Section
						id="site-menu"
						className="is-menu"
						title={__('Site menu', 'admin-redesign-exploration')}
						count={menuRows.length}
						hint={__('Shown by the Site Menu block', 'admin-redesign-exploration')}
						empty={needle ? __('No matches.', 'admin-redesign-exploration') : __('Drag pages here to add them to the menu.', 'admin-redesign-exploration')}
						onDragOver={onMenuListDragOver}
						onDrop={onMenuListDrop}
						isDropTarget={drop?.section === 'menu'}
					>
						{menuRows.map((row) => (
							<Row key={row.node.uid} row={row} section="menu" actions={actionsFor(row, 'menu')} {...rowProps} />
						))}
					</Section>

					<Section
						id="not-in-menu"
						className="is-not-in-menu"
						title={__('Not in menu', 'admin-redesign-exploration')}
						count={notInMenuRows.length}
						hint={__('Still published', 'admin-redesign-exploration')}
						empty={needle ? __('No matches.', 'admin-redesign-exploration') : __('Every page is in the menu.', 'admin-redesign-exploration')}
						onDragOver={onNotInMenuDragOver}
						onDrop={onNotInMenuDrop}
						isDropTarget={drop?.section === 'notInMenu'}
					>
						{notInMenuRows.map((node, index) => {
							const row = { node, level: 0, rails: [], isFirst: index === 0, isLast: index === notInMenuRows.length - 1 };
							return <Row key={node.uid} row={row} section="notInMenu" actions={actionsFor(row, 'notInMenu')} {...rowProps} />;
						})}
					</Section>

					{systemRows.length > 0 && (
						<Section
							id="system-pages"
							className="is-system"
							title={__('System pages', 'admin-redesign-exploration')}
							count={systemRows.length}
							hint={__('Can’t be added to the menu', 'admin-redesign-exploration')}
						>
							{systemRows.map((node) => {
								const row = { node, level: 0, rails: [] };
								return <Row key={node.uid} row={row} section="system" actions={actionsFor(row, 'system')} {...rowProps} />;
							})}
						</Section>
					)}
				</section>

				<section className="admin-redesign-split__preview admin-redesign-site-structure__preview" aria-label={__('Preview', 'admin-redesign-exploration')}>
					<Preview node={current} reloadKey={reloadKey} />
				</section>
			</div>

			{modal?.kind === 'text' && <TextModal {...modal} onClose={() => setModal(null)} />}
			{modal?.kind === 'confirm' && <ConfirmModal {...modal} onClose={() => setModal(null)} />}
			{modal?.kind === 'homepage' && <HomepageModal structure={structure} onSaved={saveHomepage} onClose={() => setModal(null)} />}
			{modal?.kind === 'link' && (
				<LinkModal
					node={modal.node}
					onClose={() => setModal(null)}
					onSubmit={(values) =>
						modal.node
							? saveMenu(update(menu, modal.node.uid, values))
							: saveMenu([...menu, { uid: newUid(), type: 'link', kind: 'link', kindLabel: __('Link', 'admin-redesign-exploration'), children: [], ...values }])
					}
				/>
			)}
		</div>
	);
};

export const stage = withColorScheme(SiteStructureStage);
