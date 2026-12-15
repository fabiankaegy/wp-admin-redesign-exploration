# Add Media File and the attachment edit screen as boot pages

Can `media-new.php` and `post.php` for an attachment become boot pages without breaking what plugins add to them?

**Verdict: yes, both, in place.** Neither needed a redirect into the Media Library. Add Media File is a thin page on the library's upload queue. The edit screen reuses the library's details form, and puts everything a plugin can add to the classic screen into a classic form that still posts to `post.php`.

## 1. What plugins hook

### Add Media File

`media-new.php` prints `media_upload_form()`, which fires, in order: `pre-upload-ui`, `pre-plupload-upload-ui`, `post-plupload-upload-ui`, `pre-html-upload-ui`, `post-html-upload-ui`, `post-upload-ui`, and `upload_ui_over_quota` on a multisite without space. Core hooks only `media_upload_flash_bypass` (the "try the browser uploader" line) and `media_upload_html_bypass`.

What plugins print there is text and links, mostly: notes on what happens to an upload, limits, a link to settings. A field printed there does nothing on the classic screen either. plupload sends its own `multipart_params` (`post_id`, `_wpnonce`, `type`, `tab`, `short`), not the form. A plugin that wants a value with each upload hooks `plupload_init` or `wp_handle_upload_prefilter`, and the second still runs for a REST upload.

So the page prints the four `*-upload-ui` actions it can show (not the HTML uploader's pair, which belong to the browser uploader) and moves the output under the drop area.

### The edit screen

`edit-form-advanced.php` for an attachment:

- `register_and_do_post_meta_boxes()`: Save (`submitdiv`), Metadata (`attachment-id3`, audio and video), one box per attachment taxonomy, Discussion, Comments, Slug, Author, Featured image (audio and video with theme support), then `add_meta_boxes` and `add_meta_boxes_attachment`.
- `edit_form_image_editor()` on `edit_form_after_title`: the image, the classic image editor, alt text, caption, description, and `get_compat_media_markup()`, which is `attachment_fields_to_edit` minus core's own fields.
- `post_edit_form_tag`, `edit_form_top`, `edit_form_after_title`, `edit_form_after_editor`, `edit_form_advanced`.

Saving is `post.php?action=editpost`: `edit_post()` applies `attachment_fields_to_save` to the `attachments[ID][…]` fields and fires `edit_attachment` and `save_post`. One trap: `_wp_translate_postdata()` sets `comment_status` and `ping_status` to `closed` when the form leaves them out, so a form that posts to `editpost` has to carry the Discussion box's checkboxes even when nobody sees them.

## 2. What the pages do

### Add Media File

`MediaNewScreen` (an `AbstractInPlaceScreen`). The app is a drop area, a list, and `useUploads()` from the library. Core already isolates `media-new.php` for client-side media processing by screen id, so images are processed in the browser where they can be. The library's config is printed beside the page's own, because the queue reads it.

`useUploads()` gained two things on the way: it keeps the finished file's URL (for Copy URL), and the server-side path passes the allowed MIME types to `uploadMedia()`, so a refused type fails at once with core's message instead of after the upload.

### The edit screen

`AttachmentEditScreen`, on `load-post.php`, only for `action=edit` on an attachment the actor may edit. Two panels, the Media Library's: the file on the left, the library's details form on the right (`buildForm()` is now exported from `details-panel.jsx`), saved over REST.

Under the form, a classic form that posts to `post.php`, with core's hidden fields and nonce, holding: compat fields, every meta box but Save (each keeps its id and `.inside`), and the `edit_form_*` output. Boxes hidden in Screen Options are rendered `hidden`, so they still post. Update saves REST first and submits the form only when one of its fields changed.

Meta boxes are registered before the header, where the classic screen does it, because plugins enqueue a box's assets from `add_meta_boxes`. The classic image editor that `register_and_do_post_meta_boxes()` queues is taken off again.

### Image editing

The Site Icon crop uses `@wordpress/image-editor` with `POST /wp/v2/media/{id}/edit`, which writes a **new** attachment. That fits a crop for a different purpose; it does not fit a file's own edit screen, where the classic editor edits the file in place and keeps the original. So this page draws the same canvas and saves through core's `image-editor` ajax handler, the classic editor's own: `getImageEdit()` becomes its history (a flip as axis bits, a rotation with the sign turned, a crop in pixels with `r: 1` so the handler does not rescale it from a preview). Restore (`do=restore`) and Scale (`do=scale`) are the same handler's.

Rotation is in quarter turns. The handler applies the crop to the rotated image, and only a quarter turn has a size the page knows without asking the server.

## 3. What stays classic

- Add Media File: a POST (the browser uploader), `?browser-uploader`, `?post_id=`, and a multisite out of space.
- The edit screen: a POST, another post type, a trashed file, a file whose post lock another editor holds, and `replace_editor`. The page takes no lock of its own: it has no heartbeat, and a lock nobody refreshes would send everyone else to the takeover dialog for 150 seconds.
- `?classic=1` on either, and each screen's switch in Settings → Admin DataViews.

## 4. Gaps

- A meta box whose script expects the classic screen's `post` script (postbox toggles, the tags box's suggest) is shown but may not behave. The tags box for a non-hierarchical attachment taxonomy is the core case; core registers none.
- The page holds no post lock while it is open (see above).
- The Featured image box of an audio or video file opens core's classic media modal, which is loaded for it, rather than the boot library picker.
