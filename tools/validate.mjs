#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const market = JSON.parse(read('.claude-plugin/marketplace.json'));
const manifest = JSON.parse(read('plugins/futari/.claude-plugin/plugin.json'));
assert.equal(market.name, 'futarilabs');
assert.equal(market.plugins[0].source, './plugins/futari');
assert.equal(manifest.name, 'futari');
assert.equal(manifest.dependencies, undefined, 'futari bundles its skills and depends on no other plugin');
assert.equal(market.allowCrossMarketplaceDependenciesOn, undefined);
assert.equal(market.plugins[0].version, manifest.version, 'marketplace and plugin versions must match');
assert.equal(manifest.license, 'MIT');
assert.ok(read('LICENSE').startsWith('MIT License\n'), 'repository LICENSE is the MIT text');
for (const name of ['bootstrap','execute']) {
  const skill = read(`plugins/futari/skills/${name}/SKILL.md`);
  assert.ok(skill.startsWith(`---\nname: ${name}\n`));
  assert.ok(skill.includes('disable-model-invocation: true'));
  assert.ok(!skill.includes('/futari-bootstrap') && !skill.includes('/futari-execute'));
}
const data = JSON.parse(read('plugins/futari/skills/bootstrap/assets/repo-template.json'));
assert.ok(data.files['.futari/plan-gate.mjs']);
assert.ok(data.files['.futari/ci-check.mjs']);
assert.ok(data.files['.agents/playbooks/futari-approved-plan.md']);
assert.ok(data.files['.github/workflows/futari-contract.yml']);
assert.ok(data.claudeBlock.includes('/futari:bootstrap'));
assert.ok(data.claudeBlock.includes('/futari:execute'));
assert.ok(data.claudeBlock.includes('native AskUserQuestion card') && !data.claudeBlock.includes('The human alone runs the approval command'));
const init = read('plugins/futari/skills/bootstrap/scripts/init-project.mjs');
assert.ok(init.includes("'../assets/repo-template.json'"));
assert.ok(init.includes('Existing Futari plan found'));
const playbook = data.files['.agents/playbooks/futari-approved-plan.md'];
// Cleanup behaviour itself is tested in tools/worktrees.test.mjs; this only checks the playbook routes through the helper.
assert.ok(data.files['.futari/worktrees.mjs'], 'template ships the worktree helper');
for (const command of ['worktrees.mjs sweep', 'worktrees.mjs acquire', 'worktrees.mjs release']) {
  assert.ok(playbook.includes(command), `playbook does not route worktrees through ${command}`);
}
console.log('Futari plugin package: structural checks passed');

// Bundled poteto-mode skills: Claude Code only, and every reference resolves. Gate and
// template behavior is tested in tools/lifecycle.test.mjs and tools/worktrees.test.mjs.
const plugin = path.join(root, 'plugins/futari');
// Nothing references these by path, so check them by name.
for (const file of [
  'models.json', 'licenses/LICENSE-pstack', 'hooks/hooks.json', 'agents/poteto-agent.md', 'agents/comment-sicko.md',
  'agents/thermo-nuclear-review-subagent.md', 'agents/thermo-nuclear-code-quality-review-subagent.md',
]) assert.ok(fs.existsSync(path.join(plugin, file)), `missing bundled file ${file}`);
const DROPPED_RUNTIME_FILE = /\b(?:codex|pi|copilot|muse|minimax|agy|omp|kimi|dsh|opencode)-tools\.md|references\/grok\.md|setup-pstack\/references\/runtimes\.md/;
// ${CLAUDE_SKILL_DIR} is a skill's own directory; ${CLAUDE_PLUGIN_ROOT} is the plugin root.
const PATH_TOKEN = /\$\{(CLAUDE_SKILL_DIR|CLAUDE_PLUGIN_ROOT)\}\/([^\s"'`)\\]+)/g;
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const names = new Set([...fs.readdirSync(path.join(plugin, 'skills')), ...fs.readdirSync(path.join(plugin, 'agents')).map(n => n.replace(/\.md$/, ''))]);
const problems = [];
for (const file of walk(plugin).filter(f => /\.(?:md|mjs|ts|json|sh)$/.test(f))) {
  const rel = path.relative(plugin, file);
  const body = fs.readFileSync(file, 'utf8');
  if (/\bpstack:[a-z]/.test(body)) problems.push(`${rel}: pstack: namespace reference`);
  for (const [, name] of body.matchAll(/\bfutari:([a-z][a-z0-9-]*)/g)) if (!names.has(name)) problems.push(`${rel}: futari:${name} names no skill or agent`);
  if (DROPPED_RUNTIME_FILE.test(body)) problems.push(`${rel}: references a dropped runtime file`);
  if (rel !== 'skills/bootstrap/assets/repo-template.json') {
    for (const [, token, target] of body.matchAll(PATH_TOKEN)) {
      if (target.includes('<')) continue;
      const base = token === 'CLAUDE_PLUGIN_ROOT' ? plugin : path.join(plugin, rel.split('/').slice(0, 2).join('/'));
      if (!rel.startsWith('skills/') && token === 'CLAUDE_SKILL_DIR') problems.push(`${rel}: \${CLAUDE_SKILL_DIR} outside a skill`);
      else if (!fs.existsSync(path.resolve(base, target))) problems.push(`${rel}: \${${token}}/${target} does not exist`);
    }
  }
  if (!file.endsWith('.md')) continue;
  const prose = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  for (const [, link] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = link.split('#')[0];
    if (!target || /^[a-z]+:/i.test(target) || target.startsWith('<')) continue;
    if (!fs.existsSync(path.resolve(path.dirname(file), decodeURI(target)))) problems.push(`${rel}: broken link ${link}`);
  }
}
assert.deepEqual(problems, [], `bundled skill references:\n${problems.join('\n')}`);
// The slash menu shows only the two commands plus help and model setup; the rest stay model-invocable.
const visible = [...names].filter(name => fs.existsSync(path.join(plugin, 'skills', name, 'SKILL.md')) &&
  !/^user-invocable: false$/m.test(fs.readFileSync(path.join(plugin, 'skills', name, 'SKILL.md'), 'utf8').split('\n---\n')[0])).sort();
assert.deepEqual(visible, ['bootstrap', 'execute', 'poteto-help', 'setup-pstack'], 'only the entry points appear in the slash menu');
const hooks = JSON.parse(read('plugins/futari/hooks/hooks.json')).hooks;
assert.deepEqual(Object.keys(hooks), ['SessionStart'], 'only the SessionStart routing hook ships');
console.log('Bundled skills: structure and reference checks passed');
