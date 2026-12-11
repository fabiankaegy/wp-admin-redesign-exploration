---
"admin-redesign": minor
---

Tools → Export Personal Data and Erase Personal Data are now boot pages, rendered in place on their own screens. Each is a table of requests with core's status tabs, search and sorting. You can add a request with or without a confirmation email, resend the confirmation, mark a request completed, or delete it, one at a time or in bulk. Downloading, emailing and erasing data run through core's own exporters and erasers, so the ones plugins register take part too. Progress shows in the request's row, and the outcome appears above the table. A small REST route backs the list, since core has no endpoint for these requests.
