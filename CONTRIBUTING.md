# Contributing

Use `main` for stable releases and `dev` for integration. Start one branch per ticket from updated `dev`. Use `feature/NEX-XXX-description`, `fix/NEX-XXX-description`, or `chore/NEX-XXX-description`. Open normal PRs into `dev`, review the diff and validation, and merge only after separate owner approval. Release via a `dev`-to-`main` PR and semantic version tag. Hotfixes branch from `main` and are reconciled into `dev`. Respect protections on both branches. Use self-review and automated checks for this solo project.

Use Conventional Commits and write PRs in English. Link the actual GitHub issue number, record acceptance criteria and validation results, and include screenshots for UI changes and known limitations when applicable. Keep credentials and private employer materials out of the repository.

Use [git-manager](.agents/skills/git-manager/SKILL.md) for Git and PRs and [issue-manager](.agents/skills/issue-manager/SKILL.md) for issues. The [development guide](docs/DEVELOPMENT.md) covers setup and examples. [AGENTS.md](AGENTS.md) defines agent permissions.
