// End-to-end contract lifecycle in scratch repositories: init, check, approve, verify,
// drift, and the PR-side ci-check that the generated workflow runs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIT = path.join(root, 'plugins/futari/skills/bootstrap/scripts/init-project.mjs');
const scratchRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'futari-lifecycle-'));
after(() => fs.rmSync(scratchRoot, { recursive: true, force: true }));

function repo(name) {
  const dir = path.join(scratchRoot, name);
  fs.mkdirSync(dir);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, '.cfg'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const run = (cmd, args, extraEnv = {}) => spawnSync(cmd, args, { cwd: dir, env: { ...env, ...extraEnv }, encoding: 'utf8' });
  const ok = (cmd, args, extraEnv) => {
    const r = run(cmd, args, extraEnv);
    assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stdout}${r.stderr}`);
    return r.stdout;
  };
  const git = (...args) => ok('git', args).trim();
  const gate = (...args) => run('node', ['.futari/plan-gate.mjs', ...args]);
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  const read = rel => fs.readFileSync(path.join(dir, rel), 'utf8');
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Lifecycle Test');
  git('config', 'user.email', 'lifecycle@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  return { dir, run, ok, git, gate, write, read };
}

const PLAN_ID = 'lifecycle-v1';
const REPOSITORY = 'futari-labs/lifecycle';

// A repository taken through bootstrap to a committed, ready, unapproved contract.
function readyRepo(name) {
  const r = repo(name);
  r.ok('node', [INIT]);
  for (const doc of fs.readdirSync(path.join(r.dir, 'docs/futari')).filter(n => n.endsWith('.md'))) {
    r.write(`docs/futari/${doc}`, `# ${doc}\n\nLifecycle fixture.\n`);
  }
  const template = JSON.parse(r.read('.futari/plan.json'));
  const plan = {
    ...template, planId: PLAN_ID, projectName: 'Lifecycle', repository: REPOSITORY,
    completionCondition: 'Fixture task merged with verified evidence', blockingQuestions: [],
    futari: { ...template.futari, version: '2.0.0', compatibilityVerified: true },
    requirements: [{ id: 'REQ-001', description: 'Greeting', acceptanceCriteria: ['Prints hello'] }],
    evaluations: [{ ...template.evaluations[0], description: 'Greeting eval', passRule: 'exit 0', command: 'node src/hello.mjs' }],
    tasks: [{ ...template.tasks[0], title: 'Greeting slice', acceptanceCriteria: ['Prints hello'], verificationCommands: ['node src/hello.mjs'] }],
  };
  r.write('.futari/plan.json', `${JSON.stringify(plan, null, 2)}\n`);
  r.git('add', '-A');
  r.git('commit', '-q', '-m', 'Reviewed Futari contract');
  return r;
}

function approvedRepo(name) {
  const r = readyRepo(name);
  const approve = r.gate('approve', '--by', 'Lifecycle Test');
  assert.equal(approve.status, 0, approve.stderr);
  r.git('add', '--', '.futari/approval.json');
  r.git('commit', '-q', '--only', '-m', 'Record approved FutariLabs execution contract', '--', '.futari/approval.json');
  return r;
}

test('init writes the contract files, the routing-off sheet, and the CLAUDE.md block, and is idempotent', () => {
  const r = repo('init');
  r.write('CLAUDE.md', '# Existing project notes\n');
  const out = r.ok('node', [INIT]);
  assert.match(out, /Initialized \d+ planning\/control files/);
  for (const doc of ['PRODUCT_SPEC', 'ARCHITECTURE', 'RISKS', 'DECISIONS', 'EVALUATION_PLAN', 'EXECUTION_PLAN', 'REVIEW', 'PROGRESS', 'HANDOFF']) {
    assert.ok(fs.existsSync(path.join(r.dir, `docs/futari/${doc}.md`)), `${doc}.md`);
  }
  assert.ok(!fs.existsSync(path.join(r.dir, 'docs/futari/PSTACK_HANDOFF.md')));
  for (const file of ['.futari/plan-gate.mjs', '.futari/ci-check.mjs', '.futari/worktrees.mjs', '.agents/playbooks/futari-approved-plan.md', '.github/workflows/futari-contract.yml']) {
    assert.ok(fs.existsSync(path.join(r.dir, file)), file);
  }
  const claude = r.read('CLAUDE.md');
  assert.ok(claude.startsWith('# Existing project notes\n'), 'existing CLAUDE.md content kept');
  assert.ok(claude.includes('futari:poteto-mode') && !claude.includes('pstack skill'));
  assert.match(r.read('.claude/pstack-models.md'), /^session hook: off$/m);
  const plan = JSON.parse(r.read('.futari/plan.json'));
  assert.equal(plan.schemaVersion, 2);
  assert.equal(plan.futari.plugin, 'futari@futarilabs');
  assert.ok(plan.protectedFiles.includes('docs/futari/HANDOFF.md'));
  const playbook = r.read('.agents/playbooks/futari-approved-plan.md');
  assert.ok(!/installed pstack|pstack:poteto-mode/.test(playbook), 'playbook no longer points at an installed pstack');

  const before = r.read('CLAUDE.md');
  assert.match(r.ok('node', [INIT]), /Existing Futari plan found\. No files changed\./);
  assert.equal(r.read('CLAUDE.md'), before, 'second run leaves CLAUDE.md alone');
});

test('init refuses to overwrite a differing project file and changes nothing', () => {
  const r = repo('conflict');
  r.write('docs/futari/RISKS.md', '# My own risks\n');
  const result = r.run('node', [INIT]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Existing file needs review before initialization: docs\/futari\/RISKS\.md/);
  assert.ok(!fs.existsSync(path.join(r.dir, '.futari')), 'nothing written');
  assert.equal(r.read('docs/futari/RISKS.md'), '# My own risks\n');
});

test('a fresh draft fails check and reports draft status', () => {
  const r = repo('draft');
  r.ok('node', [INIT]);
  const check = r.gate('check');
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /planId: supply a concrete, non-placeholder value/);
  assert.equal(JSON.parse(r.gate('status').stdout).state, 'draft');
});

test('approve requires committed protected files, then verify passes and drift is caught', () => {
  const r = readyRepo('approve');
  assert.equal(r.gate('check').status, 0);
  assert.equal(JSON.parse(r.gate('status').stdout).state, 'ready-for-approval');

  r.write('docs/futari/RISKS.md', '# RISKS.md\n\nEdited after review.\n');
  const early = r.gate('approve', '--by', 'Lifecycle Test');
  assert.notEqual(early.status, 0);
  assert.match(early.stderr, /Commit the reviewed protected file before approval: docs\/futari\/RISKS\.md/);
  assert.ok(!fs.existsSync(path.join(r.dir, '.futari/approval.json')));
  r.git('checkout', '--', 'docs/futari/RISKS.md');

  assert.equal(r.gate('approve', '--by', 'Lifecycle Test').status, 0);
  r.git('add', '--', '.futari/approval.json');
  r.git('commit', '-q', '--only', '-m', 'Record approval', '--', '.futari/approval.json');
  const verify = r.gate('verify');
  assert.equal(verify.status, 0, verify.stderr);
  assert.match(verify.stdout, /PASS lifecycle-v1: approved snapshot/);
  assert.equal(JSON.parse(r.gate('status').stdout).state, 'approved');

  const again = r.gate('approve', '--by', 'Lifecycle Test');
  assert.notEqual(again.status, 0);
  assert.match(again.stderr, /Approval already exists/);

  r.write('docs/futari/ARCHITECTURE.md', '# ARCHITECTURE.md\n\nSilently changed.\n');
  const drift = r.gate('verify');
  assert.notEqual(drift.status, 0);
  assert.match(drift.stderr, /Approved plan drift: docs\/futari\/ARCHITECTURE\.md/);
  assert.equal(JSON.parse(r.gate('status').stdout).state, 'drifted');
});

test('the gate rejects a 1.x plan that still carries a pstack block', () => {
  const r = readyRepo('legacy');
  const plan = JSON.parse(r.read('.futari/plan.json'));
  const { futari, ...rest } = plan;
  r.write('.futari/plan.json', JSON.stringify({ ...rest, schemaVersion: 1, pstack: { ...futari, plugin: 'pstack@pstack-claude' } }));
  const check = r.gate('check');
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /plan\.schemaVersion must be 2/);
});

// The PR-side check, run the way .github/workflows/futari-contract.yml runs it.
function prCheck(r, { base, title, body }) {
  const head = r.git('rev-parse', 'HEAD');
  const event = path.join(r.dir, '..', `${path.basename(r.dir)}-event.json`);
  fs.writeFileSync(event, JSON.stringify({
    repository: { full_name: REPOSITORY },
    pull_request: { title, body, base: { sha: base, repo: { full_name: REPOSITORY } }, head: { sha: head } },
  }));
  const baseGate = path.join(r.dir, '..', `${path.basename(r.dir)}-base-gate.mjs`);
  const baseCi = path.join(r.dir, '..', `${path.basename(r.dir)}-base-ci.mjs`);
  fs.writeFileSync(baseGate, execFileSync('git', ['show', `${base}:.futari/plan-gate.mjs`], { cwd: r.dir }));
  fs.writeFileSync(baseCi, execFileSync('git', ['show', `${base}:.futari/ci-check.mjs`], { cwd: r.dir }));
  return r.run('node', [baseCi], { BASE_SHA: base, GITHUB_EVENT_PATH: event, FUTARI_GATE_PATH: baseGate });
}

const BODY = 'Closes #1\n\nFutari-Plan: lifecycle-v1\nFutari-Task: P-001\n\nRequirements: REQ-001\nEvaluations: EV-001\n';

// Task branch with a code commit (the tested revision) and an evidence-only commit.
function taskBranch(r, { verdict = 'VERIFIED', codePath = 'src/hello.mjs' } = {}) {
  const base = r.git('rev-parse', 'HEAD');
  r.git('checkout', '-q', '-b', 'futari/P-001');
  r.write(codePath, "console.log('hello');\n");
  r.git('add', '-A');
  r.git('commit', '-q', '-m', 'P-001: Greeting slice');
  const tested = r.git('rev-parse', 'HEAD');
  r.write('.futari/evidence/P-001.md', `Futari-Plan: lifecycle-v1\nFutari-Task: P-001\nTested-Commit: ${tested}\nVerdict: ${verdict}\n\nREQ-001 via EV-001: node src/hello.mjs exited 0.\n`);
  r.git('add', '-A');
  r.git('commit', '-q', '-m', 'P-001: evidence');
  return base;
}

test('ci-check passes a scoped task PR with fresh evidence', () => {
  const r = approvedRepo('ci-pass');
  const base = taskBranch(r);
  const result = prCheck(r, { base, title: 'P-001: Greeting slice', body: BODY });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS lifecycle-v1\/P-001/);
});

test('ci-check rejects a PR title without the task prefix', () => {
  const r = approvedRepo('ci-title');
  const base = taskBranch(r);
  const result = prCheck(r, { base, title: 'Greeting slice', body: BODY });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PR title must start with "P-001: "/);
});

test('ci-check rejects changes outside the task allowedPaths', () => {
  const r = approvedRepo('ci-scope');
  const base = taskBranch(r, { codePath: 'lib/hello.mjs' });
  const result = prCheck(r, { base, title: 'P-001: Greeting slice', body: BODY });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Changes outside P-001\.allowedPaths: lib\/hello\.mjs/);
});

test('ci-check rejects a PR that edits a protected contract file', () => {
  const r = approvedRepo('ci-protected');
  const base = taskBranch(r);
  r.write('docs/futari/RISKS.md', '# RISKS.md\n\nQuietly relaxed.\n');
  r.git('commit', '-q', '-am', 'P-001: tweak risks');
  const result = prCheck(r, { base, title: 'P-001: Greeting slice', body: BODY });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Contract change requires human review and a new baseline: docs\/futari\/RISKS\.md/);
});

test('ci-check rejects evidence that is stale or not VERIFIED, and missing traceability', () => {
  const stale = approvedRepo('ci-stale');
  const staleBase = taskBranch(stale);
  stale.write('src/hello.mjs', "console.log('hello, world');\n");
  stale.git('commit', '-q', '-am', 'P-001: change after test');
  const s = prCheck(stale, { base: staleBase, title: 'P-001: Greeting slice', body: BODY });
  assert.notEqual(s.status, 0);
  assert.match(s.stderr, /Evidence is stale; files differ from Tested-Commit: src\/hello\.mjs/);

  const unverified = approvedRepo('ci-verdict');
  const uBase = taskBranch(unverified, { verdict: 'NOT_VERIFIED' });
  const u = prCheck(unverified, { base: uBase, title: 'P-001: Greeting slice', body: BODY });
  assert.notEqual(u.status, 0);
  assert.match(u.stderr, /Evidence verdict must be VERIFIED/);

  const untraced = approvedRepo('ci-trace');
  const tBase = taskBranch(untraced);
  const t = prCheck(untraced, { base: tBase, title: 'P-001: Greeting slice', body: BODY.replace('Evaluations: EV-001\n', '') });
  assert.notEqual(t.status, 0);
  assert.match(t.stderr, /PR body is missing approved traceability ID EV-001/);
});

test('ci-check refuses a base without a valid approval', () => {
  const r = readyRepo('ci-unapproved');
  const base = taskBranch(r);
  const result = prCheck(r, { base, title: 'P-001: Greeting slice', body: BODY });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Plan gate rejected the PR/);
});

test('the gate, ci-check, and worktree helper still run when invoked through a symlinked path', () => {
  const r = approvedRepo('symlink');
  const link = path.join(scratchRoot, 'linked-futari');
  fs.symlinkSync(path.join(r.dir, '.futari'), link);
  const via = (script, args = [], env = {}) => r.run('node', [path.join(link, script), ...args], env);
  const verify = via('plan-gate.mjs', ['verify']);
  assert.equal(verify.status, 0, verify.stderr);
  assert.match(verify.stdout, /PASS lifecycle-v1/);
  const ci = via('ci-check.mjs', [], { BASE_SHA: '' });
  assert.equal(ci.status, 1, 'ci-check must fail closed, not exit 0 unchecked');
  assert.match(ci.stderr, /BASE_SHA must be a full trusted base commit SHA/);
  const sweep = via('worktrees.mjs', ['sweep']);
  assert.ok(sweep.stdout.trim() || sweep.stderr.trim(), 'worktrees.mjs produced no output: main() did not run');
});
