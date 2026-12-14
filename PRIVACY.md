# Privacy

Gameplan is local-first. Your projects, milestones, tasks and to-dos stay on your Mac.

## What stays on your Mac

- Everything you write in Gameplan is stored in a SQLite database in `~/Library/Application Support/Gameplan`.
- The engine listens only on `127.0.0.1`, so other computers on your network cannot reach it.
- AI agents you connect through MCP talk to that local engine. What an agent does with the data it reads is up to the agent and its provider.
- Gameplan has no accounts, no analytics, no telemetry and no crash reporting.

## What goes over the network

Gameplan connects to the internet for one thing: updates.

- About every 6 hours it downloads a small update feed from `burinworks.github.io`.
- When there is a newer version, it downloads the update from GitHub Releases.

These requests carry no data about you or your plans. GitHub, which hosts them, sees your IP address like any web server. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Development builds (Gameplan Dev and Gameplan Test) never check for updates.

## Links you open

Links in Gameplan, such as a project's repository or Report a Bug, open in your browser. The site you visit has its own privacy policy.

## Removing your data

Settings › About › Uninstall can delete the data folder for you. You can also remove `~/Library/Application Support/Gameplan` and `~/Library/Logs/Gameplan` yourself.

## Questions

Open a discussion at https://github.com/burinworks/gameplan/discussions.
