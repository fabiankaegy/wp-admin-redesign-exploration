/**
 * The list of saved filter sets inside the shelf.
 *
 * Presentational: every piece of state (which set is active, which is being renamed) is the
 * shelf's, so the same list can be reused wherever the sets need to be shown.
 */

import { Button, TextControl } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { trash as trashIcon } from '@wordpress/icons';

import { NAME_MAX_LENGTH } from './helpers';

/**
 * Inline rename row.
 *
 * @param {object}   props                     Component props.
 * @param {string}   props.value               Current input value.
 * @param {Function} props.onChange            Input change handler.
 * @param {Function} props.onSave              Save handler.
 * @param {Function} props.onCancel            Cancel handler.
 * @param {boolean}  props.isSaving            Whether a write is in flight.
 * @returns {object} The rename row.
 */
const RenameRow = ({ value, onChange, onSave, onCancel, isSaving }) => (
	<div className="admin-redesign__saved-filters-rename">
		<TextControl
			__nextHasNoMarginBottom
			__next40pxDefaultSize
			label={__('Name', 'admin-redesign-exploration')}
			hideLabelFromVision
			value={value}
			onChange={onChange}
			maxLength={NAME_MAX_LENGTH}
			onKeyDown={(event) => {
				// Enter that confirms an IME composition (Japanese, Chinese) is not a submit.
				if (event.nativeEvent.isComposing || event.keyCode === 229) {
					return;
				}

				if (event.key === 'Enter') {
					event.preventDefault();
					onSave();
				}

				// The rename is the top layer: Escape cancels it and leaves the shelf open.
				if (event.key === 'Escape') {
					event.preventDefault();
					event.stopPropagation();
					onCancel();
				}
			}}
		/>
		<div className="admin-redesign__saved-filters-rename-actions">
			<Button
				variant="primary"
				size="compact"
				disabled={isSaving || !value.trim()}
				onClick={onSave}
			>
				{__('Save', 'admin-redesign-exploration')}
			</Button>
			<Button variant="tertiary" size="compact" onClick={onCancel}>
				{__('Cancel', 'admin-redesign-exploration')}
			</Button>
		</div>
	</div>
);

/**
 * Saved filter sets.
 *
 * @param {object}   props                       Component props.
 * @param {Array}    props.sets                  Saved sets.
 * @param {string}   [props.activeId]            The applied set's ID, if any.
 * @param {string}   [props.renamingId]          The set being renamed, if any.
 * @param {string}   props.renameValue           Rename input value.
 * @param {boolean}  props.isSaving              Whether a write is in flight.
 * @param {Function} props.onApply               Apply a set.
 * @param {Function} props.onStartRename         Begin renaming a set.
 * @param {Function} props.onRenameValueChange   Rename input change handler.
 * @param {Function} props.onSaveRename          Commit a rename.
 * @param {Function} props.onCancelRename        Abandon a rename.
 * @param {Function} props.onRequestDelete       Ask to delete a set.
 * @returns {object} The list element.
 */
const SavedFilterSetList = ({
	sets,
	activeId,
	renamingId,
	renameValue,
	isSaving,
	onApply,
	onStartRename,
	onRenameValueChange,
	onSaveRename,
	onCancelRename,
	onRequestDelete,
}) => {
	if (!sets.length) {
		return (
			<p className="admin-redesign__saved-filters-empty">
				{__('No saved filters for this list yet.', 'admin-redesign-exploration')}
			</p>
		);
	}

	return (
		<ul className="admin-redesign__saved-filters-list">
			{sets.map((set) => {
				const isActive = set.id === activeId;

				if (renamingId === set.id) {
					return (
						<li key={set.id} className="admin-redesign__saved-filters-item">
							<RenameRow
								value={renameValue}
								onChange={onRenameValueChange}
								onSave={() => onSaveRename(set.id)}
								onCancel={onCancelRename}
								isSaving={isSaving}
							/>
						</li>
					);
				}

				return (
					<li
						key={set.id}
						className={`admin-redesign__saved-filters-item${
							isActive ? ' is-active' : ''
						}`}
					>
						{/* Pressed, not primary: the shelf's one primary action is "Save current filters". */}
						<Button
							className="admin-redesign__saved-filters-apply"
							variant="secondary"
							isPressed={isActive}
							onClick={() => onApply(set)}
						>
							<span dir="auto">{set.name}</span>
						</Button>
						<div className="admin-redesign__saved-filters-item-actions">
							<Button
								variant="tertiary"
								size="compact"
								onClick={() => onStartRename(set)}
							>
								{__('Rename', 'admin-redesign-exploration')}
							</Button>
							<Button
								icon={trashIcon}
								size="compact"
								label={sprintf(
									/* translators: %s: saved filter name. */
									__('Delete “%s”', 'admin-redesign-exploration'),
									set.name,
								)}
								onClick={() => onRequestDelete(set)}
							/>
						</div>
					</li>
				);
			})}
		</ul>
	);
};

export default SavedFilterSetList;
