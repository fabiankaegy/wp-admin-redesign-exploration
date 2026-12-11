---
"admin-redesign": patch
---

Moving between two boot pages no longer flashes. Before, the old page zoomed out over a grey frame and the new one popped in. Now the content frame is drawn from the first paint and stays where it is: the old content fades out, then the new content fades in once it renders. This works on every color scheme, dark ones included.
