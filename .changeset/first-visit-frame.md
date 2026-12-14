---
"admin-redesign": patch
---

Boot screens now keep their last-frame copy in local storage for the length of the login session, filed per screen rather than per URL, so new tabs and filtered or paginated URLs open on a finished screen too, and the login page deletes the copies.
