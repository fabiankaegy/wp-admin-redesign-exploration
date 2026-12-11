import './boot-layout.css';

/**
 * Shared page shell for the plugin's boot admin screens: a fixed header with the page
 * title (and an optional live subtitle), a scrollable content region, and an optional
 * footer — the settings screen uses the footer for its save bar.
 *
 * The shell owns the height so the content region, not the document, is what scrolls:
 * core's boot layout hands its stage a definite height, and the admin menu and toolbar
 * stay fixed outside of it.
 *
 * @param {object} props                    Component props.
 * @param {string} props.title              Page title shown in the header.
 * @param {object} [props.subtitle]         Secondary header line (counts, status).
 * @param {object} [props.description]      A sentence under the title saying what the page is for.
 * @param {object} [props.navigation]       A row under the title, flush with the header's bottom
 * edge: the list screens' views (All, Mine, each status).
 * @param {object} [props.actions]          Header content aligned to the trailing edge —
 * the list screen puts "Add new", the classic-view link, and the HeaderActions slot here.
 * @param {object} [props.footer]           Footer content, e.g. a save button.
 * @param {string} [props.contentClassName] Extra class(es) for the content region — e.g.
 * `admin-redesign-boot-content--flush` on a page that embeds a DataViews region,
 * so DataViews' own 16–48px toolbar/footer chrome isn't doubled up with the page's base
 * padding (see boot-layout.css).
 * @param {object} props.children           Page content.
 * @returns {object} The layout element.
 */
const AdminPageLayout = ({ title, subtitle, description, navigation, actions, footer, contentClassName, children }) => (
	<div className="admin-redesign-boot">
		<header className="admin-redesign-boot-header">
			<div className="admin-redesign-boot-header__titles">
				<h1>{title}</h1>
				{subtitle && (
					<div className="admin-redesign-boot-header__subtitle">
						{subtitle}
					</div>
				)}
				{description && (
					<p className="admin-redesign-boot-header__description">{description}</p>
				)}
			</div>
			{actions && (
				<div className="admin-redesign-boot-header__actions">{actions}</div>
			)}
			{navigation && (
				<nav className="admin-redesign-boot-header__navigation" aria-label={title}>
					{navigation}
				</nav>
			)}
		</header>
		<div
			className={
				contentClassName
					? `admin-redesign-boot-content ${contentClassName}`
					: 'admin-redesign-boot-content'
			}
		>
			{children}
		</div>
		{footer && <footer className="admin-redesign-boot-footer">{footer}</footer>}
	</div>
);

export default AdminPageLayout;
