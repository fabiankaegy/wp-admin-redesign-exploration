import { __, _n, sprintf } from '@wordpress/i18n';
import { Icon, starFilled } from '@wordpress/icons';

import { formatNumber } from '../format-number';
import './directory.css';

/**
 * A rating out of five, with how many people gave one.
 *
 * @param {object} props            Component props.
 * @param {number} props.rating     The directory's rating, 0–100.
 * @param {number} props.numRatings How many ratings.
 * @returns {object} The rating.
 */
const Rating = ({ rating, numRatings }) => {
	if (!numRatings) {
		return <span>{__('No ratings yet', 'admin-redesign-exploration')}</span>;
	}

	const outOfFive = (rating / 20).toFixed(1);

	return (
		<span
			className="admin-redesign-directory__rating"
			aria-label={sprintf(
				/* translators: 1: rating out of five, 2: number of ratings. */
				_n('Rated %1$s out of 5 by %2$s person', 'Rated %1$s out of 5 by %2$s people', numRatings, 'admin-redesign-exploration'),
				outOfFive,
				formatNumber(numRatings),
			)}
		>
			<Icon icon={starFilled} size={16} />
			<span aria-hidden="true">
				<strong>{outOfFive}</strong> ({formatNumber(numRatings)})
			</span>
		</span>
	);
};

export default Rating;
