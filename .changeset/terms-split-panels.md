---
"admin-redesign": patch
---

Term screens in the split layout now use the post list's two panels: the term list in one, the selected term's form in the other, on the admin's frame. "Classic view" moves to the command palette there, as it does on the post list.

The term list's rows are now the name and one quiet line under it, "In Travel · 13 items", instead of the name, the slug and a bare parent and count. Clicking the parent in that line filters to its children again; the row's own click target used to cover it.

In a list layout (the post list's split view and the term screens) a row's title no longer opens the editor: the whole row selects it, and the editor is in the panel and the row's actions. The table and the grid keep the title link.
