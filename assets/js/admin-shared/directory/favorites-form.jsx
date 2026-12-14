import { __ } from '@wordpress/i18n';
import { useEffect, useState } from '@wordpress/element';
import { Button, TextControl } from '@wordpress/components';

import './directory.css';

/**
 * Whose favorites to show. The directory keeps favorites per WordPress.org account, and the
 * username is remembered for the person, as on the classic screen.
 *
 * @param {object}   props          Component props.
 * @param {string}   props.help     What shows up in the list.
 * @param {string}   props.user     The username in use.
 * @param {Function} props.onSubmit Show another person's favorites.
 * @returns {object} The form.
 */
const FavoritesForm = ({ user, help, onSubmit }) => {
	const [value, setValue] = useState(user);

	useEffect(() => setValue(user), [user]);

	return (
		<form
			className="admin-redesign-directory__favorites"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit(value.trim());
			}}
		>
			<div className="admin-redesign-directory__favorites-row">
				<TextControl
					__next40pxDefaultSize
					__nextHasNoMarginBottom
					label={__('WordPress.org username', 'admin-redesign-exploration')}
					value={value}
					onChange={setValue}
					autoComplete="off"
					spellCheck={false}
				/>
				<Button __next40pxDefaultSize variant="secondary" type="submit" disabled={value.trim() === user} accessibleWhenDisabled>
					{__('Get favorites', 'admin-redesign-exploration')}
				</Button>
			</div>
			<p className="admin-redesign-directory__favorites-help">
				{help}
			</p>
		</form>
	);
};

export default FavoritesForm;
