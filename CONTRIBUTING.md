# Contributing to Paseo Workboard

## Language

Use English for repository content, including documentation, comments, UI and accessibility labels, error messages, examples, screenshots, tests and commit messages. Preserve user input and saved workspace data in their original language. Search and filtering should continue to work with multilingual chats.

## Documentation

Keep the README short enough to skim. Put instructions for people in the [user guide](docs/guide.md) and tool formats in the [agent guide](skills/paseo-workboard/SKILL.md).

## Commits

Follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/). Start the subject with a type, an optional scope in parentheses, a colon and a space, then a concise imperative description.

```text
feat(board): show the most recent experiment
fix(history): keep the selected revision when loading earlier changes
docs: explain how to move an existing installation
test(journal): cover multilingual search
```

Use `feat` for features and `fix` for bug fixes. Other common types include `docs`, `test`, `refactor`, `build`, `ci` and `chore`. Mark breaking changes with `!` before the colon or a `BREAKING CHANGE:` footer explaining how to migrate. Keep unrelated changes in separate commits.

## Build and check

Work in a separate checkout, because plugin updates can replace files in the installed copy. Run these commands from the repository root. The build creates the runtime and guide modules used by the type checker.

```sh
npm ci --ignore-scripts
npm run build
npm run typecheck
npm run lint
npm test
git diff --check
```

`npm run format` applies the formatter and the safe lint fixes. Component tests render the client with [small doubles](client/testing) for React Native and the Paseo host, so also try UI changes in a browser.

For UI changes, check compact and wide views in light and dark themes. The board design kit is in [client/kit.css](client/kit.css). When you change its classes, states or size limits, update the [agent guide](skills/paseo-workboard/SKILL.md#design) too. A test compares them. Use sample data in screenshots. Keep generated files, personal board exports and local databases out of commits.

## Release

Set the new version in `package.json`, `package-lock.json` and `buildLabel` in `shared/protocol.ts`, then run every check above. Commit it as `chore(release): vX.Y.Z`, tag that commit `vX.Y.Z` and publish a GitHub release with the notes.
