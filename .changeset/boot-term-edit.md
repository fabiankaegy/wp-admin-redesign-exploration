---
"admin-redesign": minor
---

The single term editor, `term.php` (Edit Category, Edit Tag and every custom taxonomy's), is now a boot page, rendered in place. It shows the term's name in the header with a way back to the exact list you came from, View and Delete, and the split view's form (name, slug, parent, description, registered meta). Fields plugins print on the classic screen, such as Yoast SEO's term box and ACF field groups, follow as sections and save through core's own form, so `edit_term` and `edited_{$taxonomy}` callbacks keep working, and plugin scripts that read core's name, slug and description fields still find them. A taxonomy whose term screen is off keeps the classic editor. Switch the screen off under Settings → Admin DataViews, or open `term.php?…&classic=1`.

Also fixes Save staying disabled in the term form for a term with a boolean meta field, notices showing twice on revisiting a settings-style screen, an empty section for plugin output that was only hidden fields, and unreadable notices, white plugin inputs and accent-coloured Delete buttons on the Night and Slate schemes.
