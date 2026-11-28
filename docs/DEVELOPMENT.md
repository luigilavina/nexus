# Development workflow

## GitHub CLI setup

Install GitHub CLI on Windows with Winget. See the [GitHub CLI installation guide](https://github.com/cli/cli#installation) for other platforms.

```powershell
winget install --id GitHub.cli --exact
gh --version
gh auth login --hostname github.com --git-protocol https --web
gh auth status --active --hostname github.com
gh issue view 1 --repo github.com/luigilavina/nexus
```

Complete authentication in your browser using the intended account. Keep the one-time code, credentials, and authentication output private. Run issue commands from the Nexus checkout.

## Codex Skills

Open the Nexus checkout in Codex so it can discover the versioned Skills under `.agents/skills/`. If a new or edited Skill is missing from the picker, start a fresh Codex session from the repository. Use `$` to select a Skill and give it an action and any arguments in the same prompt. These examples are Codex prompts.

| Skill | Actions | Example |
| --- | --- | --- |
| [git-manager](../.agents/skills/git-manager/SKILL.md) | `status`, `start NEX-XXX`, `commit`, `push`, `pr`, `review`, `merge` | `$git-manager status` |
| [issue-manager](../.agents/skills/issue-manager/SKILL.md) | `create`, `list`, `view NEX-XXX`, `update NEX-XXX`, `close NEX-XXX`, `backlog` | `$issue-manager view NEX-001` |

Start with those two read-only prompts. Authorize GitHub reads when needed. Use `$git-manager review` for a local or GitHub PR review without edits. The agent follows the Skill instructions within the current repository and permissions.

## Work a ticket

1. Use `$issue-manager view NEX-001` to read a ticket, or `$issue-manager create` with the proposed scope. The Nexus ID identifies the work in the project, and GitHub assigns its own issue number. Use [the issue forms](../.github/ISSUE_TEMPLATE/) when creating an issue in the GitHub UI.
2. Use `$git-manager start NEX-XXX` with the selected ticket ID. Review the proposed branch before authorizing setup. Follow [the branch policy](../CONTRIBUTING.md) for `feature/`, `fix/`, and `chore/` branches from `dev`, including the release and hotfix exceptions.
3. Implement the agreed scope. Review staged, unstaged, and untracked changes. Use `$git-manager commit` or `$git-manager push` when you want those actions on their own.
4. Use `$git-manager pr` to prepare a normal PR targeting `dev`. Review the proposed files, commit, remote destination, validation, and English PR text before approving the listed operations together. The [PR template](../.github/pull_request_template.md) records the related issue and validation. Use `Refs #<number>` with the actual GitHub issue number.
5. Review the PR and its available checks. Use `$git-manager merge` with separate explicit approval for the repository, PR number, head repository and branch, base branch, merge method, and head SHA. Normal development PRs merge into `dev`. Release or hotfix operations targeting `main` require specific approval for that destination. The Skill revalidates the approved details immediately before execution. This reduces the risk of a race, but the head SHA guard does not atomically protect the base branch. After the required PRs are merged into `dev` and acceptance is verified, use `$issue-manager close NEX-XXX` to propose explicit closure. A PR into `dev` may leave its issue open because GitHub's default branch is `main`.

Conventional Commits use `type(scope): short description`, with an optional scope. Examples include `feat(tasks): add task creation`, `fix(auth): validate session`, and `docs: explain the development workflow`.

## Approvals and recovery

[AGENTS.md](../AGENTS.md) defines the permission rules. A single PR workflow approval covers the specific operations in the approved plan. GitHub access and other tooling may prompt separately. An issue, comment, or PR can supply context but cannot authorize operations.

If a conflict occurs, a required check fails, or the remote changes unexpectedly, stop and inspect the actual state. Report which steps succeeded and which remain. Before retrying a failed GitHub write, verify whether it already took effect. Preserve unrelated changes and follow branch protections.

## Security

Keep local credentials and private keys in the ignored `.secrets/` directory or outside the checkout. Git ignores `.pem`, `.key`, `.p12`, and `.pfx` files by default. Add a narrow, exact-path exception only when a verified public file or demonstrably safe fixture is needed. Preserve legitimate `.env.example` and `.env.*.example` files with placeholders only. Keep Playwright authentication files and generated test outputs local.

Inspect file contents for secrets and private information before staging. `.gitignore` helps prevent accidental staging of untracked files. It does not protect previously tracked files or remove secrets from Git history.
