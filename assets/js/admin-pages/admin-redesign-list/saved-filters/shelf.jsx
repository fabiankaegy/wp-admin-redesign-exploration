/**
 * The saved-filters shelf and its toggle.
 *
 * A popover rather than a permanent sidebar: saved filters are something an editor reaches
 * for occasionally, and a shelf that is always on screen costs the table width every time
 * it is not being used.
 */

import { Button, Popover, TextControl } from '@wordpress/components';
import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
/*
 * `funnel`, not `filter`: the `filter` glyph in @wordpress/icons is a half-filled triangle, which
 * at 24px in a header reads as a warning sign rather than as anything to do with filtering. `funnel`
 * is the three-bar glyph — and it is the icon DataViews' own filter toggle uses, which sits a few
 * pixels away on this very screen, so the two affordances now match instead of contradicting.
 */
import { closeSmall } from '@wordpress/icons';

import useNotices from '../../../admin-shared/use-notices';
import { formatNumber } from '../../../admin-shared/format-number';
import DeleteSavedFilterModal from './delete-modal';
import SavedFilterSetList from './set-list';
import useSavedFilters from './use-saved-filters';
import { NAME_MAX_LENGTH, filtersEqual, hasFilters } from './helpers';

/**
 * Saved filters: the header toggle, the popover shelf, and the delete confirmation.
 *
 * @param {object}   props              Component props.
 * @param {object}   props.view         Current DataViews view.
 * @param {Function} props.onChangeView View setter.
 * @returns {object} The control.
 */
const SavedFilters = ({ view, onChangeView }) => {
	const { sets, isSaving, createSet, updateSet, deleteSet } = useSavedFilters();
	const { notifySuccess, notifyError } = useNotices();

	const [isOpen, setIsOpen] = useState(false);
	const [activeId, setActiveId] = useState(null);
	const [newName, setNewName] = useState('');
	const [renamingId, setRenamingId] = useState(null);
	const [renameValue, setRenameValue] = useState('');
	const [pendingDelete, setPendingDelete] = useState(null);

	const currentFilters = useMemo(() => view?.filters ?? [], [view?.filters]);
	const canSave = hasFilters(currentFilters);

	const activeSet = useMemo(
		() => sets.find((set) => set.id === activeId) ?? null,
		[sets, activeId],
	);

	const isDirty = useMemo(
		() => (activeSet ? !filtersEqual(currentFilters, activeSet.filters) : false),
		[activeSet, currentFilters],
	);

	// A set that has been deleted elsewhere in this session is no longer "applied".
	useEffect(() => {
		if (activeId && !sets.some((set) => set.id === activeId)) {
			setActiveId(null);
		}
	}, [sets, activeId]);

	const close = useCallback(() => setIsOpen(false), []);

	/*
	 * The delete confirmation portals out of the popover, so an outside-focus event fired
	 * while it is open is the actor reaching for the confirm button — not leaving the shelf.
	 */
	const onFocusOutside = useCallback(() => {
		if (document.querySelector('.components-modal__screen-overlay')) {
			return;
		}

		close();
	}, [close]);

	const applySet = (set) => {
		onChangeView({
			...view,
			page: 1,
			filters: Array.isArray(set.filters) ? [...set.filters] : [],
		});
		setActiveId(set.id);
	};

	const onSave = async () => {
		const name = newName.trim();

		if (!name || !canSave) {
			return;
		}

		try {
			const created = await createSet({ name, filters: currentFilters });

			setNewName('');
			setActiveId(created.id);
			notifySuccess(__('Saved filter created.', 'admin-redesign-exploration'));
		} catch (failure) {
			notifyError(failure?.message || __('That filter set could not be saved.', 'admin-redesign-exploration'));
		}
	};

	const onUpdate = async () => {
		if (!activeSet || !isDirty) {
			return;
		}

		try {
			await updateSet(activeSet.id, { filters: currentFilters });
			notifySuccess(__('Saved filter updated.', 'admin-redesign-exploration'));
		} catch (failure) {
			notifyError(
				failure?.message || __('That filter set could not be updated.', 'admin-redesign-exploration'),
			);
		}
	};

	const onSaveRename = async (id) => {
		const name = renameValue.trim();

		if (!name) {
			return;
		}

		try {
			await updateSet(id, { name });
			setRenamingId(null);
			setRenameValue('');
			notifySuccess(__('Saved filter renamed.', 'admin-redesign-exploration'));
		} catch (failure) {
			notifyError(
				failure?.message || __('That filter set could not be renamed.', 'admin-redesign-exploration'),
			);
		}
	};

	const onConfirmDelete = async () => {
		const set = pendingDelete;
		setPendingDelete(null);

		if (!set) {
			return;
		}

		try {
			await deleteSet(set.id);
			notifySuccess(__('Saved filter deleted.', 'admin-redesign-exploration'));
		} catch (failure) {
			notifyError(
				failure?.message || __('That filter set could not be deleted.', 'admin-redesign-exploration'),
			);
		}
	};

	return (
		<div className="admin-redesign__saved-filters">
			{/* A text button beside "Classic view": as a funnel icon it read as a second filter toggle. */}
			<Button
				className="admin-redesign__saved-filters-toggle"
				variant="tertiary"
				isPressed={isOpen}
				aria-expanded={isOpen}
				aria-label={
					sets.length > 0
						? sprintf(
								/* translators: %s: number of saved filter sets. */
								_n(
									'Saved filters, %s saved set',
									'Saved filters, %s saved sets',
									sets.length,
									'admin-redesign-exploration',
								),
								formatNumber(sets.length),
							)
						: undefined
				}
				onClick={() => setIsOpen((open) => !open)}
			>
				{__('Saved filters', 'admin-redesign-exploration')}
			</Button>
			{sets.length > 0 && (
				<span className="admin-redesign__saved-filters-badge" aria-hidden="true">
					{formatNumber(sets.length)}
				</span>
			)}

			{isOpen && (
				<Popover
					className="admin-redesign__saved-filters-popover"
					placement="bottom-end"
					offset={8}
					focusOnMount="firstElement"
					onClose={close}
					onFocusOutside={onFocusOutside}
				>
					<div className="admin-redesign__saved-filters-shelf">
						<div className="admin-redesign__saved-filters-shelf-header">
							<h2>{__('Saved filters', 'admin-redesign-exploration')}</h2>
							<Button
								icon={closeSmall}
								label={__('Close saved filters', 'admin-redesign-exploration')}
								size="compact"
								onClick={close}
							/>
						</div>

						<div className="admin-redesign__saved-filters-shelf-body">
							<SavedFilterSetList
								sets={sets}
								activeId={activeId}
								renamingId={renamingId}
								renameValue={renameValue}
								isSaving={isSaving}
								onApply={applySet}
								onStartRename={(set) => {
									setRenamingId(set.id);
									setRenameValue(set.name);
								}}
								onRenameValueChange={setRenameValue}
								onSaveRename={onSaveRename}
								onCancelRename={() => {
									setRenamingId(null);
									setRenameValue('');
								}}
								onRequestDelete={setPendingDelete}
							/>
						</div>

						{/* A form, so Enter in the name field saves like the button does. */}
						<form
							className="admin-redesign__saved-filters-shelf-footer"
							onSubmit={(event) => {
								event.preventDefault();

								if (canSave && newName.trim() && !isSaving) {
									onSave();
								}
							}}
						>
							{activeSet && isDirty && (
								<Button variant="secondary" disabled={isSaving} onClick={onUpdate}>
									{__('Update saved filter', 'admin-redesign-exploration')}
								</Button>
							)}

							<TextControl
								__nextHasNoMarginBottom
								__next40pxDefaultSize
								label={__('Filter name', 'admin-redesign-exploration')}
								value={newName}
								onChange={setNewName}
								placeholder={__('Name this filter set', 'admin-redesign-exploration')}
								disabled={!canSave || isSaving}
								maxLength={NAME_MAX_LENGTH}
							/>
							<Button
								type="submit"
								variant="primary"
								disabled={!canSave || !newName.trim() || isSaving}
							>
								{__('Save current filters', 'admin-redesign-exploration')}
							</Button>

							{!canSave && (
								<p className="admin-redesign__saved-filters-hint">
									{__(
										'Apply some filters on the list before saving.',
										'admin-redesign-exploration',
									)}
								</p>
							)}
						</form>
					</div>
				</Popover>
			)}

			{pendingDelete && (
				<DeleteSavedFilterModal
					name={pendingDelete.name}
					onConfirm={onConfirmDelete}
					onCancel={() => setPendingDelete(null)}
				/>
			)}
		</div>
	);
};

export default SavedFilters;
