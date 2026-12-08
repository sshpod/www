# Quick Start

This page takes a project that already has a `devcontainer.json` and gets its
container running, first with local Podman and then on a remote host over SSH.

You need `sshpod` on your machine ([install](/install)), Podman wherever the
container should run, and Git plus OpenSSH for the remote workflow.

## Local workspace

Register a local provider, clone or enter a project with a `devcontainer.json`,
and start its workspace:

```sh
sshpod provider add local --type local

git clone https://github.com/your-org/your-project.git myproject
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
WORKSPACE   PROVIDERS   STATUS
myproject   local       running:local
```

Containers are named deterministically per workspace and provider, so the
container above is `sshpod-myproject-local` and carries the labels
`sshpod.managed`, `sshpod.workspace`, and `sshpod.provider`. Ordinary `podman ps`
finds it.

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
that already works with `ssh sandbox` works here:

```sh
sshpod provider add sandbox --type ssh --host sandbox

sshpod up myproject --provider sandbox --repo https://github.com/your-org/your-project.git
sshpod status myproject --provider sandbox
sshpod ssh myproject --provider sandbox
```

On the first start, sshpod clones the repository on `sandbox` and discovers the
Dev Container configuration there. The remote host needs read access to the
repository; for private repositories, use an SSH URL or set up a Git credential
helper on the provider. From a local Git clone, you can omit `--repo` to use its
`remote.origin.url`.

Later starts reuse the remote checkout and its local edits. Use Git inside the
workspace to pull or push changes. SSH options, identities, proxy jumps, and
hostnames remain in `~/.ssh/config`; sshpod invokes the system `ssh` command and
does not implement or duplicate SSH configuration.

::: info Remote source options
Bootstrapping from a Git URL (`--repo` or a local checkout's `remote.origin.url`)
is the standard SSH workflow. You can also point an SSH target at an existing
absolute directory on the remote host — see
[workspace targets](/config#workspaces).
:::

## Reach a service inside a workspace

To reach a TCP service running inside a container (for example, an HTTP server
on container port `8080`), run `sshpod forward` in a second terminal on your
client:

```sh
sshpod forward myproject --provider sandbox 18080:8080
```

Then open `http://127.0.0.1:18080`. Press Ctrl-C to release the listener and
connections. Omit the mapping (`sshpod forward myproject`) to forward all
declared `forwardPorts` from `devcontainer.json`, or use `0:8080` to pick a free
local port. See [`sshpod forward`](/cli#forward) for `portsAttributes` and
`--close-wait`.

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

```mermaid
flowchart TD
    up["sshpod up WORKSPACE"] --> target["Resolve provider and workspace source"]
    target --> execution{Execution target}
    execution -->|Local| local["Use the local checkout"]
    execution -->|SSH| remote["Clone or reuse the checkout on the remote host"]
    local --> discover["Discover and select devcontainer.json"]
    remote --> discover
    discover --> found{Configuration found?}
    found -->|No| error["Stop with an actionable error"]
    found -->|Yes| parse["Parse JSONC and validate configuration"]
    parse --> valid{Configuration supported?}
    valid -->|No| error
    valid -->|Yes| initialize["Check Podman and run initializeCommand"]
    initialize --> image{Image source}
    image -->|image| existing["Use the configured image"]
    image -->|build / features| build["Build image with Podman (and Features)"]
    existing --> state{Container state}
    build --> state
    state -->|Missing| create["Podman create and start"]
    state -->|Stopped| start["Podman start"]
    state -->|Running| reuse["Reuse running container & resume pending hooks"]
    create --> createHooks["onCreate → updateContent → postCreate"]
    createHooks --> startHook["Run postStartCommand"]
    start --> startHook
    startHook --> ready["Development workspace ready"]
    reuse --> ready
```

sshpod owns the orchestration layer shown above; Podman remains the container
runtime.

## Next steps

- [Providers](/providers) — local and SSH targets, selection rules, and failure modes
- [Dev Containers](/devcontainer) — supported `devcontainer.json` properties, Features, variables, and rebuilds
- [Configuration](/config) — the YAML file, its location, and its schema
- [CLI](/cli) — every command, flag, and output format
