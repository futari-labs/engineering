// End-to-end contract lifecycle in scratch repositories: init, check, approve, verify,
// drift, and the PR-side ci-check that the generated workflow runs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIT = path.join(root, 'plugins/futari/skills/bootstrap/scripts/init-project.mjs');
const CHECK_PLAYBOOKS = path.join(root, 'plugins/futari/skills/poteto-mode/scripts/check-playbooks.mjs');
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

function readyPlan(template) {
  return {
    ...template, planId: PLAN_ID, projectName: 'Lifecycle', repository: REPOSITORY,
    completionCondition: 'Fixture task merged with verified evidence', blockingQuestions: [],
    futari: { version: '2.0.0' },
    requirements: [{ id: 'REQ-001', description: 'Greeting', acceptanceCriteria: ['Prints hello'] }],
    evaluations: [{ ...template.evaluations[0], description: 'Greeting eval', passRule: 'exit 0', command: 'node src/hello.mjs' }],
    tasks: [{ ...template.tasks[0], title: 'Greeting slice', acceptanceCriteria: ['Prints hello'], verificationCommands: ['node src/hello.mjs'] }],
  };
}

// A repository taken through bootstrap to a committed, ready, unapproved contract.
function readyRepo(name) {
  const r = repo(name);
  r.ok('node', [INIT]);
  for (const doc of fs.readdirSync(path.join(r.dir, 'docs/futari')).filter(n => n.endsWith('.md'))) {
    r.write(`docs/futari/${doc}`, `# ${doc}\n\nLifecycle fixture.\n`);
  }
  r.plan = readyPlan(JSON.parse(r.read('.futari/plan.json')));
  r.write('.futari/plan.json', `${JSON.stringify(r.plan, null, 2)}\n`);
  r.git('add', '-A');
  r.git('commit', '-q', '-m', 'Reviewed Futari contract');
  return r;
}

// The two steps /futari:bootstrap runs after the human selects "Approve plan".
function approve(r) {
  const result = r.gate('approve', '--by', 'Lifecycle Test');
  assert.equal(result.status, 0, result.stderr);
  r.git('add', '--', '.futari/approval.json');
  r.git('commit', '-q', '--only', '-m', 'Record approved FutariLabs execution contract', '--', '.futari/approval.json');
}

function approvedRepo(name) {
  const r = readyRepo(name);
  approve(r);
  return r;
}

test('init writes the contract files, the routing-off sheet, and the CLAUDE.md block, and is idempotent', () => {
  const r = repo('init');
  r.write('CLAUDE.md', '# Existing project notes\n');
  assert.match(r.ok('node', [INIT]), /Initialized \d+ planning\/control files/);
  for (const doc of ['PRODUCT_SPEC', 'ARCHITECTURE', 'RISKS', 'DECISIONS', 'EVALUATION_PLAN', 'EXECUTION_PLAN', 'REVIEW', 'PROGRESS', 'HANDOFF']) {
    assert.ok(fs.existsSync(path.join(r.dir, `docs/futari/${doc}.md`)), `${doc}.md`);
  }
  for (const file of ['.futari/plan-gate.mjs', '.futari/ci-check.mjs', '.futari/worktrees.mjs', '.agents/playbooks/futari-approved-plan.md', '.github/workflows/futari-contract.yml']) {
    assert.ok(fs.existsSync(path.join(r.dir, file)), file);
  }
  const claude = r.read('CLAUDE.md');
  assert.ok(claude.startsWith('# Existing project notes\n'), 'existing CLAUDE.md content kept');
  assert.ok(claude.includes('futari:poteto-mode'));
  assert.match(r.read('.claude/pstack-models.md'), /^session hook: off$/m);
  const plan = JSON.parse(r.read('.futari/plan.json'));
  assert.equal(plan.schemaVersion, 2);
  assert.deepEqual(Object.keys(plan.futari), ['version']);
  assert.ok(plan.protectedFiles.includes('docs/futari/HANDOFF.md'));
  const playbookCheck = r.run('node', [CHECK_PLAYBOOKS, '.'], { HOME: path.join(r.dir, '.cfg') });
  assert.equal(playbookCheck.status, 0, `project playbook fails the bundled checker: ${playbookCheck.stderr}`);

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

test('check enforces the plan rules', async t => {
  const r = readyRepo('rules');
  const task = r.plan.tasks[0];
  const cases = [
    ['the ready plan passes', {}, 'PASS'],
    ['the default parallel cap passes', { maxParallelTasks: 5 }, 'PASS'],
    ['a cap above 5 needs a rationale', { maxParallelTasks: 6 }, 'parallelismRationale'],
    ['a cap of 8 with a rationale passes', { maxParallelTasks: 8, parallelismRationale: 'Eight independent tasks with disjoint allowedPaths; the human chose 8' }, 'PASS'],
    ['a cap above 8 is rejected', { maxParallelTasks: 9, parallelismRationale: 'Too many' }, 'from 1 to 8'],
    ['P- task IDs pass', { tasks: [{ ...task, id: 'P-002' }], verticalSliceTaskIds: ['P-002'] }, 'PASS'],
    ['JM- task IDs are rejected', { tasks: [{ ...task, id: 'JM-001' }], verticalSliceTaskIds: ['JM-001'] }, 'tasks: JM-001 must use the P-001 form'],
    ['requirement IDs use REQ-', { requirements: [{ ...r.plan.requirements[0], id: 'R-1' }] }, 'requirements: R-1 must use the REQ-001 form'],
    ['evaluation IDs use EV-', { evaluations: [{ ...r.plan.evaluations[0], id: 'EVAL-001' }] }, 'evaluations: EVAL-001 must use the EV-001 form'],
    ['a 1.x plan is rejected', { schemaVersion: 1 }, 'plan.schemaVersion must be 2'],
    ['futari.version is required', { futari: {} }, 'futari.version must be the Futari plugin version'],
    ['futari.version is MAJOR.MINOR.PATCH', { futari: { version: '2.0' } }, 'futari.version must be the Futari plugin version'],
  ];
  for (const [name, extra, expected] of cases) {
    await t.test(name, () => {
      r.write('.futari/plan.json', JSON.stringify({ ...r.plan, ...extra }, null, 2));
      const result = r.gate('check');
      assert.equal(result.status === 0, expected === 'PASS', `${result.stdout}${result.stderr}`);
      assert.ok(`${result.stdout}${result.stderr}`.includes(expected), `expected "${expected}" in ${result.stdout}${result.stderr}`);
    });
  }
});

test('approve requires committed protected files, then verify passes and drift is caught', () => {
  const r = readyRepo('approve');
  assert.equal(JSON.parse(r.gate('status').stdout).state, 'ready-for-approval');

  r.write('docs/futari/RISKS.md', '# RISKS.md\n\nEdited after review.\n');
  const early = r.gate('approve', '--by', 'Lifecycle Test');
  assert.notEqual(early.status, 0);
  assert.match(early.stderr, /Commit the reviewed protected file before approval: docs\/futari\/RISKS\.md/);
  assert.ok(!fs.existsSync(path.join(r.dir, '.futari/approval.json')));
  r.git('checkout', '--', 'docs/futari/RISKS.md');

  approve(r);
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

// The PR-side check, run the way .github/workflows/futari-contract.yml runs it: the gate and
// ci-check come from the trusted base commit.
function prCheck(r, { base, title, body }) {
  const prefix = path.join(scratchRoot, path.basename(r.dir));
  const head = r.git('rev-parse', 'HEAD');
  fs.writeFileSync(`${prefix}-event.json`, JSON.stringify({
    repository: { full_name: REPOSITORY },
    pull_request: { title, body, base: { sha: base, repo: { full_name: REPOSITORY } }, head: { sha: head } },
  }));
  fs.writeFileSync(`${prefix}-base-gate.mjs`, execFileSync('git', ['show', `${base}:.futari/plan-gate.mjs`], { cwd: r.dir }));
  fs.writeFileSync(`${prefix}-base-ci.mjs`, execFileSync('git', ['show', `${base}:.futari/ci-check.mjs`], { cwd: r.dir }));
  return r.run('node', [`${prefix}-base-ci.mjs`], { BASE_SHA: base, GITHUB_EVENT_PATH: `${prefix}-event.json`, FUTARI_GATE_PATH: `${prefix}-base-gate.mjs` });
}

const TITLE = 'P-001: Greeting slice';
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
  const result = prCheck(r, { base: taskBranch(r), title: TITLE, body: BODY });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS lifecycle-v1\/P-001/);
});

test('ci-check rejects PRs that break the contract', async t => {
  const cases = [
    { name: 'a title without the task prefix', title: 'Greeting slice', expected: /PR title must start with "P-001: "/ },
    { name: 'a change outside allowedPaths', branch: { codePath: 'lib/hello.mjs' }, expected: /Changes outside P-001\.allowedPaths: lib\/hello\.mjs/ },
    {
      name: 'an edit to a protected contract file',
      mutate: r => { r.write('docs/futari/RISKS.md', '# RISKS.md\n\nQuietly relaxed.\n'); r.git('commit', '-q', '-am', 'P-001: tweak risks'); },
      expected: /Contract change requires human review and a new baseline: docs\/futari\/RISKS\.md/,
    },
    {
      name: 'code changed after the tested commit',
      mutate: r => { r.write('src/hello.mjs', "console.log('hello, world');\n"); r.git('commit', '-q', '-am', 'P-001: change after test'); },
      expected: /Evidence is stale; files differ from Tested-Commit: src\/hello\.mjs/,
    },
    { name: 'evidence that is not VERIFIED', branch: { verdict: 'NOT_VERIFIED' }, expected: /Evidence verdict must be VERIFIED/ },
    { name: 'a body missing a traceability ID', body: BODY.replace('Evaluations: EV-001\n', ''), expected: /PR body is missing approved traceability ID EV-001/ },
    { name: 'a base without an approval', approved: false, expected: /Missing or non-regular protected file in [0-9a-f]{40}: \.futari\/approval\.json/ },
  ];
  for (const c of cases) {
    await t.test(c.name, () => {
      const r = c.approved === false ? readyRepo(`ci-${cases.indexOf(c)}`) : approvedRepo(`ci-${cases.indexOf(c)}`);
      const base = taskBranch(r, c.branch);
      c.mutate?.(r);
      const result = prCheck(r, { base, title: c.title ?? TITLE, body: c.body ?? BODY });
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      assert.match(result.stderr, c.expected);
    });
  }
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

  // With --preserve-symlinks-main the module's own path is the link, which realpath cannot
  // confirm. The scripts must refuse rather than exit 0 having checked nothing.
  const linkedGate = path.join(scratchRoot, 'plan-gate.mjs');
  fs.symlinkSync(path.join(r.dir, '.futari/plan-gate.mjs'), linkedGate);
  const preserved = r.run('node', ['--preserve-symlinks-main', linkedGate, 'verify']);
  assert.equal(preserved.status, 1, `${preserved.stdout}${preserved.stderr}`);
  assert.match(preserved.stderr, /cannot confirm that .* is this script; nothing was checked/);
});

test('the routing hook is opt-in: it injects only when the effective sheet says session hook: on', async t => {
  const pluginRoot = path.join(root, 'plugins/futari');
  const home = path.join(scratchRoot, 'hook-home');
  const project = repo('hook-project');
  const runHook = () => spawnSync('sh', [path.join(pluginRoot, 'hooks/session-start.sh')], {
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: pluginRoot, CLAUDE_CONFIG_DIR: home, CLAUDE_PROJECT_DIR: project.dir }, encoding: 'utf8',
  });
  const userSheet = text => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, 'pstack-models.md'), text); };
  const cases = [
    ['no sheet stays quiet', () => {}, false],
    ['a sheet without the line stays quiet', () => userSheet('# sheet\n\nbug-fix: opus\n'), false],
    ['session hook: off stays quiet', () => userSheet('session hook: off\n'), false],
    ['session hook: on injects', () => userSheet('session hook: on\n'), true],
    ['a project sheet replaces the user sheet', () => { userSheet('session hook: on\n'); project.write('.claude/pstack-models.md', 'session hook: off\n'); }, false],
  ];
  for (const [name, arrange, injects] of cases) {
    await t.test(name, () => {
      fs.rmSync(home, { recursive: true, force: true });
      fs.rmSync(path.join(project.dir, '.claude'), { recursive: true, force: true });
      arrange();
      const result = runHook();
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.includes('futari:poteto-mode'), injects, result.stdout);
    });
  }
});

// The next plan after an approved one: tasks the earlier plan delivered are marked done, the new
// contract is approved on a branch, and the PR that lands it is titled "PLAN: <planId>".
function nextPlan(r, { planId = 'lifecycle-v2', mutate } = {}) {
  const base = r.git('rev-parse', 'HEAD');
  r.git('checkout', '-q', '-b', `futari/plan-${planId}`);
  const plan = {
    ...r.plan, planId,
    requirements: [...r.plan.requirements, { id: 'REQ-002', description: 'Farewell', acceptanceCriteria: ['Prints goodbye'] }],
    evaluations: [...r.plan.evaluations, { ...r.plan.evaluations[0], id: 'EV-002', requirementIds: ['REQ-002'], description: 'Farewell eval' }],
    tasks: [
      { ...r.plan.tasks[0], done: { plan: PLAN_ID, pr: 1 } },
      { ...r.plan.tasks[0], id: 'P-002', title: 'Farewell slice', requirementIds: ['REQ-002'], evalIds: ['EV-002'], dependsOn: ['P-001'] },
    ],
    verticalSliceTaskIds: ['P-002'],
  };
  r.write('.futari/plan.json', `${JSON.stringify(plan, null, 2)}\n`);
  r.write('docs/futari/PRODUCT_SPEC.md', '# PRODUCT_SPEC.md\n\nGreeting, then farewell.\n');
  mutate?.(r);
  r.git('add', '-A');
  r.git('commit', '-q', '-m', `Reviewed Futari contract ${planId}`);
  const approval = r.gate('approve', '--by', 'Lifecycle Test', '--replace');
  assert.equal(approval.status, 0, approval.stderr);
  r.git('add', '--', '.futari/approval.json');
  r.git('commit', '-q', '--only', '-m', 'Record approved FutariLabs execution contract', '--', '.futari/approval.json');
  return base;
}

test('check accepts tasks an earlier plan delivered, with limits', async t => {
  const r = readyRepo('done-rules');
  const open = { ...r.plan.tasks[0], id: 'P-002', title: 'Next slice', dependsOn: ['P-001'] };
  const done = { ...r.plan.tasks[0], done: { plan: 'older-v1', pr: 3 } };
  const cases = [
    ['a done task covers requirements while an open task does the new work', { tasks: [done, open], verticalSliceTaskIds: ['P-002'] }, 'PASS'],
    ['a plan with only done tasks is rejected', { tasks: [done] }, 'at least one task that is not done'],
    ['the vertical slice cannot be a done task', { tasks: [done, open], verticalSliceTaskIds: ['P-001'] }, 'Vertical slice task P-001 is already done'],
    ['done must name the plan that delivered it', { tasks: [{ ...done, done: { pr: 3 } }, open], verticalSliceTaskIds: ['P-002'] }, 'P-001.done.plan'],
  ];
  for (const [name, extra, expected] of cases) {
    await t.test(name, () => {
      r.write('.futari/plan.json', JSON.stringify({ ...r.plan, ...extra }, null, 2));
      const result = r.gate('check');
      assert.equal(result.status === 0, expected === 'PASS', `${result.stdout}${result.stderr}`);
      assert.ok(`${result.stdout}${result.stderr}`.includes(expected), `expected "${expected}" in ${result.stdout}${result.stderr}`);
    });
  }
});

const PLAN_TITLE = 'PLAN: lifecycle-v2 add a farewell';
const PLAN_BODY = 'Replaces lifecycle-v1.\n\nFutari-Plan: lifecycle-v2\n';

test('ci-check passes a plan PR that lands a newly approved contract', () => {
  const r = approvedRepo('plan-pass');
  const base = nextPlan(r);
  const result = prCheck(r, { base, title: PLAN_TITLE, body: PLAN_BODY });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS lifecycle-v2: new plan replaces lifecycle-v1, approved by Lifecycle Test/);
});

test('ci-check rejects plan PRs that break the rules', async t => {
  const cases = [
    { name: 'the same planId as the approved plan', plan: { planId: PLAN_ID }, title: `PLAN: ${PLAN_ID}`, body: `Futari-Plan: ${PLAN_ID}\n`, expected: /A plan PR introduces a new planId/ },
    { name: 'a change to product code', plan: { mutate: r => r.write('src/hello.mjs', "console.log('hi');\n") }, expected: /product files belong in task PRs: src\/hello\.mjs/ },
    { name: 'a change to the checker', plan: { mutate: r => r.write('.futari/worktrees.mjs', `${r.read('.futari/worktrees.mjs')}\n// loosened\n`) }, expected: /A plan PR must not change \.futari\/worktrees\.mjs/ },
    { name: 'a title that does not match the marker', title: 'PLAN: something-else', expected: /Plan PR title must start with "PLAN: lifecycle-v2"/ },
    { name: 'a Futari-Task marker', body: `${PLAN_BODY}Futari-Task: P-002\n`, expected: /A plan PR carries no Futari-Task marker/ },
    {
      name: 'an approval not recorded on the branch',
      after: r => { r.git('rm', '-q', '--cached', '.futari/approval.json'); r.git('commit', '-q', '-m', 'drop approval'); },
      expected: /Missing or non-regular protected file in [0-9a-f]{40}: \.futari\/approval\.json/,
    },
  ];
  for (const c of cases) {
    await t.test(c.name, () => {
      const r = approvedRepo(`plan-${cases.indexOf(c)}`);
      const base = nextPlan(r, c.plan);
      c.after?.(r);
      const result = prCheck(r, { base, title: c.title ?? PLAN_TITLE, body: c.body ?? PLAN_BODY });
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      assert.match(result.stderr, c.expected);
    });
  }
});

test('a task an earlier plan delivered takes no new task PRs', () => {
  const r = approvedRepo('plan-done-task');
  nextPlan(r);
  const base = r.git('rev-parse', 'HEAD');
  const result = r.gate('ci', '--base', base, '--task', 'P-001');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /P-001 was delivered by plan lifecycle-v1; it takes no new PRs/);
});

test('the contract workflow passes the PR that introduces the first baseline and checks the rest', () => {
  const workflow = JSON.parse(fs.readFileSync(path.join(root, 'plugins/futari/skills/bootstrap/assets/repo-template.json'), 'utf8')).files['.github/workflows/futari-contract.yml'];
  const lines = workflow.split('\n');
  const start = lines.findIndex(line => line.trim() === 'run: |') + 1;
  const indent = lines[start].match(/^ */)[0];
  const script = lines.slice(start).filter((line, i, all) => all.slice(0, i + 1).every(l => l.startsWith(indent) || !l.trim())).map(l => l.slice(indent.length)).join('\n');
  const empty = repo('workflow-first');
  empty.write('README.md', '# app\n');
  empty.git('add', '-A');
  empty.git('commit', '-q', '-m', 'app');
  const runner = path.join(scratchRoot, 'runner-temp');
  fs.mkdirSync(runner, { recursive: true });
  const first = empty.run('bash', ['-c', script], { BASE_SHA: empty.git('rev-parse', 'HEAD'), RUNNER_TEMP: runner });
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /introduces it/);

  const approved = approvedRepo('workflow-approved');
  const base = taskBranch(approved);
  prCheck(approved, { base, title: TITLE, body: BODY });
  const event = path.join(scratchRoot, 'workflow-approved-event.json');
  const second = approved.run('bash', ['-c', script], { BASE_SHA: base, RUNNER_TEMP: runner, GITHUB_EVENT_PATH: event });
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /PASS lifecycle-v1\/P-001/);
});

test('init --refresh-controls rewrites only the checker files, and only in an existing project', () => {
  const r = readyRepo('refresh');
  r.write('.futari/ci-check.mjs', '// an older checker\n');
  const spec = r.read('docs/futari/PRODUCT_SPEC.md');
  assert.match(r.ok('node', [INIT, '--refresh-controls']), /Refreshed from the plugin template: \.futari\/ci-check\.mjs/);
  assert.ok(r.read('.futari/ci-check.mjs').includes('function planPr('), 'current checker restored');
  assert.equal(r.read('docs/futari/PRODUCT_SPEC.md'), spec, 'planning docs untouched');
  assert.match(r.ok('node', [INIT, '--refresh-controls']), /already match/);
  const empty = repo('refresh-empty');
  const result = empty.run('node', [INIT, '--refresh-controls']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /No Futari plan here/);
});

test('verify explains an approval lost to a squash merge', () => {
  const r = approvedRepo('squash');
  nextPlan(r);
  r.git('checkout', '-q', 'main');
  r.git('merge', '-q', '--squash', 'futari/plan-lifecycle-v2');
  r.git('commit', '-q', '-m', 'PLAN: lifecycle-v2 (squashed)');
  r.git('branch', '-q', '-D', 'futari/plan-lifecycle-v2');
  r.git('reflog', 'expire', '--expire=now', '--all');
  r.git('gc', '-q', '--prune=now');
  const verify = r.gate('verify');
  assert.notEqual(verify.status, 0);
  assert.match(verify.stderr, /not in this branch's history\. A plan PR or baseline PR merged by squash or rebase drops it; merge those PRs with a merge commit\./);
});

test('a plan PR merged with a merge commit verifies on main', () => {
  const r = approvedRepo('merge-commit');
  nextPlan(r);
  r.git('checkout', '-q', 'main');
  r.git('merge', '-q', '--no-ff', '-m', 'Merge PLAN: lifecycle-v2', 'futari/plan-lifecycle-v2');
  const verify = r.gate('verify');
  assert.equal(verify.status, 0, verify.stderr);
  assert.match(verify.stdout, /PASS lifecycle-v2/);
});

test('wait-for-merge exits on a merge or close, and on a gh failure instead of spinning', async t => {
  const WAIT = path.join(root, 'plugins/futari/skills/execute/scripts/wait-for-merge.mjs');
  const bin = path.join(scratchRoot, 'fake-gh-bin');
  fs.mkdirSync(bin, { recursive: true });
  // A fake gh: prints the next line of $GH_STATES for each call; FAIL makes it exit 1.
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nn=$(cat "$GH_COUNT" 2>/dev/null || echo 0); n=$((n+1)); echo $n > "$GH_COUNT"\ns=$(sed -n "${n}p" "$GH_STATES"); [ -n "$s" ] || s=$(tail -n 1 "$GH_STATES")\n[ "$s" = FAIL ] && { echo "no such PR" >&2; exit 1; }\necho "$s"\n', { mode: 0o755 });
  const wait = (states, args) => {
    const file = path.join(scratchRoot, `gh-states-${Math.random()}`);
    fs.writeFileSync(file, `${states.join('\n')}\n`);
    return spawnSync('node', [WAIT, '--interval', '0', ...args], {
      encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GH_STATES: file, GH_COUNT: `${file}.count` },
    });
  };
  await t.test('open, then merged', () => {
    const r = wait(['OPEN', 'OPEN', 'MERGED'], ['9']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'PR #9 MERGED');
  });
  await t.test('closed without merging is reported, not hidden', () => {
    const r = wait(['CLOSED'], ['9']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'PR #9 CLOSED');
  });
  await t.test('the first of several PRs to leave the open state', () => {
    const r = wait(['OPEN', 'MERGED'], ['9', '10']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'PR #10 MERGED');
  });
  await t.test('a gh failure exits 1 with a message', () => {
    const r = wait(['FAIL'], ['999']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /gh failed for PR #999: no such PR/);
  });
  await t.test('a wait that reaches its limit exits 3 so it can be restarted', () => {
    const r = wait(['OPEN'], ['--limit', '0', '9', '10']);
    assert.equal(r.status, 3, r.stderr);
    assert.equal(r.stdout.trim(), 'still open after 0 minutes: #9, #10');
  });
  await t.test('bad arguments exit 2', () => {
    assert.equal(wait(['OPEN'], ['nine']).status, 2);
    assert.equal(wait(['OPEN'], []).status, 2);
  });
});
