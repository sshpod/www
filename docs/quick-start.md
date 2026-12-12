# Quick Start

This page takes a project that already has a `devcontainer.json` and gets its
container running, first with local Podman and then on a remote host over SSH.

You need `sshpod` on your machine ([install](/install)), Podman wherever the
container should run, and Git plus OpenSSH for the remote workflow.

::: tip Try it with the ready-to-run example workspace
The [`sshpod/test`](https://github.com/sshpod/test) example exercises rootless
Podman, writable checkouts, lifecycle hooks, and dotfiles. Review its settings
with `sshpod check --provider local` before starting it.
:::

## Local workspace

Register a local provider, clone or enter a project with a `devcontainer.json`,
and start its workspace:

```sh
sshpod provider add local --type local

git clone https://example.com/project.git myproject
cd myproject
sshpod up myproject --provider local
sshpod status myproject --provider local
```

The first `up` associates the logical workspace name `myproject` with the current
directory and stores that binding in the [configuration file](/config). Later
commands can run from anywhere.

Open an interactive shell inside the container, or run a single command without
a shell:

```sh
sshpod ssh myproject --provider local
sshpod exec myproject --provider local -- pwd
```

`sshpod` with no subcommand is the same as `sshpod list`:

```text
WORKSPACE | PROVIDERS | STATUS
----------+-----------+--------------
myproject | local     | running:local
```

Containers are named deterministically per workspace and provider, so the
container above uses `sshpod-myproject-local.<hash>` and carries the labels
`sshpod.managed`, `sshpod.workspace`, and `sshpod.provider`. Ordinary `podman ps`
finds it. [`status`](/cli#status) shows the exact recorded name.

When you are done working:

```sh
sshpod down myproject --provider local     # stop, keeping container and volumes
sshpod delete myproject --provider local   # remove container; keep checkout and volumes
```

`down` stops the container without deleting it, so the next `up` restarts the
same one. `delete` removes the container and its local target binding while
keeping your Git checkout and named volumes intact.

## Remote workspace over SSH

Configure an OpenSSH host, `user@address`, or `~/.ssh/config` alias — anything
that already works with `ssh my-server` works here:

```sh
sshpod provider add sandbox --type ssh --host my-server
sshpod doctor --provider sandbox

sshpod up https://example.com/myproject.git --provider sandbox
sshpod status myproject --provider sandbox
sshpod ssh myproject --provider sandbox
```

On the first start, sshpod clones the repository on `sandbox` and discovers the
Dev Container configuration there. The URL basename supplies the workspace name;
pass `--name <workspace>` to override it or `--ref <branch|tag|commit>` to pick
a specific ref, including a published request ref such as `refs/pull/123/head`.
Use `--subdir services/api` when the workspace lives below the checkout root.
The older `sshpod up myproject --provider sandbox --repo <url>` form uses the
same clone path, and inside a local Git checkout you can omit the
URL altogether to reuse `remote.origin.url`. The remote host needs read access
to the repository. New checkouts initialize supported submodules recursively.

Later starts reuse the remote checkout and its local edits. Use
`sshpod ssh myproject --provider sandbox --start` to start a stopped target (or
resume pending setup) and attach in one step. SSH options, identities, proxy
jumps, and hostnames remain in `~/.ssh/config`; sshpod invokes the system `ssh`
command and does not implement or duplicate SSH configuration.

Client disconnection leaves the workspace running; `down` explicitly stops it.
Use `sshpod pull myproject --provider sandbox` to fast-forward a clean running
checkout. Detached or diverged branches need manual Git work. See
[Git workspace details](/providers#how-a-remote-workspace-is-materialized).

::: info Remote source options
Bootstrapping from a Git URL (positional URL, `--repo`, or a local checkout's
`remote.origin.url`) is the standard SSH workflow. You can also point an SSH
target at an existing absolute directory on the remote host — see
[workspace targets](/config#workspaces).
:::

## Reach a service inside a workspace

To reach a TCP service running inside a container (for example, an HTTP server
on container port `8080`), run `sshpod forward` in a second terminal on your
client:

```sh
sshpod forward myproject --provider sandbox 18080:8080
```

Open the client loopback HTTP service on port `18080`. Press Ctrl-C to release
the listener and connections. Omit the mapping (`sshpod forward myproject`) to forward all
declared `forwardPorts` from `devcontainer.json`, or use `0:8080` to pick a free
local port. See [`sshpod forward`](/cli#forward) for `portsAttributes` and
`--close-wait`. To publish on the provider's loopback at container creation,
use [`appPort`](/devcontainer#published-ports); it does not tunnel to the client.

## Choosing a configuration

sshpod searches the specification-defined locations in order:

1. `.devcontainer/devcontainer.json`
2. `.devcontainer.json`
3. `.devcontainer/<folder>/devcontainer.json`

If several nested configurations exist, an interactive terminal prompts for one.
Scripts and other non-interactive callers must select one explicitly:

```sh
sshpod up myproject --config .devcontainer/rust/devcontainer.json
```

The selection is saved for that workspace/provider target, so it only has to be
passed once. If no configuration is found, sshpod stops with an error listing the
checked locations; it does not invent a default environment or launch a
container.

## What `up` actually does

<img class="d2-diagram d2-light" src="/up-flow.svg" alt="Flowchart of sshpod up from provider resolution and devcontainer.json discovery to container lifecycle hooks" />
<img class="d2-diagram d2-dark" src="/up-flow-dark.svg" alt="Flowchart of sshpod up from provider resolution and devcontainer.json discovery to container lifecycle hooks" />

When you run `sshpod up`:

1. **Resolves provider & source** — Uses your local checkout on `local`, or clones a Git URL on `ssh` (positional URL with optional `--name`/`--ref`/`--subdir`, `--repo`, or local `origin`).
2. **Discovers & parses `devcontainer.json`** — Follows the Dev Container spec search order, parses strict JSONC, validates properties, and resolves variables (`${localWorkspaceFolder}`, `${devcontainerId}`, `${localEnv:...}`, `${containerEnv:...}`).
3. **Prepares the image, Features, or Compose stack** — Pulls an `image`, builds a `Dockerfile` (`args`, `target`, `cacheFrom`, validated `options`), builds OCI/local Dev Container `features` (via optional `@devcontainers/cli`), or launches a `dockerComposeFile` stack with one or more files. Project runtime requests need [provider or one-run approval](/config#runtime-approvals) before initialization and builds; Feature runtime requests are checked after building.
4. **Creates a fingerprinted container & runs hooks** — Records a SHA-256 fingerprint of creation settings and runs `initializeCommand` → `onCreateCommand` → `updateContentCommand` → `postCreateCommand` → personal `dotfiles` (if configured) → `postStartCommand` with checkpointed resumption if anything fails.
5. **Gives you interactive access & diagnostics** — Attach via `sshpod ssh` (with `--start` and one-time `--env`/`--env-file` overrides), run commands via `sshpod exec`, relay OpenSSH/Remote SSH editors via `sshpod ssh-config`, forward loopback ports via `sshpod forward`, inspect readiness/logs via `doctor --provider` / `check` / `logs`, or run a transactional `sshpod rebuild` with automatic rollback on failure.

sshpod owns the orchestration layer shown above; Podman remains the container
runtime.

## Next steps

- [Providers](/providers) — local and SSH targets, selection rules, and failure modes
- [Dev Containers](/devcontainer) — supported `devcontainer.json` properties, Features, variables, and rebuilds
- [Compose](/compose) — multi-container development services with `dockerComposeFile`
- [OpenSSH & Editors](/openssh) — connecting OpenSSH clients, Remote SSH editors, and agent forwarding
- [Dotfiles](/dotfiles) — bootstrapping personal dotfiles into new workspaces
- [Configuration](/config) — the YAML file, its location, and its schema
- [CLI](/cli) — every command, flag, and JSON output format
- [Troubleshooting](/troubleshooting) — preflight `doctor` / `check`, provisioning `logs`, and progress verbosity
