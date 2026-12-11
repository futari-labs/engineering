# NOTICE

The Futari plugin bundles skills, playbooks, agents, scripts, and a SessionStart hook derived from pstack. Everything outside `plugins/futari/skills/bootstrap/` and `plugins/futari/skills/execute/` that came from pstack is MIT-licensed work by its upstream authors.

| Included work | Upstream | Copyright | License |
| --- | --- | --- | --- |
| pstack Claude Code port, forked at [`ce7df681`](https://github.com/michael-denyer/pstack-claude/tree/ce7df681bda9568801bd1de77d5c5ea34442cc44/plugins/pstack) (0.9.145) | [michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) | (c) 2026 Michael Denyer | [MIT](plugins/futari/licenses/LICENSE-pstack) |
| Original pstack skills, principles, scripts, and agent definitions | [cursor/plugins/pstack](https://github.com/cursor/plugins/tree/main/pstack) | (c) 2026 Lauren Tan | [MIT](plugins/futari/skills/poteto-mode/references/licenses/LICENSE) |
| `deslop`, `make-pr-easy-to-review`, `fix-ci`, `fix-merge-conflicts`, `get-pr-comments`, `what-did-i-get-done` | [cursor/plugins/cursor-team-kit](https://github.com/cursor/plugins/tree/main/cursor-team-kit) | (c) 2026 Cursor | [MIT](plugins/futari/skills/poteto-mode/references/licenses/LICENSE-cursor-team-kit) |
| `thermos`, `thermo-nuclear-review`, `thermo-nuclear-code-quality-review`, and their subagent definitions | [cursor/plugins/thermos](https://github.com/cursor/plugins/tree/main/thermos) | (c) 2026 Cursor | [MIT](plugins/futari/skills/poteto-mode/references/licenses/LICENSE-thermos) |

Futari's changes to the fork: support for runtimes other than Claude Code was removed (Codex, Pi, OMP, Copilot, Muse, MiniMax, Antigravity, Kimi, Grok, OpenCode, DeepSeek), skill and agent references moved from the `pstack:` namespace to `futari:`, and the SessionStart hook was reduced to Claude Code. Skill names, the `pstack-models.md` model sheet, and skill content are otherwise unchanged.

Futari's own code (`bootstrap`, `execute`, the project template, and `tools/`) and its changes to the fork are (c) 2026 Futari Labs under the same MIT license; see [LICENSE](LICENSE).
