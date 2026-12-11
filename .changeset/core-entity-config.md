---
"admin-redesign": minor
---

Post lists are built on WordPress 7.2's entity config. Rows are core records from `/wp/v2/<rest_base>`, and the fields and actions come from core's entity fields and actions registries: core's own author, status, date and featured image cells, and core's view, revisions, rename, trash, restore and delete actions. A field or action another plugin registers for the post type appears on the list with no code. The list's own filters, sorts, hierarchy and Enterprise Search routing still apply, through an `admin_redesign` param on core's route.

Removed: the `admin-redesign/v1/admin-dataviews/list` and `…/field` routes, the `admin_redesign_update_field` filter, and the `restPath` list option. Writes go through core's REST route. Totals are now core's exact count rather than a lower bound on large filtered lists.
