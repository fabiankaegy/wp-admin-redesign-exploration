---
"admin-redesign": minor
---

The Site Icon on Settings → General now opens the boot Media Library as a picker, instead of the classic media frame, laid out after Gutenberg's media modal design: the upload action in the header, the grid locked to images, a details panel on demand, and a footer with the count or the upload status and one primary action. A picked image that is not already 512 × 512 goes to a square crop step built on `@wordpress/image-editor`, with the media editor's rotate, flip and zoom tools, which saves the crop as a new attachment through core's `/wp/v2/media/{id}/edit`. The picker turns away files of the wrong kind with a note instead of uploading them, stacks its footer on a narrow window, shows its snackbars over the modal, and keeps its tools visible in dark schemes. The Media Library no longer shows a file twice when several share an upload time, and General Settings no longer re-renders on every store change while nothing is edited.
