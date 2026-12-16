# Agent notes

Docs: [README.md](README.md) and [docs/](docs/). The development workflow is in
[docs/development.md](docs/development.md).

## Skills

The skills are listed in `skills-lock.json`. Install them with `npx skills install`, which
puts them in `.agents/skills/` and links them into `.claude/skills/`. If they're not
installed yet, run that command first, or read the `SKILL.md` file directly.

- `store-screenshots` ([skills/store-screenshots/SKILL.md](skills/store-screenshots/SKILL.md)):
  use it for any screenshot work, such as a release or a popup change. It needs
  `OPENAI_API_KEY` and `SONIOX_API_KEY`. If either is missing, stop and tell the user, because
  screenshots can't be taken while the AI isn't usable.
- `chrome-extensions`, `modern-web-guidance`: Manifest V3 and modern web platform guidance
  from GoogleChrome/modern-web-guidance.
