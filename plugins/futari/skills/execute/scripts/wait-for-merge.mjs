#!/usr/bin/env node
// Wait until any of the given pull requests leaves the open state.
//   node wait-for-merge.mjs [--repo OWNER/REPO] [--interval SECONDS] <PR number>...
// Exits 0 with "PR #<n> MERGED" or "PR #<n> CLOSED", and 1 with a message if gh fails, so the
// caller sees the problem and can wait again rather than spinning forever.
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const repo = option('--repo');
const interval = Number(option('--interval') ?? 60);
const numbers = args.filter(a => /^\d+$/.test(a));
if (!numbers.length || numbers.length !== args.length || !Number.isFinite(interval) || interval < 0) {
  console.error('usage: wait-for-merge.mjs [--repo OWNER/REPO] [--interval SECONDS] <PR number>...');
  process.exit(2);
}

function state(number) {
  try {
    return execFileSync('gh', ['pr', 'view', number, '--json', 'state', '-q', '.state', ...(repo ? ['-R', repo] : [])],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    console.error(`gh failed for PR #${number}: ${String(error.stderr || error.message).trim()}`);
    process.exit(1);
  }
}

for (;;) {
  for (const number of numbers) {
    const s = state(number);
    if (s !== 'OPEN') {
      console.log(`PR #${number} ${s}`);
      process.exit(0);
    }
  }
  await sleep(interval * 1000);
}
