# Quick Start

This page takes a repository that already has a `devcontainer.json` and launches
its container—first locally with Podman and then on a remote Linux host over
SSH—without having to clone and manage checkouts by hand on your workstation.

You need `sshpod` on your machine ([install](/install)), Podman wherever the
container should run, Git for managed checkouts, and OpenSSH for remote
providers.

## Keep your code in Git, run the pod anywhere

With sshpod, the source of truth stays in Git (for example
`git@github.com:sshpod/test.git` or `https://github.com/sshpod/test.git`). You
do not need to clone the repository manually on your laptop first: pass the Git
URL directly to `sshpod up`, and sshpod clones it into a managed checkout under
`~/.local/share/sshpod/workspaces/` on whichever provider you pick—`local` or
`ssh`.

- Need a quick local container on your laptop or Linux workstation? Point
  `sshpod up <git-url>` at a **`local`** provider.
- Need heavier compute, always-on sessions, or zero source code on your laptop?
  Run the exact same command against an **`ssh`** provider, then attach with
  [Herdr](https://herdr.dev) so your terminal and agent sessions survive closing
  or powering off your workstation.

::: tip Ready-to-run example repository
The [`sshpod/test`](https://github.com/sshpod/test) repository exercises
rootless Podman, Dev Container Features (requires `@devcontainers/cli >= 0.92.0`
on the provider), writable checkouts, lifecycle hooks, and dotfiles. Passing its
explicit `--allow` grants lets you test both providers below immediately.
:::

## Local workspace

### Start directly from Git

Register a local provider once, then launch `git@github.com:sshpod/test.git`
from any directory without running `git clone` yourself:

```sh
sshpod provider add local --type local

sshpod up git@github.com:sshpod/test.git --provider local --name sshpod-test \
  --allow cap-add:NET_RAW \
  --allow selinux-label-disable \
  --allow raw-run-args
sshpod status sshpod-test --provider local
```

sshpod clones the repository into
`~/.local/share/sshpod/workspaces/sshpod-test-local.<hash>`, runs its Dev
Container build and lifecycle hooks, and binds the workspace name `sshpod-test`.
Later commands work from any directory.

Open an interactive shell inside the container, run a single command, or
fast-forward a clean managed checkout:

```sh
sshpod ssh sshpod-test --provider local
sshpod exec sshpod-test --provider local -- ./scripts/smoke
sshpod pull sshpod-test --provider local
```

### Or bind an existing local checkout

If you already cloned a project locally and want edits on the host to appear
live in the container, omit the URL and run `up` from the project root:

```sh
git clone git@github.com:your-org/project.git myproject
cd myproject
sshpod up myproject --provider local
sshpod ssh myproject --provider local
```

`sshpod` with no subcommand is the same as `sshpod list`:

```text
WORKSPACE   | PROVIDERS | STATUS
------------+-----------+--------------
sshpod-test | local     | running:local
```

Containers are named deterministically per workspace and provider, so the
container above uses `sshpod-sshpod-test-local.<hash>` and carries the labels
`sshpod.managed`, `sshpod.workspace`, and `sshpod.provider`. Ordinary `podman ps`
finds it. [`status`](/cli#status) shows the exact recorded name.

When you are done working:

```sh
sshpod down sshpod-test --provider local            # stop, keeping container and volumes
sshpod delete sshpod-test --provider local          # remove container; keep checkout and volumes
sshpod delete sshpod-test --provider local --purge  # also remove a managed Git checkout
```

`down` stops the container without deleting it, so the next `up` restarts the
same one. `delete` removes the container and its local target binding while
keeping your checkout and named volumes intact. Add `--purge` to also remove a
managed Git checkout that sshpod cloned itself; user-supplied local directories
are always kept.

## Remote workspace over SSH (with Herdr persistence)

Configure an OpenSSH host, `user@address`, or `~/.ssh/config` alias — anything
that already works with `ssh my-server` works here. Then run the exact same
repository on the remote Linux host without keeping any local checkout on your
laptop:

```sh
sshpod provider add sandbox --type ssh --host my-server
sshpod doctor --provider sandbox

sshpod up git@github.com:sshpod/test.git --provider sandbox --name sshpod-test \
  --allow cap-add:NET_RAW \
  --allow selinux-label-disable \
  --allow raw-run-args
sshpod status sshpod-test --provider sandbox
sshpod ssh sshpod-test --provider sandbox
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
`sshpod ssh sshpod-test --provider sandbox --start` to start a stopped target (or
resume pending setup) and attach in one step. SSH options, identities, proxy
jumps, and hostnames remain in `~/.ssh/config`; sshpod invokes the system `ssh`
command and does not implement or duplicate SSH configuration.

### Keep sessions open after powering off your laptop with Herdr

A running remote pod stays up when your laptop sleeps, disconnects, or powers
off—`sshpod` only stops it when you run `sshpod down`. Pair it with
[Herdr](https://herdr.dev) so interactive shells and coding agents stay alive
and reconnect automatically when you come back:

- **Connect Herdr directly into the container** (when the container installs
  `openssh-server` — no background daemon or `socat` needed; add
  `Include ~/.ssh/sshpod` at the top of `~/.ssh/config` once; see
  [OpenSSH & Editors](/openssh#prepare-the-workspace)):

```sh
sshpod ssh-config sshpod-test --provider sandbox --forward-agent --authorize-agent --check
herdr machine add sshpod-test.sandbox.sshpod
```

- **Or connect Herdr to the remote Linux host** (works immediately even when
  the container does not run `sshd`):

```sh
herdr machine add my-server
```

Open a Herdr pane on `my-server` and attach to the running container (for
example with `podman exec -it` or `sshpod ssh` if sshpod is also installed on
the host). Your panes and processes keep running on the remote host while your
workstation is powered off. See [Remote AI agents](/agents) for the full
persistent-agent workflow with secrets and agent forwarding.

Use `sshpod pull sshpod-test --provider sandbox --forward-agent` to fast-forward
a clean running checkout (or omit `--forward-agent` when the provider already
sets `forwardAgent: true` or the repo is HTTPS), and
`sshpod delete sshpod-test --provider sandbox --purge` when you want to remove
both the container and the managed remote checkout. See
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
