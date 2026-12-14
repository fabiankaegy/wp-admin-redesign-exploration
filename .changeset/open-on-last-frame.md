---
"admin-redesign": minor
---

Boot screens no longer open on an empty content area that fills in piece by piece. Each screen keeps a copy of what it drew on its last load in the tab's session storage and paints it on the first frame of the next visit, so core's admin view transition cross-fades into a finished screen. The copy fades out once the live rows, cards or form are drawn. Preview canvases in the split view and the grid now stay hidden until their iframe has finished drawing, template parts included, then fade in once instead of flashing white and pushing the page down. Moving to a row whose record isn't loaded yet keeps the previous preview on screen. The split view also selects its first row during render, so it no longer flashes "Select an item to preview it".
