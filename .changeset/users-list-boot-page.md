---
"admin-redesign": minor
---

Users → All Users is now a boot page, rendered in place on `users.php`. It's a table of people with their avatar, email, role and post count. Above it is a row of views: All, then each role with its count. Search, sorting and role filtering run on the server, so long lists stay fast. From a row you can edit a person, change their role, send a password reset or delete them. Deleting asks what should happen to their content, as the classic screen does. Columns and row links that other plugins add to the classic list come through with the plugins' own markup and URLs. Multisite keeps the classic screen.
