# The single term editor as a boot page

Can `term.php` (Edit Category, Edit Tag, every custom taxonomy's editor) be a boot page like the term lists, without breaking the plugins that extend it?

**Verdict: yes, in place, with the split view's form and the plugin fields adopted as sections.** The two plugins that matter most here, Yoast SEO and ACF, work unchanged. Yoast needed one thing the other screens did not: core's own name, slug and description fields in the page, because its scripts read and write them by id.

## 1. What core has

`term.php` loads a term (`tag_ID`, optionally `taxonomy`), checks `edit_term`, and prints `edit-tag-form.php`: a `form#edittag` posting to `edit-tags.php` with `action=editedtag`, `tag_ID`, `taxonomy`, the original referer and the `update-tag_{$id}` nonce, then a table with name, slug, parent (hierarchical only) and description. `edit-tags.php` runs `wp_update_term( $tag_ID, $taxonomy, $_POST )` and redirects to the referer with `message=3`, or `message=5&error=1`.

`wp_update_term()` merges the POST over the stored term, so a POST without `name` or `description` keeps the stored ones.

## 2. How plugins extend it

| Hook | Used by | What it carries |
| --- | --- | --- |
| `{$taxonomy}_term_edit_form_tag` | upload fields (`enctype`) | Attributes on the form tag |
| `{$taxonomy}_term_edit_form_top` | Yoast SEO (its description editor) | Anything, above the table |
| `{$taxonomy}_edit_form_fields` | most term-meta plugins | `<tr>` rows inside core's table |
| `{$taxonomy}_edit_form` | ACF field groups, Yoast SEO's metabox | Anything, after the table |
| `edit_term`, `edited_{$taxonomy}` | all of them | Saving from the classic POST |
| `admin_enqueue_scripts( 'term.php' )`, `load-term.php`, `admin_notices` | Yoast SEO, ACF | Scripts, notices |

Yoast SEO's term script also depends on core's markup:

- It reads `#name`, `#slug` and the description for its snippet preview and analysis (`getElementById( 'name' ).value`, which throws without the field).
- Its snippet editor writes `#slug`.
- It prints a `wp_editor()` named `description` on `_term_edit_form_top`, then moves it into core's `.term-description-wrap` cell, copying the old textarea's value into it. Without that cell the editor stays empty, and a classic save would post an empty description.

ACF validates its fields on the form's `submit` event (an ajax round trip, then it submits again). A `form.submit()` skips that, and ACF's server-side check then stops the save on a bare "Validation failed" page.

## 3. The approach

`TermEditScreen` extends `AbstractInPlaceScreen`: it takes over `load-term.php` after every other callback and prints the term screens' page between core's header and footer, so the screen id, `$pagenow` and every hook above stay what plugins expect. The page (`admin-redesign-terms`) gets the term screen's config plus the term's row and an `editor` block, and draws `term-editor.jsx` instead of the list.

- **The form is the split view's.** `term-form.jsx` now exports `useTermForm()` (draft, fields, validity, the REST write) and `TermFormBody` (notices and the DataForm). The pane and drawer use them through `TermForm`, the editor puts them in a settings section with the page's save bar. Registered meta comes along.
- **Plugin output is printed by PHP, as core prints it**, inside core's own `edittag` form, hidden until the page moves it in. `_edit_form_fields` rows share one "More fields" section; `_term_edit_form_top` and `_edit_form` output is split at its headings like profile sections. A meta box that opens with its title (Yoast's postbox) gets the title as its section's, instead of being cut open.
- **One Save, two writes**, as on the core Settings screens: REST for the form, then `requestSubmit()` on the plugin form when one of its fields changed, so plugin `submit` handlers run first. Core saves, the plugins' `edit_term` callbacks read their fields, and the redirect comes back with core's message, shown as a snackbar.
- **Core's fields, hidden, in step with the form.** `render_core_fields()` prints core's name, slug, parent and description rows inside the plugin form, hidden. `use-core-fields.js` writes the form's values into them as they change (firing non-bubbling `input` and `change`, so the plugin form does not count them as its edits, and TinyMCE's content for Yoast's editor), and a script that sets `#name` or `#slug` flows back into the form. They are posted with the plugin form, so a classic save stores what the form shows.
- **A section left empty** after a plugin script moved its markup out (Yoast's description editor) is hidden.
- **The way back** is TermEditReturnLink's validated `admin_redesign_return`, as the header's "All Categories" button.

## 4. Verified

On the worktree's wp-env (WordPress 7.2), with `tests/fixtures/classic-term-fixture.php`, Yoast SEO and ACF (a local field group on categories and the fixture's flat taxonomy, with a required field) active:

1. Categories, tags, the fixture's hierarchical `fixture_genre` (with a text and a boolean registered meta field) and flat `fixture_mood` draw as boot pages. `?classic=1`, a switched-off taxonomy and the screen's own switch give core's screen; a user without `edit_term` gets core's error.
2. Editing the name and a plugin field saves both: REST first, then the classic POST, then core's "Category updated." as a snackbar. The fixture's `edited_{$taxonomy}` callback stored its field, its checkbox and the `_term_edit_form_top` hidden field.
3. The fixture's script, enqueued for the `term.php` hook suffix, stays bound after the move (its character counter counts). Its `$pagenow`-gated notice is adopted into the page.
4. Yoast's box loads without errors and its preview shows the saved name (as on the classic screen, the preview's title does not follow typing in the name; it reruns its analysis on the `input` events the form fires). Editing the slug in Yoast's snippet editor updates the form's slug. The keyphrase saves. The description stays the stored one (no empty or `undefined` description from the editor Yoast moves).
5. An empty required ACF field stops the save with ACF's own message in place; the form's REST changes are saved. A filled one saves through ACF's resubmission.
6. A REST error (a duplicate slug) shows in the form and as a snackbar, and the plugin form is not submitted.
7. Delete asks with the row action's modal, deletes over REST and goes back to the list.
8. From the list, the name link opens the editor and "All Categories" returns to the same search and page. With plugin scripts on the page the app shell loads it as a page; without, it moves without a load.
9. Night: the form, the plugin sections, notices, inputs and Delete read on the dark surface. Yoast's box and ACF's switch keep their own light colours, as on the other screens.

## 5. Gaps and open questions

- Plugin output above core's table (`_term_edit_form_top`) is shown after the form's section, with the rest of the plugin sections, not above it.
- Yoast's slug edit runs into an uncaught `core/editor` error in Yoast's own code ("The entity being edited (postType, undefined) does not have a loaded config"): the boot page has the `core/editor` store registered, which Yoast reads as being in the block editor. The slug still reaches the form and is saved. It does not happen on the classic screen.
- Yoast's description editor is hidden: the description is the form's plain textarea. HTML still saves (Yoast widens the description's allowed HTML either way).
- After Delete, a page with plugin scripts is loaded as a page, so the "Deleted" snackbar does not survive the trip back to the list.
- There is no unsaved-changes warning when leaving with edits, as on the Settings screens.
