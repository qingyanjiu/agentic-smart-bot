# pi coding agent

The `pi` command-line coding agent: a minimal, extensible agent harness that runs in your terminal and works with files on your machine. It is part of the SMART_BOT monorepo, a fork of pi, and is built from source; the package is not published to npm.

Customize it with [extensions](docs/extensions.md), [skills](docs/skills.md), [prompt templates](docs/prompt-templates.md), and [themes](docs/themes.md). Bundle them as [Pi packages](docs/packages.md) and share them via npm or git.

pi ships with defaults that cover common work and skips features like sub-agents and plan mode. Ask it to build what you want, or install a package that does it your way.

Use pi [interactively](docs/usage.md), automate it in [print or JSON mode](docs/cli.md), or control it over [RPC](docs/rpc.md). The [TypeScript SDK](docs/sdk.md) documents building on it.

## Build and run

From the repository root, with Node.js 22.19 or newer:

```bash
npm ci --ignore-scripts
npm run build
```

The build writes the CLI to `packages/coding-agent/dist/bundle/cli.js`, which npm links as the `pi` command in `node_modules/.bin`. Put that directory on your `PATH` to call `pi` from any folder, or run `./node_modules/.bin/pi` from the repository root. `./pi-test.sh` runs the CLI from source without a build.

Start pi in the directory where you want it to work:

```bash
cd /path/to/project
pi
```

For a built-in AI provider, run `/login` inside pi to connect a subscription or API key. Then give pi a task.

See the [documentation](docs/index.md) for full setup and usage instructions and the [repository README](../../README.md) for the rest of the workspace.

## Development

Before submitting changes, run:

```bash
npm run check
./test.sh
```

Read [CONTRIBUTING.md](../../CONTRIBUTING.md) before opening an issue or pull request. Read [AGENTS.md](../../AGENTS.md) for repository-specific implementation, testing, dependency, and release rules.

## License

MIT
