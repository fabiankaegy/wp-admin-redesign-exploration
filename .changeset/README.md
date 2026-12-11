# Changesets

Every pull request that changes what the plugin does adds a changeset: run `npx changeset`, pick
the bump, and describe the change for someone reading the changelog. Commit the generated file.

- `patch`: a fix.
- `minor`: a new feature, or a change in behaviour.
- `major`: a change that breaks a filter, hook or URL someone may rely on.

A pull request that changes nothing a user would notice (CI, docs, refactors) can add an empty
changeset instead: `npx changeset --empty`.

On `main`, the Release workflow collects pending changesets into a "Version Packages" pull
request. Merging that bumps the version in `package.json` and the plugin header, writes
`CHANGELOG.md`, tags `vX.Y.Z` and publishes a GitHub Release with the installable zip.
