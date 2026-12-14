/**
 * The directory's lists, as the header's views row. A tab a plugin added is a link to the classic
 * screen, which is where that plugin draws it.
 *
 * @param {object}   props          Component props.
 * @param {Array}    props.tabs     `{ id, label, url? }`, in order.
 * @param {string}   props.current  The list showing; none while searching.
 * @param {Function} props.onChoose Show a list.
 * @returns {object} The row.
 */
const Lists = ({ tabs, current, onChoose }) => (
	<ul className="admin-redesign-views-nav">
		{tabs.map((tab) => (
			<li key={tab.id}>
				{tab.url ? (
					<a className="admin-redesign-views-nav__item" href={tab.url}>
						{tab.label}
					</a>
				) : (
					<button
						type="button"
						className="admin-redesign-views-nav__item"
						aria-current={current === tab.id ? 'true' : undefined}
						onClick={() => onChoose(tab.id)}
					>
						{tab.label}
					</button>
				)}
			</li>
		))}
	</ul>
);

export default Lists;
