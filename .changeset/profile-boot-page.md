---
"admin-redesign": minor
---

Profile and Edit User are now boot pages, rendered in place on `profile.php` and `user-edit.php`. They're laid out in sections: name, contact info, about, personal options, and account management with sessions and a reset link. There's also a section for application passwords, which you can add and revoke without leaving the page.

Saving still goes through core's own form and handler. Fields plugins add with `show_user_profile`, `edit_user_profile` or `personal_options` show up as sections of their own and save exactly as before. If a save has errors, the page comes back with each error under its field and your changes still in place.

The color scheme choice now shows each scheme's colors. Picking one on your own profile applies it and saves it straight away, with no reload, and nothing else you changed is lost.
