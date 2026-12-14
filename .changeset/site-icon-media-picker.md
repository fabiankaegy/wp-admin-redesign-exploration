---
"admin-redesign": minor
---

The Site Icon on Settings → General now opens the boot Media Library as a picker, instead of the classic media frame: the same dense grid, search and filters, drag-and-drop uploads and details panel, locked to images. A picked image that is not already 512 × 512 goes to a square crop step built on `@wordpress/image-editor`, which saves the crop as a new attachment through core's `/wp/v2/media/{id}/edit`.
