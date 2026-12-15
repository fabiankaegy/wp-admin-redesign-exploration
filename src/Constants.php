<?php
/**
 * Shared constants.
 *
 * One home for the strings that appear on both sides of a boundary — an option key a
 * reader and a writer must agree on, a REST namespace PHP registers and JavaScript
 * requests, a post type support flag other plugins probe. Nothing here is a setting; a
 * value that a site may change lives in the settings record instead.
 *
 * @package AdminRedesign
 */

namespace AdminRedesign;

/**
 * Constants.
 *
 * @package AdminRedesign
 */
class Constants {

	/**
	 * Post type support flag added for every registered list.
	 *
	 * `post_type_supports( $post_type, Constants::POST_TYPE_SUPPORT )` is the cheapest
	 * probe for "does this post type have a DataViews list", and it works from anywhere
	 * without reaching into the registry.
	 *
	 * @var string
	 */
	public const POST_TYPE_SUPPORT = 'admin-redesign';

	/**
	 * REST namespace.
	 *
	 * @var string
	 */
	public const REST_NAMESPACE = 'admin-redesign/v1';

	/**
	 * REST route for the paginated term-list read, relative to the namespace.
	 *
	 * A route of its own rather than a `taxonomy` parameter on the post-list route: the two read
	 * different objects, take different query arguments, and answer to different capabilities, so
	 * one route serving both would branch on its first parameter before doing anything else.
	 *
	 * @var string
	 */
	public const REST_ROUTE_TERMS = 'admin-dataviews/terms';

	/**
	 * REST route for per-user saved filter sets, relative to the namespace.
	 *
	 * @var string
	 */
	public const REST_ROUTE_SAVED_FILTERS = 'admin-dataviews/saved-filters';

	/**
	 * REST route base for the plugins screen's writes, relative to the namespace.
	 *
	 * Only the operations core's own `/wp/v2/plugins` cannot do live here — activation,
	 * deactivation and deletion all go through the core endpoint. In practice that is one
	 * route, `…/plugins/update`, because core has no update-to-new-version path at all.
	 *
	 * @var string
	 */
	public const REST_ROUTE_PLUGINS = 'admin-dataviews/plugins';

	/**
	 * REST route base for the themes screen's writes, relative to the namespace.
	 *
	 * `/wp/v2/themes` is entirely read-only, so activate, update and delete are all here.
	 *
	 * @var string
	 */
	public const REST_ROUTE_THEMES = 'admin-dataviews/themes';

	/**
	 * REST route base for the Add Plugins screen's reads, relative to the namespace.
	 *
	 * Core has no REST route that searches the plugin directory, so these two answer from
	 * `plugins_api()`. Installing and activating stay on core's `/wp/v2/plugins`.
	 *
	 * @var string
	 */
	public const REST_ROUTE_PLUGIN_DIRECTORY = 'admin-dataviews/plugin-directory';

	/**
	 * REST route base for the Add Themes screen, relative to the namespace.
	 *
	 * Core has no REST route that searches the theme directory or installs from it, so these
	 * answer from `themes_api()` and `Theme_Upgrader`. Activating is `REST_ROUTE_THEMES`.
	 *
	 * @var string
	 */
	public const REST_ROUTE_THEME_DIRECTORY = 'admin-dataviews/theme-directory';

	/**
	 * Default `restPath` for a registered term list — the full path the client requests.
	 *
	 * @var string
	 */
	public const DEFAULT_TERMS_REST_PATH = '/' . self::REST_NAMESPACE . '/' . self::REST_ROUTE_TERMS;

	/**
	 * Option holding the settings record (one object, per-post-type toggles).
	 *
	 * @var string
	 */
	public const OPTION_SETTINGS = 'admin_redesign_settings';

	/**
	 * User meta key holding saved filter sets, keyed by post type.
	 *
	 * @var string
	 */
	public const SAVED_FILTERS_META = 'admin_redesign_saved_filters';

	/**
	 * Prefix a derived page slug gets, when a list config does not supply its own.
	 *
	 * @var string
	 */
	public const PAGE_SLUG_PREFIX = 'admin-redesign-';

	/**
	 * Prefix a derived TERM screen's page slug gets, when a config does not supply its own.
	 *
	 * Starts with `PAGE_SLUG_PREFIX`, which is load-bearing: `Admin\ClassicChrome` recognizes this
	 * plugin's own boot pages by looking for that prefix in the admin hook suffix, so a term screen
	 * is excluded from the classic frame without knowing it exists.
	 *
	 * A post type literally named `terms-<taxonomy>` would produce the same slug as the taxonomy's
	 * term screen. The two registries are separate, so nothing collides in memory — the two screens
	 * would simply share a URL, with whichever registered its submenu page last winning. Not a name
	 * WordPress reserves, and not one this constant can defend against; a config's own `pageSlug`
	 * is the way out.
	 *
	 * @var string
	 */
	public const TERMS_PAGE_SLUG_PREFIX = self::PAGE_SLUG_PREFIX . 'terms-';

	/**
	 * Admin page slug of the settings screen.
	 *
	 * @var string
	 */
	public const SETTINGS_PAGE_SLUG = 'admin-redesign-settings';

	/**
	 * Admin page slug of the plugins screen.
	 *
	 * @var string
	 */
	public const PLUGINS_PAGE_SLUG = 'admin-redesign-plugins';

	/**
	 * Admin page slug of the themes screen.
	 *
	 * @var string
	 */
	public const THEMES_PAGE_SLUG = 'admin-redesign-themes';

	/**
	 * Admin page slug of the media screen.
	 *
	 * @var string
	 */
	public const MEDIA_PAGE_SLUG = 'admin-redesign-media';

	/**
	 * Settings-record key for the plugins screen toggle.
	 *
	 * The settings record is keyed by post type for the list screens; the two screens that
	 * are not about a post type at all take a key of their own in the same record, so one
	 * option and one form serve every screen this plugin installs.
	 *
	 * @var string
	 */
	public const SCREEN_PLUGINS = 'plugins';

	/**
	 * Settings-record key for the themes screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_THEMES = 'themes';

	/**
	 * Settings-record key for the media screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_MEDIA = 'media';

	/**
	 * Settings-record key for the Settings → General screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_GENERAL = 'options_general';

	/**
	 * Settings-record key for the Settings → Writing screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_WRITING = 'options_writing';

	/**
	 * Settings-record key for the Settings → Reading screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_READING = 'options_reading';

	/**
	 * Settings-record key for the Settings → Discussion screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_DISCUSSION = 'options_discussion';

	/**
	 * Settings-record key for the Settings → Media screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_MEDIA = 'options_media';

	/**
	 * Settings-record key for the Settings → Permalinks screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_PERMALINK = 'options_permalink';

	/**
	 * Settings-record key for the Settings → Privacy screen toggle.
	 *
	 * @var string
	 */
	public const SCREEN_OPTIONS_PRIVACY = 'options_privacy';

	/**
	 * Settings record key for Tools → Available Tools.
	 *
	 * @var string
	 */
	public const SCREEN_TOOLS = 'tools';

	/**
	 * Settings record key for Tools → Export.
	 *
	 * @var string
	 */
	public const SCREEN_EXPORT = 'export';

	/**
	 * Settings record key for Tools → Import.
	 *
	 * @var string
	 */
	public const SCREEN_IMPORT = 'import';

	/**
	 * Settings record key for Tools → Theme File Editor and Plugin File Editor.
	 *
	 * @var string
	 */
	public const SCREEN_FILE_EDITORS = 'file_editors';

	/**
	 * Settings record key for Comments.
	 *
	 * @var string
	 */
	public const SCREEN_COMMENTS = 'comments';

	/**
	 * Settings record key for Users → All Users.
	 *
	 * @var string
	 */
	public const SCREEN_USERS = 'users';

	/**
	 * Settings record key for Users → Add User.
	 *
	 * @var string
	 */
	public const SCREEN_USER_NEW = 'user_new';

	/**
	 * Settings record key for Profile, and Edit User.
	 *
	 * @var string
	 */
	public const SCREEN_PROFILE = 'profile';

	/**
	 * Settings record key for Tools → Site Health.
	 *
	 * @var string
	 */
	public const SCREEN_SITE_HEALTH = 'site_health';

	/**
	 * Settings record key for Tools → Export Personal Data and Erase Personal Data.
	 *
	 * @var string
	 */
	public const SCREEN_PRIVACY_REQUESTS = 'privacy_requests';

	/**
	 * Settings record key for Dashboard → Updates.
	 *
	 * @var string
	 */
	public const SCREEN_UPDATES = 'updates';

	/**
	 * Settings record key for the Dashboard.
	 *
	 * @var string
	 */
	public const SCREEN_DASHBOARD = 'dashboard';

	/**
	 * Settings record key for Plugins → Add Plugin.
	 *
	 * @var string
	 */
	public const SCREEN_PLUGIN_INSTALL = 'plugin_install';

	/**
	 * Settings record key for Appearance → Add Theme.
	 *
	 * @var string
	 */
	public const SCREEN_THEME_INSTALL = 'theme_install';

	/**
	 * Settings record key for the single term editor (`term.php`: Edit Category, Edit Tag, …).
	 *
	 * @var string
	 */
	public const SCREEN_TERM_EDIT = 'term_edit';

	/**
	 * Settings record key for the About pages (What's New, Credits, Freedoms, Privacy, Get Involved).
	 *
	 * @var string
	 */
	public const SCREEN_ABOUT = 'about';

	/**
	 * Settings record key for Authorize Application (`authorize-application.php`).
	 *
	 * @var string
	 */
	public const SCREEN_AUTHORIZE_APPLICATION = 'authorize_application';

	/**
	 * Settings record key for Settings → Privacy → Policy Guide (`privacy-policy-guide.php`).
	 *
	 * @var string
	 */
	public const SCREEN_PRIVACY_POLICY_GUIDE = 'privacy_policy_guide';

	/**
	 * Settings record key for All Settings (`options.php`).
	 *
	 * @var string
	 */
	public const SCREEN_ALL_SETTINGS = 'all_settings';

	/**
	 * Settings record key for Media → Add Media File.
	 *
	 * @var string
	 */
	public const SCREEN_MEDIA_NEW = 'media_new';

	/**
	 * Settings record key for the single attachment's edit screen (`post.php` for an attachment).
	 *
	 * @var string
	 */
	public const SCREEN_ATTACHMENT_EDIT = 'attachment_edit';

	/**
	 * Slug of the generated boot page that renders Settings → General in place.
	 *
	 * @var string
	 */
	public const OPTIONS_GENERAL_PAGE_SLUG = 'admin-redesign-options-general';

	/**
	 * Default page size, and the ceiling the REST controller clamps `perPage` to.
	 *
	 * @var int
	 */
	public const PER_PAGE_DEFAULT = 20;

	/**
	 * Hard ceiling on `perPage`. A list is never fetched unbounded at any page size.
	 *
	 * @var int
	 */
	public const PER_PAGE_MAX = 100;
}
