---
"admin-redesign": minor
---

The list layout is now the Site Editor's Pages screen: the screen's views (All, Published, Scheduled, Drafts, Pending, Private, Trash) in a dark column, the list in a panel with its own header, and the preview in a second panel. The views are core's `view_list` where the post type has one, otherwise derived from the registered statuses; picking one sets the status filter, so it lives in the URL. Rows show the thumbnail, the title, and the author and status under it. A layout no longer inherits another layout's columns from the configured or remembered view.
