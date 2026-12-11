#!/usr/bin/env node
// Wait until any of the given pull requests leaves the open state.
//   node wait-for-merge.mjs [--repo OWNER/REPO] [--interval SECONDS] [--limit SECONDS] <PR number>...
// Exits 0 with "PR #<n> MERGED" or "PR #<n> CLOSED", and 1 with a message if gh fails, so the
// caller sees the problem rather than a wait that spins forever. Exits 3 with "still open" after
// --limit seconds (default 6600, under Claude Code's two-hour cap on a background command), so
// the caller can start the wait again for as long as the human needs.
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
const limit = Number(option('--limit') ?? 6600);
const numbers = args.filter(a => /^\d+$/.test(a));
if (!numbers.length || numbers.length !== args.length || !Number.isFinite(interval) || interval < 0 || !Number.isFinite(limit) || limit < 0) {
  console.error('usage: wait-for-merge.mjs [--repo OWNER/REPO] [--interval SECONDS] [--limit SECONDS] <PR number>...');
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

const deadline = Date.now() + limit * 1000;
for (;;) {
  for (const number of numbers) {
    const s = state(number);
    if (s !== 'OPEN') {
      console.log(`PR #${number} ${s}`);
      process.exit(0);
    }
  }
  if (Date.now() >= deadline) {
    console.log(`still open after ${Math.round(limit / 60)} minutes: ${numbers.map(n => `#${n}`).join(', ')}`);
    process.exit(3);
  }
  await sleep(Math.min(interval * 1000, Math.max(0, deadline - Date.now())));
}
