# Contributing

Thanks for helping with Gameplan. Bugs and ideas are welcome as [issues](https://github.com/burinworks/gameplan/issues/new/choose); questions go to [Discussions](https://github.com/burinworks/gameplan/discussions). Security problems go to the private form in [SECURITY.md](SECURITY.md), not to a public issue.

## Set up

Requires Node ≥ 24. The app also needs Rust stable and the Xcode Command Line Tools on an Apple silicon Mac.

```bash
npm install
```

```bash
npm run dev
```

The [README](README.md) covers the UI dev server, the app build and running next to an installed Gameplan.

## Before you open a pull request

```bash
npm run lint
```

```bash
npm test
```

- Branch from `test` and open the pull request against `test`. `beta` and `main` only take promotions; see [docs/releasing.md](docs/releasing.md).
- Add or change a test with every behavior change.
- Source files carry no comments. `npm run lint` fails when one is added; put the reason in the pull request instead.
- Schema changes go in a new `migrations/NNN_name.sql`. Never edit an applied one.
- Generated files (ACKNOWLEDGEMENTS.md, docs/state-machines.md, comments-baseline.json) are refreshed by a bot commit on every pull request. They never fail CI, so there is nothing to run by hand.

## License

By contributing you agree that your work is released under the [MIT License](LICENSE).
