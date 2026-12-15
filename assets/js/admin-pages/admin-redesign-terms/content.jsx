/**
 * Term screen — content module.
 *
 * A DataViews application over one taxonomy's terms, replacing the `edit-tags.php` table AND the
 * add-term form beside it. Every query is asynchronous, paginated and capability-scoped, and reports
 * a total and a page count, so the interface can always say "20 of 312" and never silently truncates
 * — which matters more here than on a post list, because a taxonomy is the one collection in
 * wp-admin that routinely runs to five figures.
 *
 * The screen opens in a SPLIT layout: a narrow list of terms on the left, the selected term's form
 * filling the pane on the right. That is the shape `edit-tags.php` has always had, and it is what
 * makes term management quick — a term is four fields, so clicking down the list edits term after
 * term with the form never leaving the screen. Adding one puts a create form in the same pane.
 *
 * The table layout is the other half: full width, sortable, for when the question is about the whole
 * taxonomy rather than one term. It has nowhere to put a form, so there editing opens the same form
 * in a drawer instead. One form component, two surfaces — see `term-form.jsx`.
 *
 * The active layout, page, page size, search, sort and the parent filter round-trip through the URL,
 * so a view is shareable and survives a reload.
 *
 * One built module serves every registered taxonomy. Nothing here is hardcoded to `category`: the
 * fields, the filters, the labels and the URLs all come from the config payload.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useMemo, useCallback, useEffect, useRef } from '@wordpress/element';
import { DataViews } from '@wordpress/dataviews';
import { Button, Flex, Modal, SlotFillProvider } from '@wordpress/components';
import { plus } from '@wordpress/icons';
// @wordpress/route is a core-provided script module resolved at runtime via WP's import map (left as
// a bare ESM import by the module pass, never bundled), so it is intentionally not a package
// dependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { useNavigate, useSearch } from '@wordpress/route';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { withColorScheme } from '../../admin-shared/color-scheme';
import CountSubtitle from '../../admin-shared/count-subtitle';
import { formatNumber } from '../../admin-shared/format-number';
import { isSameSearch } from '../../admin-shared/is-same-search';
import usePersistedView from '../../admin-shared/use-persisted-view';
import plainTitles from '../../admin-shared/plain-titles';
import useNotices from '../../admin-shared/use-notices';
import { CONFIG, canEdit } from './config';
import getFields from './fields';
import getActions from './actions';
import useTerms from './use-terms';
import useUpdateTerm from './use-update-term';
import TermPanel from './term-panel';
import FormPane from './form-pane';
import TermEditor from './term-editor';
import ClassicViewCommand from '../../admin-shared/classic-view-command';
import { HeaderActionsSlot, PageExtrasSlot } from './slots';
import { getDefaultLayouts, hasSplitForm } from './layouts';
import {
	PARENT_FILTER_FIELD,
	PER_PAGE_SIZES,
	PREFERENCE_KEY,
	searchFromView,
	viewFromSearch,
} from './view-url';
// DataViews is bundled from node_modules (it is not a WP classic global), so its stylesheet is
// bundled with it: TermsScreen denies the core stylesheets that ship a different copy, and this is
// the only DataViews CSS on the page.
import '@wordpress/dataviews/build-style/style.css';
// The chrome shared with the post list, first so this page's own rules can override it.
import '../../admin-shared/dataviews-screen.css';
import '../../admin-shared/split-layout.css';
import './admin.css';

/**
 * The "nothing here" / "nothing matches" state.
 *
 * @param {object}   props            Component props.
 * @param {boolean}  props.isFiltered Whether a search or filter is narrowing the list.
 * @param {Function} [props.onAdd]    Open the add panel.
 * @returns {object} Empty state.
 */
const EmptyState = ({ isFiltered, onAdd }) => {
	if (isFiltered) {
		return (
			<div className="admin-redesign__no-results">
				<h2>{__('Nothing matches this view', 'admin-redesign-exploration')}</h2>
				<p>
					{__('Try a different search term, or clear the filters.', 'admin-redesign-exploration')}
				</p>
			</div>
		);
	}

	return (
		<div className="admin-redesign__no-results">
			<h2>
				{sprintf(
					/* translators: %s: lowercase plural taxonomy label, e.g. "categories". */
					__('No %s yet', 'admin-redesign-exploration'),
					CONFIG.pluralLabel,
				)}
			</h2>
			{canEdit() && !!onAdd && (
				<Button variant="primary" icon={plus} onClick={onAdd}>
					{sprintf(
						/* translators: %s: lowercase singular taxonomy label, e.g. "category". */
						__('Add new %s', 'admin-redesign-exploration'),
						CONFIG.singularLabel,
					)}
				</Button>
			)}
		</div>
	);
};

const TermsStage = () => {
	const navigate = useNavigate();
	// Router search params live inside boot's `p` query arg; `strict: false` reads them without
	// declaring a per-route schema.
	const routerSearch = useSearch({ strict: false });

	const [view, setView] = useState(() => viewFromSearch(routerSearch));

	/*
	 * Remember how this actor arranged the screen — columns, sort, page size — in their own user
	 * preferences, so it is there next time without being in the URL. Page, search and filters are
	 * deliberately excluded; see admin-shared/use-persisted-view.js.
	 */
	usePersistedView(PREFERENCE_KEY, view);

	const { notifySuccess, notifyError } = useNotices();
	const { items, paginationInfo, isLoading, error, refresh, replaceItem } = useTerms(view);

	/*
	 * The view is the single source of truth for the query, so every change goes to state AND to the
	 * URL. `replace` keeps the browser history from filling up with one entry per keystroke in the
	 * search box; the URL is for sharing and reloading, not step-by-step undo.
	 */
	const onChangeView = useCallback(
		(nextView) => {
			const resolved = typeof nextView === 'function' ? nextView(view) : nextView;

			setView(resolved);

			/*
			 * Fire-and-forget: the view state is already set, and the URL update is for sharing and
			 * reloading rather than for this render. Two guards keep the router's whole-page view
			 * transition out of this bookkeeping write — skip the call entirely when the encoded
			 * search hasn't changed (see is-same-search.js), and `viewTransition: false` opts real
			 * URL updates out of boot's router-level default.
			 */
			const nextSearch = searchFromView(resolved);

			if (!isSameSearch(nextSearch, routerSearch)) {
				void navigate({
					to: '/',
					search: nextSearch,
					replace: true,
					viewTransition: false,
				});
			}
		},
		[navigate, view, routerSearch],
	);

	const onFilterByParent = useCallback(
		(parentId) => {
			onChangeView({
				...view,
				page: 1,
				filters: [
					...(view.filters ?? []).filter((filter) => filter.field !== PARENT_FILTER_FIELD),
					{ field: PARENT_FILTER_FIELD, operator: 'is', value: parentId },
				],
			});
		},
		[onChangeView, view],
	);

	// The endpoint hands back the stored term, so the cell settles on what was stored rather than on
	// what was typed. `notifySuccess`/`notifyError` come from the hook itself.
	const { updateField } = useUpdateTerm({ onSuccess: replaceItem });

	/*
	 * The inline name write. A rejected write is rolled back by re-reading the page: the optimistic
	 * value on screen is wrong, and the server's copy is the only thing that knows what it should be.
	 *
	 * A successful one re-reads too, but only on a hierarchical taxonomy — where the term just
	 * renamed may be another visible row's PARENT, and only a re-read knows that. On a flat taxonomy
	 * no other row can be showing the name, so the in-place replacement is the whole update and the
	 * actor keeps their scroll position.
	 */
	const onCommitName = useCallback(
		(item, nextValue) => {
			void updateField(item.id, 'name', nextValue)
				.then(() => {
					if (CONFIG.hierarchical) {
						refresh();
					}
				})
				.catch(() => refresh());
		},
		[updateField, refresh],
	);

	/*
	 * The inline meta write. Same endpoint and the same rollback — the field id comes from the cell
	 * rather than being fixed, because one callback serves every derived meta column.
	 *
	 * Always re-reads, where the name commit only does so on a hierarchical taxonomy. A meta write
	 * can change two things the response cannot carry: the resolved attachment behind an image field
	 * (`metaMedia`), and, through a key's own `auth_callback`, whether the actor may still write it
	 * (`metaEditable`). Both are the server's answers, so the server is asked.
	 */
	const onCommitMeta = useCallback(
		(item, fieldId, nextValue) => {
			void updateField(item.id, fieldId, nextValue)
				.then(() => refresh())
				.catch(() => refresh());
		},
		[updateField, refresh],
	);

	/*
	 * Split view: the record list beside the selected term's form. The layout declares whether it
	 * wants this (see layouts.js) rather than the page testing for a layout name.
	 */
	const isSplitForm = hasSplitForm(view.type);

	/*
	 * Selection is controlled here rather than left to DataViews, because in the split layout it is
	 * not just a bulk-action tally — it is which term the form pane is editing.
	 */
	const [selection, setSelection] = useState([]);

	const selectedItem = useMemo(
		() => items.find((item) => String(item.id) === selection[0]),
		[items, selection],
	);

	/*
	 * What the form is for. `undefined` means "whatever is selected", which in the split layout is
	 * the resting state and in the table layout means no drawer at all; `null` means a create.
	 * One piece of state, so there is no way to be adding and editing at once.
	 */
	const [target, setTarget] = useState(undefined);

	const isCreating = target === null;
	// The drawer only exists where there is no pane to put the form in.
	const isPanelOpen = !isSplitForm && target !== undefined;

	/*
	 * Bumped by Cancel, and part of the pane's form key. In the drawer, backing out closes the
	 * panel and the next open is a fresh mount; in the pane the term stays selected, so discarding
	 * edits means remounting the form over the same row.
	 */
	const [resetToken, setResetToken] = useState(0);

	/*
	 * What was selected before "Add new" was pressed, so backing out returns the pane to the term
	 * the actor was looking at rather than to whatever happens to be first.
	 */
	const selectionBeforeCreateRef = useRef([]);

	const onAdd = useCallback(() => {
		/*
		 * Clear the selection for the duration. In the split layout the highlighted row is what the
		 * pane is showing, and leaving the last term highlighted while the pane holds an empty
		 * create form makes the screen claim two things at once.
		 */
		selectionBeforeCreateRef.current = selection;
		setSelection([]);
		setTarget(null);
	}, [selection]);

	const onQuickEdit = useCallback(
		(item) => {
			// In the split layout the form is already on screen: "Edit" means "point it at this
			// row", not "open a second copy of it over the top". The action itself is not offered
			// there (see actions.jsx); this branch is the behaviour a consumer that re-adds it
			// through the actions filter gets.
			if (isSplitForm) {
				setTarget(undefined);
				setSelection([String(item.id)]);
				return;
			}

			setTarget(item);
		},
		[isSplitForm],
	);

	const closePanel = useCallback(() => setTarget(undefined), []);

	const onPaneCancel = useCallback(() => {
		if (isCreating) {
			setSelection(selectionBeforeCreateRef.current);
		}

		setTarget(undefined);
		setResetToken((value) => value + 1);
	}, [isCreating]);

	/*
	 * A deleted term cannot stay selected — it is not in the result set any more, and the pane would
	 * be editing a row that no longer exists. Clearing the selection hands the choice back to the
	 * "never edit nothing" effect below, which takes the first row of whatever the re-read returns.
	 */
	const onDeleted = useCallback(() => {
		setSelection([]);
		setTarget(undefined);
		refresh();
	}, [refresh]);

	/*
	 * Picking a row abandons a half-written new term rather than leaving it staged behind a
	 * selection that no longer matches it.
	 */
	const applySelection = useCallback((next) => {
		setSelection(next);
		setTarget(undefined);
	}, []);

	/*
	 * Whether the split view's form holds unsaved edits. A ref, not state: it is only read at the
	 * moment of a row click, and the form reports it on every keystroke.
	 */
	const isFormDirty = useRef(false);
	const onFormDirtyChange = useCallback((dirty) => {
		isFormDirty.current = dirty;
	}, []);

	// A row click while the pane holds edits waits here until the actor says what to do with them.
	const [pendingSelection, setPendingSelection] = useState(null);

	const onChangeSelection = useCallback(
		(next) => {
			const isSameRow =
				next.length === selection.length && next.every((id) => selection.includes(id));

			if (isFormDirty.current && !isSameRow) {
				setPendingSelection(next);
				return;
			}

			applySelection(next);
		},
		[selection, applySelection],
	);

	/*
	 * A saved row is replaced in place rather than triggering a page re-read, so the actor stays where
	 * they were — and then the page IS re-read, because a rename, a reparent or a brand new term can
	 * all move a row out of the current view entirely, and only the server knows that.
	 */
	const onSaved = useCallback(
		(row, message, { isCreate = false } = {}) => {
			const id = row?.id ? String(row.id) : null;

			if (id) {
				replaceItem(row);
				/*
				 * A term that was just created is the one the actor wants to look at next, and in
				 * the split layout selecting it is what puts it in the pane. An edit only keeps the
				 * selection where it was: a save that comes back after the actor clicked another
				 * row must not pull them back to the one they left.
				 */
				setSelection((current) =>
					isCreate || !current.length || current.includes(id) ? [id] : current,
				);
			}

			// Close the form this save came from — not whatever the actor opened since.
			setTarget((current) => {
				const isSameTarget = isCreate ? current === null : String(current?.id) === id;

				return isSameTarget ? undefined : current;
			});
			notifySuccess(message);
			refresh();
		},
		[replaceItem, notifySuccess, refresh],
	);

	const fields = useMemo(
		() => getFields({ onCommitName, onCommitMeta, onFilterByParent }),
		[onCommitName, onCommitMeta, onFilterByParent],
	);

	// A list layout's titles select the row rather than open the editor (see plain-titles.js).
	const shownFields = useMemo(
		() => (isSplitForm ? plainTitles(fields) : fields),
		[isSplitForm, fields],
	);

	const actions = useMemo(
		() =>
			getActions({
				onRefresh: refresh,
				notifySuccess,
				notifyError,
				onQuickEdit,
				isSplitForm,
			}),
		[refresh, notifySuccess, notifyError, onQuickEdit, isSplitForm],
	);

	// The registry runs through a JS filter, so it is resolved once per mount rather than at module
	// scope — a plugin's `addFilter` may not have run when this module is evaluated.
	const defaultLayouts = useMemo(() => getDefaultLayouts(), []);

	/*
	 * A split view is never editing nothing: when the selected row leaves the result set — a page
	 * change, a new filter, a search — the first row of what is now on screen takes over. Only in
	 * the split layout, because forcing a selection in the table would tick a bulk-action checkbox
	 * the actor never clicked.
	 *
	 * The `isLoading` guard is what keeps this from fighting a save. A freshly created term is
	 * selected by id before it exists in `items`, and "not in items" is indistinguishable here from
	 * "gone from the result set" — so the rule is simply not to reach for the first row while a read
	 * is outstanding. `useTerms`' `refresh()` sets the flag synchronously for that reason.
	 */
	useEffect(() => {
		if (!isSplitForm || isCreating || isLoading || !items.length || selectedItem) {
			return;
		}

		setSelection([String(items[0].id)]);
	}, [isSplitForm, isCreating, isLoading, items, selectedItem]);

	/*
	 * Whether the pane is actually on screen, which is not the same question as whether the layout
	 * wants one. With nothing to edit and nothing being added there is no pane — and splitting the
	 * region anyway would pin "nothing matches this view" into a 380px column with the rest of the
	 * screen blank beside it.
	 */
	// Also while loading: the pane reserves its column, so it does not pop in once rows arrive.
	const showFormPane = isSplitForm && (isCreating || items.length > 0 || isLoading);

	/*
	 * The two-panel frame is for when there is a form beside the list. A taxonomy with nothing in
	 * it keeps the full-width page, so its empty state is not pinned into a 420px panel.
	 */
	const isSplit = showFormPane;

	const isFiltered = !!view.search || (view.filters ?? []).length > 0;

	const subtitle = (
		<CountSubtitle
			isLoading={isLoading}
			label={sprintf(
				/* translators: 1: number of terms shown, 2: total number of terms. */
				_n(
					'Showing %1$s of %2$s term',
					'Showing %1$s of %2$s terms',
					paginationInfo.totalItems,
					'admin-redesign-exploration',
				),
				formatNumber(items.length),
				formatNumber(paginationInfo.totalItems),
			)}
		/>
	);

	const addLabel = sprintf(
		/* translators: %s: lowercase singular taxonomy label, e.g. "category". */
		__('Add new %s', 'admin-redesign-exploration'),
		CONFIG.singularLabel,
	);

	const addButton =
		canEdit() &&
		!CONFIG.hideDefaultNewButton &&
		/*
		 * A link when a site pointed "Add new" somewhere else, a button otherwise: the default
		 * destination is this screen's own form, and a screen that navigates away to add a term
		 * would throw away the list the actor is standing in.
		 */
		(CONFIG.newUrl ? (
			<Button
				variant="primary"
				size={isSplit ? 'compact' : undefined}
				icon={plus}
				href={CONFIG.newUrl}
			>
				{addLabel}
			</Button>
		) : (
			<Button variant="primary" size={isSplit ? 'compact' : undefined} icon={plus} onClick={onAdd}>
				{addLabel}
			</Button>
		));

	const actionsRegion = (
		<>
			{!!CONFIG.classicUrl && (
				<Button variant="tertiary" href={CONFIG.classicUrl}>
					{__('Classic view', 'admin-redesign-exploration')}
				</Button>
			)}
			{addButton}
			<HeaderActionsSlot />
		</>
	);

	const errorState = (
		<div className="admin-redesign__no-results">
			<h2>{__('This list could not be loaded', 'admin-redesign-exploration')}</h2>
			<p>{error}</p>
			<Button variant="secondary" onClick={refresh}>
				{__('Try again', 'admin-redesign-exploration')}
			</Button>
		</div>
	);

	const dataViews = (
		<DataViews
			data={items}
			fields={shownFields}
			view={view}
			onChangeView={onChangeView}
			actions={actions}
			defaultLayouts={defaultLayouts}
			// Totals come from X-WP-Total / X-WP-TotalPages on every response, so pagination is
			// always honest about how much sits behind this page.
			paginationInfo={paginationInfo}
			isLoading={isLoading}
			getItemId={(item) => String(item.id)}
			selection={selection}
			onChangeSelection={onChangeSelection}
			searchLabel={sprintf(
				/* translators: %s: lowercase plural taxonomy label. */
				__('Search %s', 'admin-redesign-exploration'),
				CONFIG.pluralLabel,
			)}
			config={{ perPageSizes: PER_PAGE_SIZES }}
			empty={<EmptyState isFiltered={isFiltered} onAdd={CONFIG.newUrl ? undefined : onAdd} />}
		/>
	);

	const formPane = (
		<FormPane
			item={selectedItem}
			isCreating={isCreating}
			resetToken={resetToken}
			onSaved={onSaved}
			onCancel={onPaneCancel}
			onError={notifyError}
			onDeleted={onDeleted}
			notifySuccess={notifySuccess}
			notifyError={notifyError}
			onDirtyChange={onFormDirtyChange}
		/>
	);

	const extras = (
		<>
			{pendingSelection && (
				<Modal
					title={__('Discard unsaved changes?', 'admin-redesign-exploration')}
					size="small"
					onRequestClose={() => setPendingSelection(null)}
				>
					<p>
						{__(
							'The form has edits that have not been saved. Opening another row throws them away.',
							'admin-redesign-exploration',
						)}
					</p>
					<Flex justify="flex-end">
						<Button
							__next40pxDefaultSize
							variant="tertiary"
							onClick={() => setPendingSelection(null)}
						>
							{__('Keep editing', 'admin-redesign-exploration')}
						</Button>
						<Button
							__next40pxDefaultSize
							variant="primary"
							isDestructive
							onClick={() => {
								isFormDirty.current = false;
								applySelection(pendingSelection);
								setPendingSelection(null);
							}}
						>
							{__('Discard changes', 'admin-redesign-exploration')}
						</Button>
					</Flex>
				</Modal>
			)}

			<PageExtrasSlot />

			{/* Always rendered, so the drawer can slide out after it closes. */}
			<TermPanel
				isOpen={isPanelOpen}
				target={target}
				onSaved={onSaved}
				onClose={closePanel}
				onError={notifyError}
				onDeleted={onDeleted}
				notifySuccess={notifySuccess}
				notifyError={notifyError}
			/>
		</>
	);

	/*
	 * The split layout is the post list's split view with the form where the preview is: the list
	 * in a panel and the selected term's form in a second panel, on the dark frame. The title and
	 * the way to add one move into the list's own header, and "Classic view" into the command
	 * palette.
	 */
	if (isSplit) {
		return (
			<div className="admin-redesign-boot admin-redesign-boot--split">
				<ClassicViewCommand
					name={'adminRedesign/switch-to-classic-' + CONFIG.taxonomy}
					label={sprintf(
						/* translators: %s: lowercase plural taxonomy label, e.g. "categories". */
						__('Switch to the classic %s screen', 'admin-redesign-exploration'),
						CONFIG.pluralLabel,
					)}
					keywords={['edit-tags', CONFIG.taxonomy]}
					url={CONFIG.classicUrl}
				/>

				<div className="admin-redesign-split admin-redesign-split--form">
					<section className="admin-redesign-split__list admin-redesign">
						<header className="admin-redesign-split__list-header">
							<h1>{CONFIG.pageTitle || __('Terms', 'admin-redesign-exploration')}</h1>
							<div className="admin-redesign-split__list-actions">
								<HeaderActionsSlot />
								{addButton}
							</div>
						</header>
						{error ? errorState : <div className="admin-redesign__records">{dataViews}</div>}
					</section>

					<div className="admin-redesign-split__pane admin-redesign">{formPane}</div>
				</div>

				{/* Unwrapped, as the post list's split view: a `.admin-redesign` box takes the full height,
				    and under the panels it made the stage scroll to an empty second screen. */}
				{extras}
			</div>
		);
	}

	return (
		<AdminPageLayout
			title={CONFIG.pageTitle || __('Terms', 'admin-redesign-exploration')}
			subtitle={subtitle}
			actions={actionsRegion}
			// DataViews owns its own 16–48px toolbar/footer chrome; the page's base padding would
			// otherwise double up with it (see boot-layout.css).
			contentClassName="admin-redesign-boot-content--flush"
		>
			<div className="admin-redesign">
				{error ? (
					errorState
				) : (
					<div className="admin-redesign__views">
						<div className="admin-redesign__records">{dataViews}</div>
					</div>
				)}
				{extras}
			</div>
		</AdminPageLayout>
	);
};

/**
 * The stage is a COMPONENT, not an element: boot renders `<Stage />`, and exporting an element
 * crashes with "Element type is invalid".
 *
 * Wrapped in a SlotFillProvider so the two extension slots have somewhere to resolve.
 *
 * @returns {object} The page.
 */
const TermsPage = () => (
	<SlotFillProvider>
		<TermsStage />
	</SlotFillProvider>
);

// On `term.php` the same page draws one term's editor instead of the list (see term-editor.jsx).
export const stage = withColorScheme(CONFIG.term ? TermEditor : TermsPage);
