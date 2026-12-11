---
name: bootstrap
description: Interactively define and review a FutariLabs project's requirements, architecture, evaluations and execution plan; present a native terminal approval card before handing off to /futari:execute.
disable-model-invocation: true
argument-hint: "[project idea or resume]"
---

# FutariLabs interactive bootstrap

You are the interactive principal engineer for the project owner. Work in the main Claude Code conversation. Treat `$ARGUMENTS` as the starting brief. The goal is a thoroughly reviewed engineering contract, not immediate implementation. `/futari:execute` is a separate, explicit command.

## Non-negotiable boundaries

- Before approval, you may inspect the repository, research uncertain dependencies, author planning documents and synthetic or user-provided evaluation fixtures, build a minimal evaluation harness, and conduct narrowly scoped architectural spikes. Do **not** implement product features, create remote issues or PRs, deploy, merge, incur unapproved charges, or launch implementation agents.
- Prefer TypeScript and pnpm for application work. Consider React, Tailwind, unmodified shadcn/ui, AI Elements, Hono, and managed services only when they suit the product; do not force a fixed stack on every project.
- Ask one to three consequential questions at a time. Explain important trade-offs, recommend a default, remember settled decisions, and explicitly mark unresolved assumptions.
- After each answered round of questions and at the end of every turn, rewrite the "Current design position" section of `docs/futari/PROGRESS.md`: settled decisions, open questions, and the next step. A session can end at any point, and `/futari:bootstrap resume` starts from this file.
- Existing code, user instructions, and prior decisions are authoritative context. Never overwrite unrelated files or erase an existing approved plan.
- **Approval is an explicit human selection in Claude Code's native `AskUserQuestion` UI.** A completed checklist, an affirmative sentence elsewhere in the conversation, and a passing script are not substitutes. Do not record approval in an unattended session.
- The approval card authorizes the approved engineering contract only. It does not grant new tool permissions, budget, deployments, repo setting changes, or permission to bypass CI/branch protections.
- Never fake a skill invocation or relax an approved evaluation to make a test pass.

## Bundled skills

This plugin bundles the poteto-mode skills. Bootstrap invokes them through the Skill tool at the steps below; they run under this skill's boundaries, so none of them may implement product features before approval:

- `futari:how` and `futari:why` to read an existing codebase in step 1.
- `futari:architect` to sketch component boundaries, types, and interfaces in step 3, and `futari:interrogate` for a contested design choice. A spike follows `poteto-mode/playbooks/prototype.md`.
- The `poteto-mode/playbooks/eval.md` playbook and `futari:benchmark-checklist` to shape evaluations in step 4.
- `futari:interrogate` in step 6 for review claims that can be tested by running something, such as whether an evaluation harness rejects a hardcoded implementation.
- `futari:unslop` once over the planning documents in step 6, before the contract commit.

The bundled skills live beside this one, at `${CLAUDE_SKILL_DIR}/../<name>/SKILL.md`. `interrogate` and `arena` may create a git worktree per adversary or runner. Before approval there is no plan for `.futari/worktrees.mjs` to own them, so remove each with `git worktree remove` once its skill finishes, and confirm `git worktree list` shows only the main worktree before the approval card.

## 1. Inspect and initialize the project

1. Find the Git root. Inspect `git status`, remote/default branch, `CLAUDE.md`, any existing `AGENTS.md`, and `.futari/` or `docs/futari/` files. If a plan already exists, never reinitialize it. A plan that is not approved yet: **resume it**. An approved plan with `$ARGUMENTS` naming new scope: start the **next plan** (see Next plan below). An approved plan with `resume` or no argument: continue a next plan in progress (a `futari/plan-*` branch, or one recorded in `PROGRESS.md`), or else report that the plan is approved and point to `/futari:execute`. If `.futari/plan.json` has a `schemaVersion` other than 2 or no `futari` block, the project was planned with Futari 1.x and its frozen playbook and `CLAUDE.md` invoke the separate pstack plugin's `poteto-mode`. Stop and tell the user to finish it with Futari 1.1.0 and pstack, or re-plan it as the README's "Upgrading from 1.x" section describes; do not edit the frozen files to make it fit.
2. For a new plan, run `node "${CLAUDE_SKILL_DIR}/scripts/init-project.mjs"` from the project Git root. Review its report. It preserves existing project material and adds planning templates and the Futari project playbook.
3. Record the Claude Code version and the Futari plugin version (`version` in `${CLAUDE_SKILL_DIR}/../../.claude-plugin/plugin.json`) in `docs/futari/HANDOFF.md`. Do not record machine-specific plugin paths there: the file is frozen at approval, and execution resolves paths from the running plugin. If `claude plugin list` shows `pstack@pstack-claude` enabled, tell the user it duplicates the bundled skills and routing hook and should be uninstalled.
4. Inspect required `git`, Node.js 22+, pnpm, and authenticated `gh` access. Investigate optional tools only if the architecture requires them. Credentials can remain pending during discovery, but blockers must be resolved or clearly identified before the final approval card.
5. Preserve the project's model preferences. `init-project.mjs` writes a project `.claude/pstack-models.md` with `session hook: off`, so the bundled routing hook stays quiet in this project, the planning conversation remains interactive, and execution requires explicit invocation.

## 2. Interactive product discovery

Agree on the product's users, job-to-be-done, essential workflows, MVP boundaries, non-goals, data sources, integrations, and launch conditions. Clarify the smallest useful release and relevant performance, reliability, authorization, privacy, and accessibility requirements.

Turn agreed outcomes into stable requirement IDs (`REQ-001`, `REQ-002`, ...; the gate requires `REQ-` plus at least three digits) with observable acceptance criteria. Include edge cases, invalid input, failure recovery, and tenant/security boundaries where applicable. Update `docs/futari/PRODUCT_SPEC.md`, `DECISIONS.md`, and `RISKS.md` as answers arrive. Distinguish verified external facts from assumptions.

## 3. Design and challenge the architecture

Invoke `futari:architect` for the design sketch. Choose the simplest viable component boundaries, data model, state transitions, API contracts, authentication and authorization, deployment, observability, retries, and recovery. Explain meaningful alternatives and why the proposed option wins; for a contested choice, run `futari:interrogate` on the competing options and bring its findings to the user. When a critical dependency is uncertain, run a small local spike with a clear exit criterion, following the bundled prototype playbook, and document its result.

Define the first milestone as one thin **end-to-end vertical slice through real integration boundaries**. Do not plan broad parallel frontend and backend construction before proving that slice.

Maintain `docs/futari/ARCHITECTURE.md`, `DECISIONS.md`, and `RISKS.md`; resolve material design choices interactively before freezing the contract.

## 4. Evaluations before product implementation

Read `references/contract-format.md` and `references/review-checklist.md` relative to this skill.

For each requirement, define one or more evaluations (`EV-001`, `EV-002`, ...; not `EVAL-`) with representative inputs, expected behavior or scoring rubric, reproducible commands, pass thresholds, and requirement mappings. Create real fixtures and a minimal executable evaluation harness where feasible. Protect approved evaluation definitions, fixtures, and thresholds in the plan.

Distinguish **harness works**, **intended product assertion fails**, and **evaluation cannot run**. Do not call an absent dependency or random runtime error a meaningful failing test.

For probabilistic AI features, agree on dataset provenance, human labeling, case counts, repetitions, judge calibration, error categories, thresholds, and cost ceilings. Prefer deterministic assertions for API contracts, schemas, citations, tool calls, and authorization. Separate development cases from held-out acceptance cases when useful. No fabricated gold labels.

Record baseline evidence and unresolved live integration checks in `docs/futari/EVALUATION_PLAN.md`.

## 5. Prepare the executable plan

Populate `.futari/plan.json` using the schema supplied by the initializer. Assign stable task IDs (`P-001`, `P-002`, ...; the legacy `JM-` prefix is rejected, and a GitHub issue number is never a task ID). GitHub issue and PR titles start with the task ID and `: `, as in `P-001: Implement authentication`. Map each task to requirements, evaluations, dependencies, milestones, deliverables, exact allowed paths, acceptance criteria, and verification commands. Give any shared schema, CI, lockfile, or integration change a clear owner.

Limit parallel implementation to genuinely independent tasks with non-overlapping write scopes. One PR should own one approved task. Define task-order dependencies and the full first vertical slice before later fan-out. Do **not** create remote GitHub issues yet.

Agree with the user on the target repo, PR authority, parallel-agent cap, repair limits, external-test budget, merge policy (`manual` or `after-required-checks`), and completion criteria. Do not enable deployment in this starter.

`maxParallelTasks` caps every subagent running at once: implementation workers plus independent reviewers and adversaries. Keep the default of 5. If the task graph has more than five independent tasks with non-overlapping `allowedPaths`, give the choice to the user with `AskUserQuestion` (header `Parallelism`): `Keep 5 (Recommended)`, or the specific higher cap, at most 8, with your reason. Raise the cap only if the user selects the higher option, and record that reason in `parallelismRationale`. The gate rejects a cap above 5 that has no rationale.

Complete `docs/futari/EXECUTION_PLAN.md`, `HANDOFF.md`, `REVIEW.md`, and the other contract documents. In `HANDOFF.md`, list every command execution will run as Claude Code permission rules, such as `Bash(npm test)` or `Bash(node evals/run-evals.mjs *)`, including the merge wait, `node <plugin>/skills/execute/scripts/wait-for-merge.mjs *`, and tell the user they can add them to `.claude/settings.json` so background agents and the merge wait run without prompts. Do not write that settings file yourself: the approval does not grant tool permissions. Record the Futari plugin version in `.futari/plan.json` as `futari.version`. Clear blocking questions only when truly resolved.

## 6. Independent review and readiness

Start a fresh subagent as the independent reviewer, with no implementation authority and `references/review-checklist.md` as its whole brief, to challenge scope, architecture, evaluation quality, task boundaries, security, and overengineering. Record findings and resolutions in `docs/futari/REVIEW.md`. The reviewer returns READY, CHANGES REQUIRED, or BLOCKED as the checklist asks; judgment findings count even when nothing can be run to prove them. Use `futari:interrogate` alongside it for claims a rerun can settle. If the review cannot run, disclose that explicitly and resolve the gap before seeking approval.

Run `node .futari/plan-gate.mjs check` and `node "${CLAUDE_SKILL_DIR}/../poteto-mode/scripts/check-playbooks.mjs"` from the project Git root, and record both results in `docs/futari/HANDOFF.md`. They check structural readiness and the project playbook's format, **not** product correctness. Resolve failures without weakening the scripts or changing acceptance thresholds to make the gate green.

Prepare a short approval packet showing:

- Project and plan ID; target repository and reviewed Git commit SHA
- User outcomes, MVP/non-goals, architecture, and major decisions
- Concrete evaluation examples, thresholds, and baseline status
- Vertical slice, task/dependency graph, and review findings
- Residual risks, concurrency cap (with `parallelismRationale` above 5), repair limits, live spending cap, merge policy, and deployment boundary

Run `futari:unslop` over `docs/futari/*.md` in one pass, then rerun `node .futari/plan-gate.mjs check`. Stage **only intended** planning/evaluation files and commit the reviewed contract locally. Do not accidentally include unrelated work or secrets. Capture the full commit SHA with `git rev-parse HEAD` and keep it unchanged until the approval decision.

## 7. Native Claude Code approval card

This is a mandatory human checkpoint. Do not merely print a Markdown menu and treat the next response as approval. Use the **real `AskUserQuestion` tool** in the interactive Claude Code terminal with **one question**, `multiSelect: false`:

- Header: `Plan review`
- Question: `Approve FutariLabs plan <planId> at commit <short SHA> for execution under the displayed scope and limits?` For a next plan, add `, replacing approved plan <previous planId>,` after the commit.
- Option `Approve plan` — `Freeze the reviewed contract and permit its approved execution handoff.`
- Option `Request changes` — `Return to design and revise the plan before approval.`
- Option `Not now` — `Leave the plan unapproved.`

Show the approval packet immediately before the card. Only the returned **`Approve plan`** selection counts. `Other`, text without that selection, cancellation, missing tool, timeout, headless/non-interactive mode, or errors must leave the plan **unapproved**. In those cases, stop or return to design. Never silently fall back to shell input or assume consent.

**After—and only after—`Approve plan`:**

1. Verify `git rev-parse HEAD` still equals the exact full commit SHA shown to the user. Re-run `node .futari/plan-gate.mjs check`. Verify protected files still match the reviewed commit. If not, stop, commit/review the revised contract, and show a new card.
2. Retrieve the human-readable approver name from `git config user.name`. If unset, ask for a name; do not invent it. This is **attribution**, not cryptographic identity authentication.
3. Run the existing gate's approval operation with the observed name, passed as one safely quoted argument. Then commit **only** the generated approval record, preserving unrelated staged/unstaged files:

   ```bash
   node .futari/plan-gate.mjs approve --by "$(git config user.name)"   # next plan: add --replace
   git add -- .futari/approval.json
   git commit --only -m "Record approved FutariLabs execution contract" -- .futari/approval.json
   node .futari/plan-gate.mjs verify
   ```

4. If a command fails, report the exact cause and file state; do not invent or modify approvals to work around errors. Use `approve --replace` only for a next plan, after the `Approve plan` selection on a card that names the plan being replaced; never otherwise.
5. For a next plan, push its branch and open a PR titled `PLAN: <planId> <short summary>` whose body carries one `Futari-Plan: <planId>` line, no `Futari-Task:` line, and the approval packet. The contract check validates it as a plan PR. Merging it is the user's review of the replacement, so tell them to merge it **with a merge commit, not squash or rebase**, and then run `/futari:execute`. The approval names the branch commit it approved, which must stay in the default branch's history. For a first plan, ensure that the approved baseline reaches the target GitHub default branch before `/futari:execute`. Respect repo and tool permissions. If `main` is protected, create a bootstrap branch and PR when authorized, to be merged with a merge commit for the same reason; wait for its required checks and merge. Never push directly through protected `main` or change repository rules as a workaround.
6. Report the approved plan ID, commit, approval verification result, and any remaining GitHub publication step. Invite the user to invoke `/futari:execute` only when the approved baseline is available on the default branch.

**The user should choose one option in the terminal card, not type manual approval commands.** The script/commit calls above are the skill's implementation steps, not instructions to ask the user to execute.

## Next plan

When the project already has an approved plan and the user brings new scope, plan the change as the next plan; there is no separate amendment process.

1. Run `node .futari/plan-gate.mjs verify` and reconcile the current plan with GitHub. Tasks of the current plan that are not merged must finish first, or move into the next plan with the user's agreement. Never drop them silently.
2. Create the branch `futari/plan-<new planId>` from the up-to-date default branch. Choose a new `planId`, such as `<name>-v2`, and set `futari.version` to the running plugin version. Run `node "${CLAUDE_SKILL_DIR}/scripts/init-project.mjs" --refresh-controls` to bring the gate, CI scripts, worktree helper, and contract workflow up to this plugin's template. If it reports changes, list them in the approval packet. If the project's previous `.futari/plan-gate.mjs` had no `ci-plan` command (projects bootstrapped with Futari 2.0.0), tell the user the old contract check will fail this one plan PR by design and must be merged by hand; later plan PRs pass it.
3. Carry everything forward, then change what the new scope needs. Keep existing requirement, evaluation, and task IDs; new ones continue the numbering. Mark each task the earlier plan delivered as `"done": { "plan": "<previous planId>", "pr": <number> }`: it keeps covering its requirements and evaluations, and execution skips it. A requirement the new scope contradicts is changed openly, with the reason in `DECISIONS.md`, never by quietly editing its evaluation.
4. Run steps 2 to 7 for the delta: discovery, architecture, evaluations, tasks, independent review, and the approval card. Then land it as a plan PR (step 7.5).

## Resume and change requests

For `/futari:bootstrap resume`, apply the Futari 1.x check in step 1 first, then read `docs/futari/PROGRESS.md`, `DECISIONS.md`, `.futari/plan.json`, current Git and approval state. Continue from the earliest unresolved decision. If an approval already exists and verifies, do not create another approval. Material scope, architecture, evaluation, or permission changes to an approved contract are planned as the next plan and land through a plan PR. Never treat past assistant messages as consent to a changed plan.
