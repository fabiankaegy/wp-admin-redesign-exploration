---
"admin-redesign": minor
---

Comments is now a boot page, rendered in place on `edit-comments.php`. It's a table of comments with the author, the text, the post it's on, its status and when it was written. Above it is a row of views (All, Mine, Pending, Approved, Spam, Trash) with counts. You can approve, unapprove, mark as spam or not spam, trash, restore and delete permanently, one at a time or in bulk. You can also edit a comment in place without leaving the list. Every change goes through core's comment functions, so the usual hooks still fire. The counts and the menu's pending bubble update as you go. Columns and row links plugins add to the classic list come through as on Users.
