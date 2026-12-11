# Futari Labs Engineering

Reusable interactive engineering planning and approved execution workflows for [futari-labs/engineering](https://github.com/futari-labs/engineering).

| Claude Code command | What it does |
| --- | --- |
| `/futari:bootstrap` | Interactive product discovery, architecture, executable evaluations, independent review, task design, and a **native terminal approval card**. |
| `/futari:execute` | Verifies the approved contract and runs eligible work through the bundled poteto-mode skills and the project playbook. |

The plugin also bundles the poteto-mode skills, playbooks, and agents, forked from [pstack](https://github.com/michael-denyer/pstack-claude) for Claude Code. Bootstrap and execute invoke them; see [Bundled skills](#bundled-skills).

## Install once per developer

Requirements: Claude Code, Git, Node.js **22+**, and a supported Claude account/provider. GitHub CLI (`gh`) and pnpm are required for the planned workflows where used. Authenticate GitHub before executing issues and PRs (`gh auth login`).

Run in your normal terminal:

```bash
claude plugin marketplace add futari-labs/engineering
claude plugin install futari@futarilabs
claude plugin list
```

If the marketplace is already registered, skip its registration. If `pstack@pstack-claude` is installed, uninstall it (`claude plugin uninstall pstack@pstack-claude`): Futari bundles the same skills, and keeping both runs two routing hooks and lists every skill twice. Expected plugin identity:

```text
futari@futarilabs
```

### Upgrading from 1.x

Futari 2.0 bundles the skills it used to take from pstack, and your `pstack-models.md` sheet keeps working unchanged.

A project bootstrapped by 1.x is not migrated. Its frozen playbook and `CLAUDE.md` invoke the separate pstack plugin's `poteto-mode`, and its plan has `schemaVersion: 1`. `/futari:bootstrap` and `/futari:execute` in 2.0 detect this and stop. Either:

- **Finish it on 1.x.** Pin the marketplace to the `v1.1.0` tag and keep pstack installed until the project is done:

  ```bash
  claude plugin marketplace remove futarilabs
  claude plugin marketplace add futari-labs/engineering#v1.1.0
  claude plugin marketplace add michael-denyer/pstack-claude
  claude plugin install futari@futarilabs
  ```

  Switch back with `claude plugin marketplace remove futarilabs` and `claude plugin marketplace add futari-labs/engineering`.
- **Re-plan it on 2.0.** Move the 1.x Futari files out of the repository: `.futari/`, `.agents/playbooks/futari-approved-plan.md`, `docs/futari/`, `.github/workflows/futari-contract.yml`, and the block between `<!-- FUTARI_BOOTSTRAP_BEGIN -->` and `<!-- FUTARI_BOOTSTRAP_END -->` in `CLAUDE.md`. Then run `/futari:bootstrap` and carry over the decisions you want to keep. The new plan needs its own approval.

### Upgrading from 2.0

Nothing to do for plans in progress: 2.1 records the minor version difference and continues. The first next plan in a project bootstrapped with 2.0.0 also refreshes the project's contract checker. That project's old check fails that one `PLAN:` PR by design, so merge it by hand; later plan PRs pass.

## Start a product repository

```bash
mkdir my-new-project
cd my-new-project
git init -b main
claude
```

Inside Claude Code:

```text
/futari:bootstrap
```

Tell Claude what to build. Futari asks focused questions, captures requirements and measurable acceptance criteria, designs and reviews the architecture, prepares evaluations and a real first vertical slice, then builds an approved task graph.

For existing work:

```text
/futari:bootstrap resume
```

The planning artifacts are stored in each product repository, principally `docs/futari/`, `.futari/plan.json`, `.agents/playbooks/futari-approved-plan.md`, and evaluation files. A per-project `CLAUDE.md` explains the contract. A project `.claude/pstack-models.md` sheet with `session hook: off` keeps the bundled routing hook quiet during interactive discovery.

## Build the next feature

When a plan is finished, or you want to change it, run `/futari:bootstrap` again with what to add, for example `/futari:bootstrap add a --version flag`. Bootstrap plans it as the next plan on a branch. It carries the earlier requirements and evaluations forward, marks finished tasks done, asks the same kind of questions, and shows the approval card for the replacement. It then opens a PR titled `PLAN: <planId>`. The contract check accepts it only if the new contract was approved on that branch and the checker itself is unchanged. Merge it with a merge commit, not squash or rebase, because the approval names the branch commit it approved. Then run `/futari:execute`.

## Approve in the terminal — no manual approval commands

After the design documents and evaluations have been reviewed and the proposed contract committed locally, Futari runs its readiness checks and shows a concise summary of:

- The exact reviewed commit SHA and plan ID
- Product scope, architecture, and acceptance criteria
- Evaluation examples, thresholds, and baseline state
- The first end-to-end vertical slice and task dependencies
- Risk, parallelism, merge policy, and external spending limits

It then uses Claude Code's **native `AskUserQuestion` interface** to ask:

- **Approve plan** — record the reviewed contract and permit the approved execution handoff
- **Request changes** — continue design; approve only after another reviewed commit
- **Not now** — leave the plan unapproved

Only an explicit **Approve plan** selection authorizes the skill to run the existing `.futari/plan-gate.mjs approve` operation, commit **only** `.futari/approval.json`, and verify the snapshot. A missing card, error, timeout, non-interactive run, or any other answer **cannot** approve the plan.

The card records a decision; it is not cryptographic identity verification. Claude Code still requires its normal permissions for tool actions. The approval does not authorize deployment, spending above budget, scope expansion, or bypassing required reviews and CI.

The approved baseline must be merged into the product repository's default branch before execution starts. For a protected branch, prepare a bootstrap PR and merge it through the normal checks and review policy. Do **not** bypass branch protection.

## Execute the approved plan

Inside the same product repository:

```text
/futari:execute
```

The skill verifies the frozen plan and the Futari version it was approved with, reconciles existing issues/PRs/worktrees, and invokes the bundled `futari:poteto-mode` skill with the repository-specific playbook. It begins with an integrated vertical slice before running independent tasks in parallel, at most 5 concurrent agents (workers and reviewers) by default, or up to 8 when the human chose more during bootstrap. Each task carries requirement, evaluation, scope, and verification identifiers into its issue, worker brief, PR, and evidence.

Workers and reviewers run as foreground subagents, so Claude Code can ask you before a command it has not been allowed. To let them run unattended in the background, add the permission rules that bootstrap lists in `docs/futari/HANDOFF.md` to the project's `.claude/settings.json`; Futari never writes that file itself.

With the default manual merge policy, execute never merges. When the next task needs a merge, it lists the merge-ready PRs and waits in the same session until you merge them, then carries on, through to the completion check. One `/futari:execute` runs the whole plan. Resume a later session with the same `/futari:execute` command. If you closed the session while it waited, it picks up from GitHub state. The executor must not regenerate approval or silently weaken the contract to make checks pass.

### Identifiers

Requirements are `REQ-001`, evaluations `EV-001`, and implementation tasks `P-001` (a prefix plus three or more digits). The plan gate rejects any other form, including legacy `JM-` task IDs. GitHub issue and PR titles start with the task ID, as in `P-001: Implement authentication`, and the generated contract CI rejects a PR whose title does not. A GitHub issue number is never a task ID.

### Worktree lifecycle

`/futari:execute` manages worktrees itself; there is no cleanup command to run. Every bootstrapped project gets `.futari/worktrees.mjs`, a frozen helper that is the only way Futari creates or removes a worktree:

- `acquire` creates a worker worktree on branch `futari/P-001`, or a detached reviewer or adversary worktree, under `.futari/worktrees/`. It writes an ownership record (plan, task, role, owner, branch, session, state) into the worktree's own Git admin directory, so the record goes away when the worktree does. On resume, `acquire` recovers the task's existing worktree instead of creating a duplicate.
- `release` marks a worktree done as soon as its PR is merged, its branch is pushed and merge-ready under manual merge, or its review verdict is committed, and removes it in the same call when it is safe. Each `acquire` returns a lease number; a `release` carrying an older lease is refused, so a late release cannot remove a worktree that was just acquired again.
- `sweep` runs before workers start and before every report or pause. It removes released worktrees, and active ones whose session has ended, then reports every worktree it kept with a reason code.

A session is identified by its Claude Code session ID together with its process ID and start time, so a second live process resuming the same session ID cannot take over a task. An acquire records its intent before creating the worktree, so a crash in between is recovered rather than leaving the task stuck.

Removal happens only when every check passes. The remote is queried before the repository-wide lock is taken, and the local checks run again under the lock immediately before a plain `git worktree remove`, which also requires that HEAD has not moved. The worktree must have a valid Futari ownership record for the current plan and task. It must not be the primary worktree, locked, in use (active record of a live session, a process working in it, or a Claude Code chat started in it), or carrying staged, modified, untracked, or valuable ignored files (anything that is not itself a build or cache directory, such as `.env`, even inside a tracked `build/`). Edits hidden by assume-unchanged, skip-worktree, or a stale fsmonitor also block removal. It must have no initialized submodules or nested repositories, and no commits that only it reaches (its HEAD, its HEAD reflog, or per-worktree refs). Its HEAD must be confirmed on the live remote branch or PR head ref with `git ls-remote`, not inferred from local remote-tracking refs. A task worktree must also contain its committed evidence file. The checks follow the bundled `worktree-cleanup` playbook; the bundled `worktree-audit.mjs` runs afterwards as a read-only cross-check, and its suggestions never authorize a deletion. If a worktree's directory has disappeared, its metadata is cleared only when its index holds nothing staged and its HEAD is on the live remote; a moved directory with staged work is reported as `missing` so `git worktree repair` still works. The helper never uses `--force`, `rm -rf`, stash, branch deletion, or `git worktree prune`.

## Bundled skills

Bootstrap and execute invoke these through the Skill tool; you should rarely need them yourself. They are hidden from the slash menu, which shows only `/futari:bootstrap`, `/futari:execute`, `/futari:poteto-help`, and `/futari:setup-pstack`. To use one anyway, ask for it by name, such as "use interrogate on this diff", and Claude invokes it:

- `poteto-mode` routes a task to one of its playbooks (feature, bug fix, refactoring, eval, prototype, shipping, worktree cleanup, and more) and runs the other skills as the steps need them. Execute hands the approved plan to it.
- Design and review: `architect`, `interrogate`, `thermos`, `arena`, `swarm`, `blast-radius`, `how`, `why`. Bootstrap uses `architect` for the design sketch and `interrogate` for the independent review.
- Code and prose quality: `tdd`, `deslop`, `no-comments`, `unslop`, `technical-writing`, the `principle-*` leaves, and the rest under `plugins/futari/skills/`.
- Agents: `futari:poteto-agent`, `futari:comment-sicko`, and the two thermo-nuclear review subagents.
- A SessionStart hook that injects the poteto-mode routing mandate into every session, off unless your model sheet says `session hook: on`. `/futari:setup-pstack` writes the sheet, which keeps its `pstack-models.md` name.

They are a hard fork of the pstack Claude Code port 0.9.145, with support for other runtimes removed and references moved to the `futari:` namespace. Skill names and content are otherwise unchanged. See [NOTICE.md](NOTICE.md) for attribution and licenses.

## Plugin layout

```text
.claude-plugin/marketplace.json
plugins/futari/.claude-plugin/plugin.json
plugins/futari/skills/bootstrap/          Futari: interactive planning and approval
plugins/futari/skills/execute/            Futari: approved execution
plugins/futari/skills/<bundled>/          poteto-mode and the other bundled skills
plugins/futari/agents/                    bundled subagent definitions
plugins/futari/hooks/                     SessionStart routing hook
plugins/futari/models.json                default model per role
plugins/futari/licenses/
tools/validate.mjs
tools/worktrees.test.mjs
tools/lifecycle.test.mjs
tools/template.mjs
.github/workflows/validate.yml
NOTICE.md
```

The bootstrap initializer copies the files stored in `repo-template.json` into the project and appends the Futari block to `CLAUDE.md`. To edit those files, run `node tools/template.mjs unpack <dir>`, edit them, then `node tools/template.mjs pack <dir>`. Projects bootstrapped by older versions are not migrated.

## Local validation

From this engineering repository:

```bash
node tools/validate.mjs
node --test tools/worktrees.test.mjs
node --test tools/lifecycle.test.mjs
find plugins/futari -name '*.mjs' -print0 | xargs -0 -n1 node --check
claude plugin validate ./plugins/futari
claude plugin validate .
```

To test against local source instead of installed plugin cache:

```bash
claude --plugin-dir ./plugins/futari
```

Try both **Request changes** (must not produce an approval file) and **Approve plan** (must record and verify only the reviewed contract). A passing structural CI workflow does not prove the terminal UI or the skill handoff works.

## Publish updates

This is plugin version **2.1.1**. After merging changes to the GitHub repository, existing users can run:

```bash
claude plugin marketplace update futarilabs
claude plugin update futari@futarilabs
```

Restart Claude Code if your running session still shows a cached skill.

This GitHub repository is a usable Claude Code marketplace as soon as it is accessible. Publishing through Anthropic's **official** plugin directory requires a separate submission at https://claude.ai/directory/manage.

## Security and limitations

The plan gate validates approved file digests and task references, not whether the resulting product is correct. Actual evaluation runs, independent reviews, branch checks, and source-of-truth CI evidence are still required. Use GitHub branch rules to prevent bypassing checks. Keep credentials out of committed fixtures and logs. The execution workflow respects the approved merge policy and does not deploy by default.

Worktree cleanup is deliberately conservative, so some worktrees are kept and reported rather than removed:

- Liveness is checked with process IDs on this machine. A worktree held by a session on another host, or by a runtime that sets no `CLAUDE_PID`, stays in use until the user confirms that session ended and the coordinator runs `acquire --adopt`.
- Worktrees with initialized submodules are always kept, because Git refuses to remove them without `--force`.
- An ignored build or cache directory (`node_modules/`, `dist/`, and so on) is treated as rebuildable as a whole, as in `worktree-audit.mjs`. A nested repository with local-only commits inside one would be deleted with it.
- The "chat started here" check covers Claude Code transcripts only. A pinned chat that runs in a Futari worktree without a live process, and was started elsewhere, is not detected.
- An acquire interrupted during checkout leaves its worktree locked; Futari reports it and never unlocks it.
- The helper needs `ps`, or `/proc` on Linux, to read process start times; without either, it changes nothing and exits.
- There is a millisecond window between the last local check and `git worktree remove`. Git's own refusal to remove modified or untracked trees covers part of that window, but not new ignored files.

## License

MIT; see [LICENSE](LICENSE). The bundled poteto-mode skills keep their upstream MIT notices; see [NOTICE.md](NOTICE.md).
