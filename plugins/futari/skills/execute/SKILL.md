---
name: execute
description: Execute or resume an approved FutariLabs engineering contract through the bundled poteto-mode skills and the project playbook, with task traceability, frozen acceptance criteria, and verification evidence.
disable-model-invocation: true
argument-hint: "[resume or task ID]"
---

# Execute the approved FutariLabs contract

The user has explicitly invoked this execution command. Treat `$ARGUMENTS` as a scope hint within the approved contract, never as permission to enlarge it. Work in the main conversation and delegate independent work through the bundled poteto-mode workflows. They live beside this skill, at `${CLAUDE_SKILL_DIR}/../<name>/SKILL.md`.

## Entry gate

1. Locate the Git root. Read `CLAUDE.md`, relevant `AGENTS.md`, `.futari/plan.json`, `.futari/approval.json`, all approved `docs/futari/` documents, and `.agents/playbooks/futari-approved-plan.md`. If `.futari/plan.json` has a `schemaVersion` other than 2 or no `futari` block, the project was planned with Futari 1.x and its frozen playbook and `CLAUDE.md` invoke the separate pstack plugin's `poteto-mode`. Stop and tell the user to finish it with Futari 1.1.0 and pstack, or re-plan it as the README's "Upgrading from 1.x" section describes; do not edit the frozen files to make it fit.
2. Run `node .futari/plan-gate.mjs verify`. If approval is absent, invalid, or stale, report the precise failure and return to a concrete design/change review. Do not run `approve`, edit hashes, weaken the checker, or reconstruct approval from an assistant's memory.
3. Confirm the approval record is committed, the observed GitHub remote matches the contract, and the default branch contains that approved baseline. Inspect branch/worktree state, open and closed matching issues, PRs, required checks, and `docs/futari/PROGRESS.md` before mutation. Preserve unrelated user changes and other live workers. Run `node .futari/worktrees.mjs sweep` before starting workers, and resume an interrupted task with `acquire`, which recovers its existing worktree.
4. Read the running Futari plugin version from `${CLAUDE_SKILL_DIR}/../../.claude-plugin/plugin.json` and compare it with `futari.version` in `.futari/plan.json`. A different major version stops execution: do a read-only compatibility review and propose a reviewed plan amendment, never a silent upgrade mid-run. A minor or patch difference is recorded in `docs/futari/PROGRESS.md` and execution continues. If `claude plugin list` shows `pstack@pstack-claude` enabled as well, tell the user: it duplicates these skills and the routing hook, and should be disabled.
5. Confirm `gh` authentication, selected models, required tooling, live-test credentials/budgets, and branch rules match the contract. Do not print secret values. A missing tool may be repaired within approved scope; permission failures, missing required reviewers, or unapproved external charges remain blockers. If a new repository needs its first CI run before a required check can be selected, create the first authorized task PR but hold merging until the human has established the agreed rules. Do not change those settings yourself.

## Invoke the real workflow

Invoke the bundled `futari:poteto-mode` skill through Claude's Skill tool with this task, substituting the approved identifiers:

> Execute or resume plan `<planId>` using `.agents/playbooks/futari-approved-plan.md`. The human-approved framing, architecture, eval criteria, task graph, and operational permissions are in `.futari/plan.json`, `.futari/approval.json`, and `docs/futari/`. Verify their digest, load the repository playbook, and copy its steps into the task list before any implementation. Follow the existing task IDs and dependencies. Begin with the approved vertical slice and progress through the agreed completion condition. Carry the exact plan, task, evaluation, scope, and permission references into every worker brief and PR. Use the bundled poteto-mode skills for execution and review. Do not redesign or weaken the contract without a reviewed amendment.

Show the actual loaded skill/playbook and plan digest once, then proceed. Reading a file or announcing that poteto-mode is active is not proof that a skill was invoked.

## Continue within the contract

- Treat the repository playbook as the run's outer process. If poteto-mode uses `figure-it-out`, its framing and settled design are supplied by the approved artifacts. Its remaining work is scoped execution and verification.
- A task with a `done` record was delivered by an earlier plan. Treat it as a merged dependency, and never reopen it or open a PR for it.
- Before each task, verify the frozen contract and current dependency state. Reuse issues carrying the exact `Futari-Plan:` and `Futari-Task:` markers. Do not create duplicate issues on resume. Do not infer issue numbers from task IDs.
- Build and independently review one thin vertical slice before increasing parallelism. Any stop or repair limit in the approved contract applies. Continue routine repair without asking again when the existing authority covers it.
- `maxParallelTasks` caps every subagent running at once, counting implementation workers and reviewers or adversaries. It is a ceiling, not a target. If more eligible work waits than the cap allows, tell the user. Never raise the cap yourself: a cap from 6 to 8 is the user's choice, recorded with `parallelismRationale` in a reviewed plan amendment.
- `.futari/worktrees.mjs` owns the worktree lifecycle; only you, the coordinator, run it. Create every worker, reviewer, and adversary worktree with `acquire`. Release each one with `release --lease <lease from the latest acquire>` as soon as its PR is merged or pushed and merge-ready, or its verdict is committed in the evidence file. Use `acquire --adopt` only when the user confirms the session holding a worktree has ended. The helper removes it in that call only when every safety check passes. Never remove a worktree it retained by any other means.
- Issue and PR titles start with the task ID, as in `P-001: Implement authentication`. GitHub issue numbers are not task IDs.
- Give each worker the full task brief from `docs/futari/templates/task-brief.md`, with `${CLAUDE_SKILL_DIR}/../poteto-mode/worker.md`, resolved to an absolute path, on its first line. Parent context is not assumed to propagate. Separate implementation and independent review ownership.
- Run commands in a worktree with `git -C <worktree>` or absolute paths, never by moving the session's shell into it: a shell left there blocks the worktree's removal (`process-cwd`), and `cd <worktree> && …` commands match no simple permission rule.
- Dispatch workers, reviewers, and adversaries as foreground subagents; to run several at once, start them in one message. A background agent cannot show a permission prompt, so any command not already allowed fails inside it and the task stalls. Use background dispatch only for a task whose commands (its `verificationCommands`, `git`, `gh`, and `node .futari/...`) the user has already allowed, as listed in `docs/futari/HANDOFF.md`. If an agent reports a refused command, rerun its work in the foreground rather than marking the task blocked.
- Use the approved eval definitions, fixtures, thresholds, and commands. Record actual outputs/links and code revision. A missing live dependency or an inconclusive result does not pass.
- Each PR uses `docs/futari/templates/pr-body.md`, one task ID, the plan ID, requirement/eval references, and `.futari/evidence/<TASK>.md`. Preserve its exact marker fields, including `Tested-Commit:` and `Verdict:`. Commit code before checks, then add an evidence-only commit. Only that task's evidence and PROGRESS.md may differ since the tested revision; rerun checks when any other inputs change.
- Branch pushes, PR creation, merging, deployments, external charges, and repository settings obey the approved permissions. `mergePolicy: manual` never merges: once every eligible task is merged or waiting at a verified merge-ready PR, wait in this session for the human to merge, as described under Waiting for merges. `after-required-checks` permits merging only after required CI and independent review pass on the actual merge candidate. Do not enable admin bypass, disable required checks, or change branch protection.
- Update `PROGRESS.md` with task-to-issue-to-PR mappings, statuses, tested revisions, blockers, and the next eligible task. Use PR/CI/Git evidence as the authority when the ledger is stale.
- For a material contradiction, new scope, eval weakening, protected-file change, or a missing permission, write a concise change request with impact and recommendation, and tell the user that new scope becomes the next plan through `/futari:bootstrap <what to add>`; continue only unrelated approved work. Never regenerate the approval to get through CI.

## Waiting for merges

When nothing can proceed until the human merges, do not end the run. List the PRs to merge with their links and what each unblocks. Then start one background command, with the Bash tool's `run_in_background`, that exits as soon as any of them leaves the open state:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/wait-for-merge.mjs" <PR numbers>
```

It is one `node` command, so it matches the permission rules `HANDOFF.md` lists, and it needs no shell loop. If the session refuses it, say which permission it needs and pause with a resume point rather than looping in the foreground.

If it exits 3 ("still open"), the PRs are simply not merged yet: start it again straight away. It stops itself before Claude Code's two-hour cap on background commands, so restarting it is how a wait lasts overnight. Keep restarting until a PR leaves the open state or the user ends the wait; a long wait is never by itself a reason to pause. If it exits because `gh` failed, check the PR number and `gh auth status`, then start the wait again. When it reports a PR that is no longer open, re-run `node .futari/plan-gate.mjs verify`, fetch, reconcile issues, PRs, and worktrees, release finished worktrees, and continue with newly eligible tasks. When no task remains, go to the completion check. A PR closed without merging is a blocker to report, not a merge. Repeat until the completion condition is met. If the session ends while waiting, a later `/futari:execute` resumes from GitHub state.

The PR that finishes the last remaining task records in `docs/futari/PROGRESS.md` that the plan is complete once it merges, with the completion check that will confirm it. The default branch then carries the final ledger without a commit outside a task PR.

## Completion and resumption

Do not stop just because an agent says it finished. Reconcile the approved requirement list with shipped/merge-ready changes, required evals, live integration evidence, independent review, and the agreed merge/deployment boundary. Report each task as verified, not verified, blocked, or inconclusive with evidence and next action.

Before every final report, including a pause, run `node .futari/worktrees.mjs sweep`, then the bundled `${CLAUDE_SKILL_DIR}/../poteto-mode/scripts/worktree-audit.mjs` as a read-only cross-check. Report the worktrees removed and each retained worktree with its reason code.

Report completion only when the contract's completion condition is met. Then tell the user that more work starts with `/futari:bootstrap <what to add next>`, which plans it as the next plan. If a `PLAN:` PR for a newer plan is open, the current plan stays in force until that PR merges; the next `/futari:execute` then runs the new plan. Stop before completion only for a blocker such as unavailable credentials, a closed PR, or a missing permission, or when the user ends the wait. State the exact remaining human action and preserve a resume point. A fresh session resumes with `/futari:execute`; re-run the entry gate and reconcile existing work before creating anything.
