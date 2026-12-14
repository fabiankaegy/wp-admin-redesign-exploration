---
"admin-redesign": minor
---

Users → Add User is now a boot page, rendered in place on `user-new.php`, with sections for the account and for access. A strong password is filled in for you. Saving goes through core's own form, so fields plugins add on `user_new_form` and save on `user_register` keep working. If the save has errors (a username or email that's taken, say), the page comes back with each error under its field and your values kept. A successful save lands on All Users with "New user created." and a link to edit them. Multisite keeps the classic screen.
