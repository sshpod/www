# CLI reference

```text
sshpod [list]
sshpod up <workspace> [--provider <name>] [--config <path>] [--repo <url>]
sshpod down <workspace> [--provider <name>]
sshpod exec <workspace> [--provider <name>] -- <command>...
sshpod ssh <workspace> [--provider <name>]
sshpod status <workspace> [--provider <name>]
sshpod delete <workspace> [--provider <name>]
sshpod customizations <workspace> [--provider <name>] [--tool <name>]
sshpod forward <workspace> [--provider <name>] [--close-wait <seconds>] [[LOCAL:]REMOTE]
sshpod rebuild <workspace> [--provider <name>]
sshpod provider list
sshpod provider add <name> --type local [--podman <command>]
sshpod provider add <name> --type ssh --host <ssh-config-host> [--podman <command>] [--ssh-arg <arg>]...
sshpod provider delete <name>
sshpod doctor
```

The command surface is intentionally small. `sshpod` with no subcommand is
equivalent to `sshpod list`; an unknown subcommand is an error. Pass `-h` for a
short summary or `--help` for full help on any command.

Most workspace commands accept `--provider <NAME>`. When omitted, sshpod uses
`defaultProvider` if it is among the eligible providers, automatically picks a
sole candidate, or prompts on an interactive terminal (scripts must pass
`--provider` when multiple candidates exist).

## `list`

List configured workspaces and their status.

```sh
sshpod list
sshpod          # same thing
```

Output is a table with one row per workspace and per-provider states joined by
commas:

```text
WORKSPACE | PROVIDERS     | STATUS
----------+---------------+----------------------------------
myproject | local,sandbox | running:local,not-created:sandbox
```

| State | Meaning |
| --- | --- |
| `running` | The container exists and is running. |
| `stopped` | The container exists and is stopped. |
| `not-created` | The target is configured but no container exists yet. |
| `unreachable` | The provider could not be contacted (SSH exit 255). |
| `error` | The provider answered, but the state could not be determined. |

## `up`

Create or start a workspace.

```sh
sshpod up <workspace> [--provider <name>] [--config <path>] [--repo <url>]
```

| Flag | Meaning |
| --- | --- |
| `--provider <NAME>` | Provider target to use. Required when multiple candidates exist and stdin is not a TTY. |
| `--config <PATH>` | Select a discovered `devcontainer.json` by workspace-relative path. Saved to the workspace target. |
| `--repo <URL>` | Git repository URL to clone on an SSH provider. Defaults to the current checkout's `remote.origin.url` when omitted. |

On a local provider, the first `up` binds the workspace name to the current
directory. On an SSH provider, the first `up` clones `--repo` (or the local
checkout's `remote.origin.url`) onto the remote host and discovers the Dev
Container configuration there.

Repeated `up` reuses a running container, resumes any incomplete lifecycle
hooks, and checks the container's creation fingerprint. If creation settings
changed, `up` stops and preserves the existing container so you can either
revert the change or run [`rebuild`](/cli#rebuild).

```text
Workspace "myproject" created and started on provider "local" (sshpod-myproject-local)
Workspace "myproject" started on provider "local" (sshpod-myproject-local)
```

## `down`

Stop a workspace without deleting it.

```sh
sshpod down <workspace> [--provider <name>]
```

The container's writable layer, workspace checkout, and named volumes survive
for the next `up`.

```text
Workspace "myproject" stopped on provider "local" (sshpod-myproject-local)
Workspace "myproject" was already stopped on provider "local" (sshpod-myproject-local)
```

## `exec`

Run a command in a running workspace.

```sh
sshpod exec <workspace> [--provider <name>] -- <command>...
```

Runs the UTF-8 arguments after `--` directly inside the running container using
its configured `workspaceFolder`, `remoteEnv`, and `remoteUser`. `exec` inherits
stdin, stdout, and stderr and returns the command's exit status. Pipes carry
binary data cleanly; when all three descriptors are terminals, sshpod allocates
a PTY. Unlike `ssh`, `exec` does not run `postAttachCommand`.

```sh
sshpod exec myproject --provider local -- cargo test --offline
```

## `ssh`

Open an interactive shell in a running workspace.

```sh
sshpod ssh <workspace> [--provider <name>]
```

Runs `postAttachCommand` (if configured), then opens a shell inside the running
container, trying the container's executable `$SHELL`, then `bash`, then
`/bin/sh`. Requires an existing, running, sshpod-managed container.

## `status`

Inspect a workspace target.

```sh
sshpod status <workspace> [--provider <name>]
```

Prints the resolved provider, container name, observed Podman state, source
path or repository, saved `devcontainer.json` path (when selected), and whether
setup hooks are incomplete:

```text
Workspace: myproject
Provider: local
Container: sshpod-myproject-local
State: running
Source: /home/me/projects/myproject
Dev Container: .devcontainer/devcontainer.json
```

If an earlier `up` stopped on a failing lifecycle hook, `status` also prints:

```text
Setup: incomplete (run sshpod up to resume)
```

## `delete`

Remove the workspace container and its local target binding, keeping the
checkout and named volumes.

```sh
sshpod delete <workspace> [--provider <name>]
```

```text
Deleted workspace "myproject" on provider "sandbox"
```

The container and its writable layer are removed. Bind-mounted files, the
provider checkout, named volumes, and other provider targets for the same
workspace are preserved. If the managed container is already missing on the
provider, `delete` cleans up the remaining target binding.

## `customizations`

Print resolved project tool customizations as pretty-printed JSON.

```sh
sshpod customizations <workspace> [--provider <name>] [--tool <name>]
```

| Flag | Meaning |
| --- | --- |
| `--provider <NAME>` | Provider target to use. |
| `--tool <NAME>` | Print only the named tool namespace (for example, `vscode`). Omit to print all namespaces. |

Supported Dev Container variables (including `${devcontainerId}`) are resolved
in the output. `customizations` does not invoke the tool and works even when the
container is stopped.

```sh
sshpod customizations myproject --tool vscode
```

## `forward`

Forward configured container TCP ports on local IPv4 loopback until interrupted
with Ctrl-C.

```sh
sshpod forward <workspace> [--provider <name>] [--close-wait <seconds>] [[LOCAL:]REMOTE]
```

| Argument / Flag | Meaning |
| --- | --- |
| `[LOCAL:]REMOTE` | Optional explicit port mapping (for example, `18080:8080` or `8080`). Use `0:8080` to pick a free local port. Omit to forward the project's declared `forwardPorts`. |
| `--provider <NAME>` | Provider target to use. |
| `--close-wait <SECONDS>` | Allow `1`–`30` seconds for a reply after TCP half-close (`socat` only; default `2`). |

Listening addresses are reported on stderr. Each foreground session allows up to
64 bindings and 64 active streams. The container image must provide `socat` or
BusyBox `nc`; each connection runs the relay inside the container as the
session user, so services inside the container may bind only to loopback.

- An **explicit mapping** requires the requested local port (unless `0` is given).
- **Declared `forwardPorts`** fall back to a free local port on a conflict unless
  `requireLocalPort` is `true` in `portsAttributes` / `otherPortsAttributes`.

```sh
# Forward container port 8080 to 127.0.0.1:18080
sshpod forward myproject --provider sandbox 18080:8080

# Forward all declared forwardPorts from devcontainer.json
sshpod forward myproject --provider sandbox

# Allow up to 10s for a reply after request EOF (socat)
sshpod forward myproject --close-wait 10 18080:8080
```

## `rebuild`

Replace a managed container with one built from its selected configuration.

```sh
sshpod rebuild <workspace> [--provider <name>]
```

`rebuild` always prepares the image again (including when only Dockerfile
build-context files changed). It keeps the original container intact until the
replacement starts and finishes its creation and start hooks:

- A failed build leaves the original container untouched.
- A failed replacement restores the original container and its previous run state.
- A successful replacement removes the old writable layer while preserving the
  checkout and named volumes.
- If a rebuild is interrupted, rerun the same `sshpod rebuild` command to
  recover — it either restores the original container or finishes cleaning up an
  already committed replacement.

## `provider`

Manage local and SSH providers. A subcommand is required.

```sh
sshpod provider list
sshpod provider add <name> --type <local|ssh> [--host <h>] [--podman <cmd>] [--ssh-arg <arg>]...
sshpod provider delete <name>
```

| Flag | Meaning |
| --- | --- |
| `--type <local\|ssh>` | Required. No other values are accepted. |
| `--host <SSH_CONFIG_HOST>` | OpenSSH host, `user@host`, or `~/.ssh/config` alias. Required for an SSH provider; rejected for `local`. |
| `--podman <COMMAND>` | Podman-compatible executable or path. Defaults to `podman`. |
| `--ssh-arg <ARG>` | OpenSSH argument to store; may be repeated. Leading hyphens are allowed (for example, `--ssh-arg=-i --ssh-arg=/path/to/identity`). Rejected for `local`. |

`provider list` aligns columns to the configured providers:

```text
NAME    | TYPE  | HOST    | PODMAN | DEFAULT
--------+-------+---------+--------+--------
local   | local | -       | podman | yes
sandbox | ssh   | sandbox | podman | -
```

```text
Added provider "sandbox" to /home/me/.config/sshpod/config.yaml
Deleted provider "sandbox"; existing containers and source directories were not deleted
```

See [Providers](/providers) for the details behind each field.

## `doctor`

Check that the local Podman CLI can run, and report its version.

```sh
sshpod doctor
```

```text
Podman CLI: podman version 5.4.2
Local executable check passed. Runtime and remote connectivity were not checked.
```

This is a local check only. It does not contact SSH providers and does not verify
a remote Podman.

## Version

```sh
sshpod -V          # sshpod 0.2.0
sshpod --version   # sshpod 0.2.0 (b8111abe0 2026-12-08)
```

`sshpod -V` prints the package version. `sshpod --version` also includes the
nine-character source Git commit and commit date in parentheses when built from
Git (or the nine-character commit alone in packaged crates).
