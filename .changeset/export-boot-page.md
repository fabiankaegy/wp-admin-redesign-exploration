---
"admin-redesign": minor
---

Tools → Export is now a boot page, rendered in place on `export.php`. You choose what to export, and for posts, pages and media you can narrow it down by category, author, date range and status, with only the filters for your choice showing. "Download export file" sends those choices to core's own export handler, so you get the same WXR file as before. Filters plugins add on `export_filters` go along in the same request.
