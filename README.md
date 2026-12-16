# SMART_BOT

SMART_BOT is a fork of [pi](https://github.com/earendil-works/pi): the pi agent monorepo with the pi.dev services removed, renamed throughout (`@smart-bot/*` packages, `SMART_BOT_*` environment variables, `.smart-bot` config directory). Everything is built locally from source; nothing is published to npm.

The repository holds the agent harness and p4, a local server with a page for it:

- `packages/coding-agent`: the `pi` command-line coding agent. The command is still named `pi`.
- `packages/agent`, `packages/ai`, `packages/tui`, `packages/durable`, `packages/chord`, and the other `packages/*` libraries it runs on.
- `apps/p4`: the local server and its page, built on Chord and Durable. See [apps/p4/README.md](apps/p4/README.md).

## Build and run

With Node.js 22.19 or newer, from the repository root:

```bash
npm ci --ignore-scripts  # install dependencies without running lifecycle scripts
npm run build            # generate model data, then build every package
```

The build writes the CLI to `packages/coding-agent/dist/bundle/cli.js`, which npm links as `node_modules/.bin/pi`. Put that directory on your `PATH`, or run `./node_modules/.bin/pi` from here. `./pi-test.sh` runs pi from source without a build.

Start pi in the directory where you want it to work:

```bash
cd /path/to/project
pi
```

For a built-in AI provider, run `/login` inside pi to connect a subscription or API key. Then give it a task.

## Documentation

- [Quickstart](packages/coding-agent/docs/quickstart.md), then [use pi interactively](packages/coding-agent/docs/usage.md), in [print or JSON mode](packages/coding-agent/docs/cli.md), or over [RPC](packages/coding-agent/docs/rpc.md).
- [Choose a model and provider](packages/coding-agent/docs/models.md) and [configuration](packages/coding-agent/docs/configuration.md).
- Customize pi with [extensions](packages/coding-agent/docs/extensions.md), [skills](packages/coding-agent/docs/skills.md), [prompt templates](packages/coding-agent/docs/prompt-templates.md), [themes](packages/coding-agent/docs/themes.md), and [Pi packages](packages/coding-agent/docs/packages.md).
- The [documentation index](packages/coding-agent/docs/index.md) lists the rest.

## Permissions and containerization

pi has no built-in permission system for restricting filesystem, process, network, or credential access: it runs with the permissions of the user that launched it. For stronger boundaries, containerize or sandbox it. [Containerization](packages/coding-agent/docs/containerization.md) describes a Gondolin extension, plain Docker, and OpenShell.

## Development

```bash
npm run build:offline # rebuild using existing model data, without network access
npm run check         # lint, format, and type check
./test.sh             # run tests (LLM-dependent tests are skipped without API keys)
./pi-test.sh          # run pi from source (works from any directory)
```

`npm run pack:packages -- --out .artifacts/pi-packages` builds the public packages into one local artifact set, and `scripts/use-local-packages.mjs` points another project at it. See the script's `--help` for the options.

Supply-chain rules: direct dependencies are pinned to exact versions, `.npmrc` sets `save-exact=true` and `min-release-age=2`, `package-lock.json` is the dependency ground truth (pre-commit blocks accidental lockfile commits unless `SMART_BOT_ALLOW_LOCKFILE_CHANGE=1`), CI installs with `npm ci --ignore-scripts`, and `npm run check` verifies pinned deps, TypeScript import compatibility, and the generated coding-agent install lock.

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines and [AGENTS.md](AGENTS.md) for repository rules (for both humans and agents).

## License

MIT
