# CLI reference

```text
# Workspaces
sshpod [list] [--output text|json]
sshpod up <workspace> [--provider <name>] [--config <path>] [--repo <url>] [--ref <ref>]
sshpod up <git-url> [--provider <name>] [--config <path>] [--name <workspace>] [--ref <ref>]
sshpod down <workspace> [--provider <name>]
sshpod rebuild <workspace> [--provider <name>]
sshpod delete <workspace> [--provider <name>]
sshpod status <workspace> [--provider <name>] [--output text|json]
sshpod logs <workspace> [--provider <name>]

# Sessions
sshpod ssh <workspace> [--provider <name>] [--start] [--env <NAME[=VALUE]>]... [--env-file <path>]...
sshpod exec <workspace> [--provider <name>] [--env <NAME[=VALUE]>]... [--env-file <path>]... -- <command>...
sshpod forward <workspace> [--provider <name>] [--close-wait <seconds>] [[LOCAL:]REMOTE]
sshpod ssh-config <workspace> [--provider <name>] [--port <port>] [--user <user>] [--check] [--forward-agent]
sshpod customizations <workspace> [--provider <name>] [--tool <name>]

# Providers and diagnostics
sshpod provider list [--output text|json]
sshpod provider add <name> --type local [--podman <command>]
sshpod provider add <name> --type ssh --host <ssh-config-host> [--podman <command>] [--ssh-arg <arg>]...
sshpod provider delete <name>
sshpod doctor [--provider <name>] [--output text|json]
sshpod check [--provider <name>] [--config <path>]
```

The command surface is intentionally small. `sshpod` with no subcommand is
equivalent to `sshpod list`; an unknown subcommand is an error. Pass `-h` for a
short summary or `--help` on any command for its options.

Most workspace commands accept `--provider <NAME>`. When omitted, sshpod uses
`defaultProvider` if it is among the eligible providers, automatically picks a
sole candidate, or prompts on an interactive terminal. Scripts must pass
`--provider` when several candidates exist. See [Providers](/providers).

## Workspaces

### `list`

List configured workspaces and their status.

```sh
sshpod list
sshpod                    # same thing
sshpod list --output json # for scripts
```

Interactive output is a table with one row per provider target, its state, and
the configured source. Redirected output keeps a stable text format for scripts.

| State | Meaning |
| --- | --- |
| `running` | The container exists and is running. |
| `stopped` | The container exists and is stopped. |
| `not-created` | The target is configured but no container exists yet. |
| `unreachable` | The provider could not be contacted (SSH exit 255). |
| `error` | The provider answered, but the state could not be determined. |

### `up`

Create or start a workspace.

```sh
sshpod up <workspace> [--provider <name>] [--config <path>] [--repo <url>] [--ref <ref>]
sshpod up <git-url>   [--provider <name>] [--config <path>] [--name <workspace>] [--ref <ref>]
```

| Argument / Flag | Meaning |
| --- | --- |
| `<WORKSPACE_OR_URL>` | A workspace name, or a Git URL to clone on an SSH provider. A URL supplies the workspace name from the repository basename. |
| `--provider <NAME>` | Provider target to use. |
| `--config <PATH>` | Select a discovered `devcontainer.json` by workspace-relative path. Saved with the target. |
| `--repo <URL>` | Git repository to clone on an SSH provider. Defaults to the current checkout's `remote.origin.url`. |
| `--name <WORKSPACE>` | Workspace name when the positional argument is a Git URL. Use it to create several targets from one repository. |
| `--ref <REF>` | Branch, tag, or full commit ID for a new SSH checkout. Use `refs/heads/<branch>` or `refs/tags/<tag>` to disambiguate. |

On a local provider, the first `up` binds the workspace name to the current
directory and bind-mounts it. On an SSH provider, the first `up` clones the
repository on the host, checks out the requested ref (or the default branch),
and discovers the Dev Container configuration there. Later starts reuse that
checkout and its edits.

```sh
sshpod up myproject --provider local
sshpod up git@github.com:example/infra.git --provider vm
sshpod up git@github.com:example/infra.git --provider vm --name infra-review --ref feature/vault
```

Repeated `up` reuses a running container, resumes any incomplete lifecycle hook
or dotfiles installer, and checks the container's creation fingerprint. If the
creation settings changed, `up` stops and keeps the existing container so you
can revert the change or run [`rebuild`](#rebuild). Progress goes to stderr; see
[Troubleshooting](/troubleshooting#progress-and-verbosity).

### `down`

Stop a workspace without deleting it.

```sh
sshpod down <workspace> [--provider <name>]
```

The writable container layer, checkout, and named volumes survive for the next
`up`. For a [Compose workspace](/compose), `down` stops the whole project.

### `rebuild`

Replace a managed container with one built from its selected configuration.

```sh
sshpod rebuild <workspace> [--provider <name>]
```

`rebuild` always prepares the image again, including when only Dockerfile
build-context files changed. It keeps the original container until the
replacement starts and finishes its creation and start hooks:

- A failed build leaves the original container untouched.
- A failed replacement restores the original container and its previous run state.
- A successful replacement discards the old writable layer and keeps the
  checkout and named volumes.
- If a rebuild is interrupted, rerun the same command. It either restores the
  original container or finishes cleaning up a committed replacement.

### `delete`

Remove the workspace container and its target binding.

```sh
sshpod delete <workspace> [--provider <name>]
```

The writable container layer is discarded. Bind-mounted files, the provider
checkout, named volumes, and the workspace's other targets are kept. If the
container is already missing, `delete` clears the remaining binding.

### `status`

Inspect one workspace target.

```sh
sshpod status <workspace> [--provider <name>] [--output text|json]
```

Shows the provider, container, Podman state, checkout, Git ref, selected
configuration, and any incomplete setup. When setup is pending, `status` prints
the command that resumes it. If the SSH host is unreachable, the saved target
details are still reported.

### `logs`

Read the latest provisioning log for a workspace target.

```sh
sshpod logs <workspace> [--provider <name>]
```

The log holds timestamped stages, hook outcomes, and failure summaries of the
latest `up` or `rebuild`, including attempts that failed before the target was
saved. It is stored locally, so it works while the SSH host is offline or after
the workspace was deleted. See [Troubleshooting](/troubleshooting#provisioning-logs).

## Sessions

### `ssh`

Open an interactive shell in a running workspace.

```sh
sshpod ssh <workspace> [--provider <name>] [--start] [--env <NAME[=VALUE]>]... [--env-file <path>]...
```

| Flag | Meaning |
| --- | --- |
| `--start` | Start or resume the configured target and finish pending setup before attaching. |
| `--env <NAME[=VALUE]>` | Set a variable for this session, or inherit `NAME` from the client. Repeatable. |
| `--env-file <PATH>` | Read literal `NAME=VALUE` lines from a local file. Repeatable. |

sshpod tries the container's executable `$SHELL`, then Bash, then `/bin/sh`,
and runs `postAttachCommand` before the shell. It uses the configured
`workspaceFolder`, `remoteEnv`, and `remoteUser`.

### `exec`

Run a command in a running workspace.

```sh
sshpod exec <workspace> [--provider <name>] [--env <NAME[=VALUE]>]... [--env-file <path>]... -- <command>...
```

Runs the UTF-8 arguments after `--` directly in the container. `exec` inherits
stdin, stdout, and stderr and returns the command's exit status. Pipes carry
binary data; when all three descriptors are terminals, sshpod allocates a PTY.
Unlike `ssh`, `exec` does not run `postAttachCommand`.

```sh
sshpod exec myproject --provider local -- cargo test --offline
sshpod exec myproject --provider vm --env APP_MODE=debug -- printenv APP_MODE
```

#### Session environment

Values are passed without shell expansion. Later files override earlier files,
and command-line assignments override files and the project's `remoteEnv`.
Overrides apply only to that session and its attach hook; the saved
configuration and container creation settings are unaffected. Env files use
`NAME=VALUE` lines, blank lines, and `#` comments.

### `forward`

Forward container TCP ports on local IPv4 loopback until interrupted with Ctrl-C.

```sh
sshpod forward <workspace> [--provider <name>] [--close-wait <seconds>] [[LOCAL:]REMOTE]
```

| Argument / Flag | Meaning |
| --- | --- |
| `[LOCAL:]REMOTE` | Optional explicit mapping (`18080:8080` or `8080`). `0:8080` picks a free local port. Omit to forward the project's `forwardPorts`. |
| `--close-wait <SECONDS>` | Allow `1`–`30` seconds for a reply after TCP half-close (`socat` only; default `2`). |

The container image needs `socat` or BusyBox `nc`. Each connection runs the
relay inside the container as the session user, so services may bind only to
loopback. Listening addresses are printed on stderr. Each session allows up to
64 bindings and 64 active streams.

- An **explicit mapping** requires the requested local port (unless `0` is given).
- **Declared `forwardPorts`** fall back to a free local port on a conflict unless
  `requireLocalPort` is `true` in `portsAttributes` / `otherPortsAttributes`.

```sh
sshpod forward myproject --provider vm 18080:8080   # http://127.0.0.1:18080
sshpod forward myproject --provider vm              # all declared forwardPorts
sshpod forward myproject --close-wait 10 18080:8080
```

### `ssh-config`

Print an OpenSSH `Host` entry that relays to an SSH server inside the workspace,
for OpenSSH clients and editors with Remote SSH support.

```sh
sshpod ssh-config <workspace> [--provider <name>] [--port <port>] [--user <user>] [--check] [--forward-agent]
```

| Flag | Meaning |
| --- | --- |
| `--port <PORT>` | SSH server port inside the container (default `22`). |
| `--user <USER>` | OpenSSH login user inside the workspace. |
| `--check` | Verify that the relay receives an SSH identification line before printing. |
| `--forward-agent` | Emit `ForwardAgent yes` instead of the default `ForwardAgent no`. |

See [OpenSSH and editors](/openssh) for setup and agent forwarding.

### `customizations`

Print resolved project tool customizations as JSON.

```sh
sshpod customizations <workspace> [--provider <name>] [--tool <name>]
```

`--tool vscode` prints only that namespace; omit it to print all of them.
Supported Dev Container variables, including `${devcontainerId}`, are resolved.
The command does not invoke the tool and works while the container is stopped.

## Providers and diagnostics

### `provider`

Manage local and SSH providers. A subcommand is required.

```sh
sshpod provider list [--output text|json]
sshpod provider add <name> --type <local|ssh> [--host <host>] [--podman <command>] [--ssh-arg <arg>]...
sshpod provider delete <name>
```

| Flag | Meaning |
| --- | --- |
| `--type <local\|ssh>` | Required. Run Podman on this machine or on an OpenSSH host. |
| `--host <SSH_CONFIG_HOST>` | OpenSSH host, `user@host`, or `~/.ssh/config` alias. Required for `ssh`; rejected for `local`. |
| `--podman <COMMAND>` | Podman-compatible executable or path. Defaults to `podman`. |
| `--ssh-arg <ARG>` | OpenSSH argument to store; repeatable, leading hyphens allowed (`--ssh-arg=-i --ssh-arg=/path/to/key`). Rejected for `local`. |

`provider delete` removes the provider and its workspace target bindings. Its
containers and source directories are left in place.

### `doctor`

Check local Podman or a configured provider.

```sh
sshpod doctor
sshpod doctor --provider vm
sshpod doctor --provider vm --output json
```

Plain `doctor` reports the local Podman version. With `--provider`, it checks
the configured Podman executable and runtime and, for SSH providers,
non-interactive authentication, Git, and the utilities used for remote
checkouts. Optional tools such as the Dev Container CLI appear as skipped. A
failed required check returns a nonzero exit status.

### `check`

Check the current checkout's Dev Container settings without starting anything.

```sh
sshpod check
sshpod check --config .devcontainer/rust/devcontainer.json
sshpod check --provider vm
```

`check` runs the same static checks as `up`, reports all unsupported properties
together, and lists checks that need the provider. With `--provider`, it also
runs the provider readiness checks. It never clones, builds, or runs hooks.

## JSON output

`list`, `status`, `provider list`, and `doctor` accept `--output json` and print
one JSON value to stdout; progress and errors stay on stderr.

```sh
sshpod list --output json | jq '.[] | .workspace'
sshpod status demo --provider vm --output json | jq '{state, setup}'
sshpod provider list --output json | jq '.[] | select(.type == "ssh")'
sshpod doctor --provider vm --output json | jq '.checks[] | select(.status == "fail")'
```

- `list`: array of `{workspace, targets}`; each target has `provider`, `state`,
  `source`, and `setup_pending`.
- `status`: `workspace`, `provider`, `container`, `state`, `source`,
  `devcontainer`, `git_ref`, `pending_hook`, and `setup` (`complete`,
  `pending-hooks`, or `interrupted-rebuild`).
- `provider list`: `name`, `type`, `host` (null for local), `podman`, `default`.
- `doctor`: `podman_version`, or with `--provider`, `provider` and `checks`
  (`check`, `status` as `pass`, `fail`, or `skip`, and `detail`).

Git URL credentials, query strings, and fragments are removed from reported sources.

## Environment variables

| Variable | Effect |
| --- | --- |
| `SSHPOD_LOG_LEVEL` | Progress threshold: `emerg`, `alert`, `crit`, `error`, `warn`, `notice`, `info` (default), or `debug`. |
| `NO_COLOR` | Print plain progress labels without color. |
| `XDG_CONFIG_HOME` | Base directory of `sshpod/config.yaml` (falls back to `~/.config`). |

## Version

```sh
sshpod -V          # package version
sshpod --version   # also the nine-character source commit and date
```
