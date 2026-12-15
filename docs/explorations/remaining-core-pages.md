# The remaining one-off core pages

The About pages, Authorize Application, the Privacy Policy Guide, `options.php` and the `update.php` progress screens. What each one became, and why most of them are not rewritten.

## The shape they share: core keeps rendering

Every other in-place screen takes over `load-{file}`, prints its boot page between core's header and footer, and exits before core's file draws anything. That does not work here:

- **The About pages' content is the release.** `about.php` is rewritten for every release: new strings, new images, new links. Copying it into a boot page means a screen that is wrong the day the next version ships. `credits.php` reads `wp_credits()` from WordPress.org.
- **Authorize Application does its work before it draws.** It validates the request (`wp_is_authorize_application_password_request_valid()`), checks Basic Auth and whether the account may have application passwords, and ends in `wp_die()` when any of that fails. That code runs *after* `load-authorize-application.php`, so a page that exits there would skip it.
- **`options.php` is every settings form's save target**, and on a GET a form plugins can't print into but core fills from every option.

So `AbstractAdoptedScreen` lets core's file run as always and prints the boot page inside it, on `all_admin_notices`: the last thing `admin-header.php` does before core prints its own markup. The generated page already hides every other `div` in `#wpbody-content`, so core's markup stays in the document, out of sight, and the app reads what it needs from it and moves in what it shows. Moving, not copying, keeps scripts bound to it (core's, a plugin's) working. A POST, `?classic=1`, the switch being off, or a browser without JavaScript all end up on core's screen without any code of ours deciding it.

The config a screen reads is computed on the page's `_init`, which fires on `admin_enqueue_scripts` inside core's header, after core's file has settled its own values. Authorize Application reads `$app_name`, `$success_url` and `$reject_url` from there: they are globals because the file is the request's entry script.

## Per screen

| Screen | Treatment | What stays core's |
| --- | --- | --- |
| About pages | Core's sections moved into the page; `about.css`'s custom properties and type scale pointed at the `--wpds-*` tokens. Heading, tagline and tabs read from core's markup into the header. The tabs join the app shell. | Every string, image and link, and `wp_credits()`. |
| Authorize Application | Rewritten in React: request, outcomes, approve and reject. | Request validation and every `wp_die()`; the REST route; the `wp_application_passwords_approve_app_request` filter and the `…_success`, `…_error`, `…_reject_app` actions; the redirect URL, built character for character as `auth-app.js` builds it; the no-JS POST. Fields printed on `wp_authorize_application_password_form` are moved into the form. |
| Privacy Policy Guide | Rewritten in React from `WP_Privacy_Policy_Content::get_suggested_policy_text()`. | The list plugins fill with `wp_add_privacy_policy_content()`, the Updated / Removed state, and what the copy button copies (the text without `.privacy-policy-tutorial`). |
| All Settings | Core's form moved in, styled as a table; a search over names and values; the save bar submits core's own `Update` button. | The rows, names, nonce, the read-only serialized options, the save. |
| `update.php` | CSS only, in `classic-chrome.css`, which already drew this screen. | The upgrader and its skins, maintenance mode, the filesystem credentials form. |

`update.php` stays a classic screen on purpose. The upgrader skins print their log as the work happens, flushing as they go; a boot page would have to wait for the end or re-implement the skins. The existing stylesheet already gave it the boot header and a log panel; it had three bugs (an invisible primary button, a blanked "Go to Plugin Installer" link and a 40rem cap from `themes.css`), now fixed, and the replace-on-upload table is drawn in the page's type.

## Not done

- A DataViews table for `options.php`. It would need a REST read of every option and a write path that respects core's rules for serialized and unregistered options. Core's form with a search is most of the value at a fraction of the size.
- Multisite's "access to N sites" sentence on Authorize Application. Core prints it in its markup; the boot page does not show it yet.
- Views rows linking the Privacy settings screen and the Policy Guide, as core's tabs do. The Privacy settings screen is drawn by the generic settings page, which has no views row; the guide links back from its header.
