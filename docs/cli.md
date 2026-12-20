# CLI reference

```text
# Workspaces
sshpod [list] [--output text|json]
sshpod up <workspace> [--provider <name>] [--config <path>] [--repo <url>] [--ref <ref>] [--subdir <path>] [--allow <setting>]... [--forward-agent | --no-forward-agent]
sshpod up <git-url> [--provider <name>] [--config <path>] [--name <workspace>] [--ref <ref>] [--subdir <path>] [--allow <setting>]... [--forward-agent | --no-forward-agent]
sshpod down <workspace> [--provider <name>]
sshpod rebuild <workspace> [--provider <name>] [--allow <setting>]... [--forward-agent | --no-forward-agent]
sshpod delete <workspace> [--provider <name>] [--purge [--force]]
sshpod status <workspace> [--provider <name>] [--health] [--secrets] [--output text|json]
sshpod monitor <workspace> [--provider <name>] [--once] [--output text|json] [--interval <seconds>] [--memory-threshold <pct>] [--cpu-threshold <pct>] [--disk-threshold <pct>] [--inode-threshold <pct>] [--herdr-machine <id-or-label>] [--herdr-workspace <id>]
sshpod logs <workspace> [--provider <name>]
sshpod pull <workspace> [--provider <name>] [--allow <setting>]... [--ref <branch>] [--forward-agent | --no-forward-agent]

# Sessions
sshpod ssh <workspace> [--provider <name>] [--start | --recover] [--forward-agent | --no-forward-agent] [--git-identity] [--env <NAME[=VALUE]>]... [--env-file <path>]...
sshpod exec <workspace> [--provider <name>] [--recover] [--forward-agent | --no-forward-agent] [--git-identity] [--env <NAME[=VALUE]>]... [--env-file <path>]... -- <command>...
sshpod secret put|rm|map|unmap|maps <workspace> ...
sshpod forward <workspace> [--provider <name>] [--close-wait <seconds>] [[LOCAL:]REMOTE]
sshpod ssh-config <workspace> [--provider <name>] [--stdio [--sshd-config <path>] | --sshpod-agent | --port <port>] [--user <user>] [--check] [--forward-agent | --no-forward-agent] [--authorize-agent] [--authorize-key <path>]... [--file <path> | --stdout]
sshpod ssh-config <workspace> --remove [--provider <name>] [--file <path>]
sshpod ssh-config --verify <workspace> [--provider <name>] [--file <path>]
sshpod ssh-config --refresh [--file <path>]
sshpod customizations <workspace> [--provider <name>] [--tool <name>]

# Providers and diagnostics
sshpod provider list [--output text|json]
sshpod provider show <name> [--check] [--output text|json]
sshpod provider add <name> --type local [--podman <command>]
sshpod provider add <name> --type ssh --host <ssh-config-host> [--podman <command>] [--ssh-arg <arg>]...
sshpod provider delete <name>
sshpod doctor [--provider <name>] [--output text|json]
sshpod check [--provider <name>] [--config <path>]
```

The command surface is intentionally small. `sshpod` with no subcommand is
equivalent to `sshpod list`; an unknown subcommand is an error. Pass `-h` for a
short summary or `--help` on any command for its options. `sshpod help <command>`
is also available. Output defaults to human-readable text;
`--output` accepts `text` or `json` where listed.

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
sshpod up <workspace> [--provider <name>] [--config <path>] [--repo <url>] [--ref <ref>] [--subdir <path>] [--allow <setting>]... [--forward-agent | --no-forward-agent]
sshpod up <git-url>   [--provider <name>] [--config <path>] [--name <workspace>] [--ref <ref>] [--subdir <path>] [--allow <setting>]... [--forward-agent | --no-forward-agent]
```

| Argument / Flag | Meaning |
| --- | --- |
| `<WORKSPACE_OR_URL>` | A workspace name, or a Git URL to clone into a managed checkout on a local or SSH provider. A URL supplies the workspace name from the repository basename. |
| `--provider <NAME>` | Provider target to use. |
| `--config <PATH>` | Select a discovered `devcontainer.json` by workspace-relative path. Saved with the target. |
| `--repo <URL>` | Git repository to clone into a managed checkout on a local or SSH provider. On SSH, defaults to the current checkout's `remote.origin.url`. |
| `--name <WORKSPACE>` | Workspace name when the positional argument is a Git URL. Use it to create several targets from one repository. |
| `--ref <REF>` | Branch, tag, full commit ID, or published `refs/` name such as `refs/pull/123/head` for a new managed Git checkout. Defaults to the remote default branch. |
| `--subdir <PATH>` | Checkout-relative workspace root of a new managed Git checkout, such as `services/api`. Defaults to the checkout root; fixed once saved. |
| `--allow <SETTING>` | Approve one runtime setting for this invocation. Repeatable; requires explicit `--provider`. Never saved. |
| `--forward-agent`, `--no-forward-agent` | Override the provider's agent setting. Explicit forwarding enables the mount for a new container (standalone or Compose) and grants pending startup hooks and dotfiles access to the agent. |

On a local provider without a Git URL or `--repo`, the first `up` binds the
workspace name to the current directory and bind-mounts it. When given a Git URL
or `--repo` (on either a local or SSH provider), the first `up` clones the
repository into `~/.local/share/sshpod/workspaces/`, checks out the requested
ref (or the default branch), and discovers the Dev Container configuration
there. Later starts reuse that checkout and its edits. See
[Git refs, submodules, and subdirectories](/providers#how-a-remote-workspace-is-materialized)
for selection and checkout restrictions.

The clone and any initial ref fetch use the provider account's Git credentials.
`--forward-agent` enables the client agent inside the workspace after checkout.

```sh
sshpod up myproject --provider local
sshpod up https://example.com/project.git --provider local
sshpod up https://example.com/project.git --provider vm
sshpod up https://example.com/project.git --provider vm --name project-review --ref refs/pull/123/head
```

Repeated `up` reuses a running container, resumes any incomplete lifecycle hook
or dotfiles installer, and checks the container's creation fingerprint. If the
creation settings changed, `up` refuses to proceed and preserves the container
and its run state. See [creation drift](/devcontainer#configuration-changes-and-rebuilds)
for what the error shows. Revert the change or run [`rebuild`](#rebuild). Progress goes
to stderr; see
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
sshpod rebuild <workspace> [--provider <name>] [--allow <setting>]... [--forward-agent | --no-forward-agent]
```

Repeat `--allow <SETTING>` to combine one-run grants with the provider's
[approval list](/config#runtime-approvals); an explicit `--provider` is required.
Use `rebuild --forward-agent` to add the agent mount to an existing standalone workspace.
Compose uses `delete` followed by `up` to apply changes.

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
sshpod delete <workspace> [--provider <name>] [--purge [--force]]
```

The writable container layer is discarded. Bind-mounted files, the provider
checkout, named volumes, and the workspace's other targets are kept. If the
container is already missing, `delete` clears the remaining binding.

`--purge` also removes the managed Git checkout of a standalone local or SSH
workspace, but only when sshpod cloned it itself (it holds the checkout's
creation receipt) and the checkout is ordinary. sshpod keeps the checkout, and
says why, when it was reused or supplied by you (including directory-bound local
workspaces), belongs to a Compose workspace, is used by another container or
binding, or contains unreadable directories, special files, nested mounts,
linked worktrees or extra Git directories. Volumes are always kept.
Checkout purge requires `python3` and `timeout` on the provider's PATH.
`doctor --provider` reports whether `python3` is available.

Uncommitted, unpushed or unverifiable work needs you to type `yes` at the
terminal; without a terminal the purge stops. `--force` skips only that Git
check. sshpod cannot see hand-made host bind mounts or symlinks that point into
the checkout from elsewhere: **purge deletes the checkout directory like
`rm -r`, so do not point other tools into it.** An interrupted purge is resumed
by running the same `delete --purge` command again; `status` shows it.

### `status`

Inspect one workspace target.

```sh
sshpod status <workspace> [--provider <name>] [--health] [--secrets] [--output text|json]
```

Shows the provider, container, Podman state, checkout, Git ref, selected
configuration, subdirectory, session user and mapping, observed runtime settings,
requested and observed published ports, and any incomplete setup. Running
containers also report start time, estimated uptime, and health when available.
For a managed clone created without `--ref`, the text report shows
`Git ref: none recorded` alongside the checked-out branch. Use `pull --ref BRANCH`
to record the checked-out branch.
The JSON field `agent_mount` reports whether the recorded agent directory is
mounted, or `null` when unavailable. A live session is not required.
`--health` opts into collecting a validated v1 cgroup v2 memory/CPU and
workspace disk/inode snapshot with [`sshpod-agent`](https://github.com/sshpod/agent)
(adding `workspace_health` in `--output json`, or `unavailable`/`null` when the
container is not running); plain `status` remains zero-agent.
`--secrets` adds one container probe that lists published [session secrets](/secrets)
(targets, file names and age, never contents); plain `status` does not probe for them.
When setup is pending, `status` prints the command that resumes it. If the SSH
host is unreachable, the saved target
details are still reported.

### `monitor`

Stream workspace resource health and pressure alerts using the optional,
pinned [`sshpod-agent`](https://github.com/sshpod/agent) binary inside a
running workspace container. Works alongside native OpenSSH (`--stdio`),
`--sshpod-agent`, or plain `sshpod ssh`.

```sh
sshpod monitor <workspace> [--provider <name>] [--once] [--output text|json] \
  [--interval <seconds>] [--memory-threshold <pct>] [--cpu-threshold <pct>] \
  [--disk-threshold <pct>] [--inode-threshold <pct>] \
  [--herdr-machine <id-or-label>] [--herdr-workspace <id>]
```

| Flag | Meaning |
| --- | --- |
| `--once` | Take a baseline and report one sample, then exit. |
| `--output text\|json` | Emit human-readable text or one v1 JSON sample per line (NDJSON). |
| `--interval <SECONDS>` | Sampling interval (`1`–`3600` seconds; agent default `5`). |
| `--memory-threshold <PERCENT>` | Alert threshold (`1`–`100`) as a share of the workspace memory limit or provider memory if unlimited. |
| `--cpu-threshold <PERCENT>` | Alert threshold (`1`–`100`) as a share of the workspace CPU quota or provider CPUs if unlimited. |
| `--disk-threshold <PERCENT>` | Alert threshold (`1`–`100`) for usable workspace disk space. |
| `--inode-threshold <PERCENT>` | Alert threshold (`1`–`100`) for usable workspace inodes. |
| `--herdr-machine <ID_OR_LABEL>` | Route debounced `sshpod:health` pressure notifications to a saved Herdr machine. |
| `--herdr-workspace <ID>` | Publish short-lived `sshpod:health` resource tokens (and alerts) to a Herdr workspace. |

The default pressure threshold is 90% for each metric. The `Disk:` and
`Inodes:` rows use the same unquoted format as `status --health`.
Text quotes the `Workspace folder:` path and shows `Disk pressure:` and
`Inode pressure:` when those metrics are available.
Memory usage and pressure use the cgroup v2 working
set, which subtracts inactive file cache from the total memory charge. JSON
retains both `memory.current_bytes` and `memory.inactive_file_bytes`. CPU is shown
as a rate in cores between samples. If a workspace has no memory or CPU limit,
the CLI compares its usage with the provider's total memory or logical CPUs
when available. It says when the host capacity is unavailable. JSON retains the
raw counters and includes `host_capacity` and `cpu_usage_hundredths_of_a_core`.
Herdr reporting comes from the pinned agent and uses its container limits.

### `logs`

Read the latest provisioning log for a workspace target.

```sh
sshpod logs <workspace> [--provider <name>]
```

The log holds timestamped stages, hook outcomes, and failure summaries of the
latest `up` or `rebuild`, including attempts that failed before the target was
saved. It is stored locally, so it works while the SSH host is offline or after
the workspace was deleted. See [Troubleshooting](/troubleshooting#provisioning-logs).

### `pull`

Fast-forward a running managed Git workspace checkout.

```sh
sshpod pull <workspace> [--provider <name>] [--allow <setting>]... [--ref <branch>] [--forward-agent | --no-forward-agent]
```

Pass `--forward-agent` (or configure `forwardAgent: true` on the provider) to
fast-forward private SSH Git checkouts using the filtered agent relay; pass
`--no-forward-agent` to disable forwarding for one invocation. A failed fetch
from an SSH remote with no forwarded agent suggests retrying with
`--forward-agent`.

Git runs in the container as the workspace user. The command requires the
provider-managed checkout mounted read-write, with no overlapping mounts
inside it. It verifies the stored origin, fetches the current branch's upstream,
and fast-forwards only a clean checkout without losing local commits or ignored
files. Detached or diverged branches require manual Git work. Wait for other
checkout writers before pulling.

Pull checks runtime and recorded Feature requests against provider grants and
any repeatable `--allow SETTING` grants for this invocation. Temporary grants
require an explicit `--provider`. For example:

```sh
sshpod pull demo --provider vm --allow selinux-label-disable
```

Use `--ref BRANCH` to record the current checked-out branch for the workspace
after a successful update. For a `--subdir` target, mount the whole checkout
read-write so pull can update the entire repository. Pull also checks the
published-port configuration when `appPort` is requested.
After changes to creation settings, run `up` to check for drift before rebuilding.
If forced termination leaves a lock, the next pull names
`.git/sshpod-pull.lock` in the checkout. Confirm that no pull is active before
removing the empty directory. If the lock directory could not be created, the
message points to the permissions of `.git`. If the workspace is missing or
stopped, the error gives the `sshpod up` command for the selected target.

## Sessions

### `ssh`

Open an interactive shell in a running workspace.

```sh
sshpod ssh <workspace> [--provider <name>] [--start | --recover] [--forward-agent | --no-forward-agent] [--git-identity] [--env <NAME[=VALUE]>]... [--env-file <path>]...
```

| Flag | Meaning |
| --- | --- |
| `--forward-agent`, `--no-forward-agent` | Override the provider's session forwarding default. Explicit forwarding also enables the agent for the attach hook and, with `--start`, pending startup hooks and dotfiles. |
| `--git-identity` | Supply the client's `user.name` and `user.email` for this session when the workspace does not configure them. See [Git identity](/openssh#git-identity-for-ssh-and-exec). |
| `--start` | Start or resume the configured target and finish pending setup before attaching. |
| `--env <NAME[=VALUE]>` | Set a variable for this session, or inherit `NAME` from the client. Repeatable. |
| `--env-file <PATH>` | Read literal `NAME=VALUE` lines from a local file. Repeatable. |
| `--recover` | Enter a running container (standalone with automatic mapping, or Compose created with an explicit non-root numeric user) after a configuration parse/validation failure using its recorded session user and folder; skips project session settings and attach hooks. Cannot combine with `--start`. |

sshpod tries the container's executable `$SHELL`, then Bash, then `/bin/sh`,
and runs `postAttachCommand` before an ordinary shell. It uses the configured
workspace folder, session user, and environment; see [user environment probing](/openssh#user-environment-probe)
and [recovery restrictions](/openssh#recovery-sessions). `--start` uses provider
approval grants only and skips startup hooks when a running target is already
complete.

### `exec`

Run a command in a running workspace.

```sh
sshpod exec <workspace> [--provider <name>] [--recover] [--forward-agent | --no-forward-agent] [--git-identity] [--env <NAME[=VALUE]>]... [--env-file <path>]... -- <command>...
```

Runs the UTF-8 arguments after `--` directly in the container. `exec` inherits
stdin, stdout, and stderr and returns the command's exit status. Pipes carry
binary data; when stdin and stdout are terminals, sshpod allocates a PTY even if
stderr is redirected. Unlike `ssh`, `exec` does not run `postAttachCommand`.
`--env`, `--env-file`, `--git-identity`,
and `--recover` have the same meanings as for `ssh`. Use `--forward-agent`
or `--no-forward-agent` to override the provider setting for this command.
See [client agent forwarding](/openssh#client-agent-in-workspace-commands). SSH provider `exec` does
not apply probed environment values; see [session behavior](/openssh#user-environment-probe).

```sh
sshpod exec myproject --provider local -- cargo test --offline
sshpod exec myproject --provider vm --env APP_MODE=debug -- printenv APP_MODE
```

#### Interrupting a command

On a local provider with Podman older than 6.2, `SIGINT` or `SIGTERM` can
stop `sshpod exec` without a PTY while the command keeps running in the
container. Podman 6.2 added signal forwarding for attached `podman exec`
sessions. See the [Podman 6.2 release notes](https://github.com/podman-container-tools/podman/releases/tag/v6.2.0).

To stop a command that is still running, use `sshpod status` to find the
container name and run `podman top <container> pid args` on the provider host.
Verify the command's container PID, then signal it from another session on
the same workspace and provider. This example uses PID `1234`.

```sh
sshpod exec myproject --provider local -- sh -c 'kill -TERM "$1"' sh 1234
```

For scripts, run `timeout` inside the container if the image provides it.
For example, run `sshpod exec myproject -- timeout 5m ./task`.

#### Session environment

Values are passed without shell expansion. Later files override earlier files,
and command-line assignments override files and the project's `remoteEnv`.
Overrides apply only to that session and its attach hook; the saved
configuration and container creation settings are unaffected. Env files use
`NAME=VALUE` lines, blank lines, and `#` comments. Workspace identity variables
cannot be overridden. Values use private files for hooks and local sessions,
with [documented SSH and value-size exceptions](/openssh#environment-transport).

### `secret`

Publish or remove [session secrets](/secrets) on a running workspace's tmpfs.

```sh
sshpod secret put <workspace> <client-path>... --to <container-dir> [--provider <name>]
sshpod secret rm <workspace> --to <container-dir> [--provider <name>]
sshpod secret map <workspace> <client-file> --to <container-path> [--provider <name>]
sshpod secret unmap <workspace> --to <container-path> [--provider <name>]
sshpod secret maps <workspace> [--provider <name>]
```

`put` streams 1 to 64 regular files (up to 1 MiB combined) into a verified
container tmpfs and atomically replaces the managed link at `--to` with the new
set. `rm` removes that link and its files. Both commands confirm the destination
on success, and `put` includes the number of files published. They operate on
a running workspace without invoking lifecycle hooks.

`map`, `unmap` and `maps` manage [automatic mappings](/secrets#automatic-mappings)
in your sshpod configuration, paths only. `maps` and `unmap` work offline, and
`map` works offline for standalone workspaces; for Compose, `map` verifies the
dedicated `/run/sshpod-secrets` tmpfs on the running workspace service without
sending file contents. sshpod then delivers the mapped files on every `up`,
`rebuild` and `ssh --start`, before lifecycle hooks run.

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
64 bindings and 64 active streams. Host networking, joined namespaces, and
unavailable network observations are refused before listening. `forwardPorts`
is independent of [`appPort`](/devcontainer#published-ports), which publishes
on the provider and creates no client tunnel.

- An **explicit mapping** requires the requested local port (unless `0` is given).
- **Declared `forwardPorts`** fall back to a free local port on a conflict unless
  `requireLocalPort` is `true` in `portsAttributes` / `otherPortsAttributes`.

```sh
sshpod forward myproject --provider vm 18080:8080
sshpod forward myproject --provider vm              # all declared forwardPorts
sshpod forward myproject --close-wait 10 18080:8080
```

### `ssh-config`

Manage or print an OpenSSH `Host` entry for an OpenSSH server inside the
workspace, for OpenSSH clients, [Herdr](https://herdr.dev), and editors with
Remote SSH support. Defaults to native `--stdio` (`sshd -i`) and writes a
managed `# sshpod Start <alias>` / `# sshpod End <alias>` block into
`~/.ssh/sshpod` (or `sshConfigPath` in [`config.yaml`](/config)).

```sh
sshpod ssh-config <workspace> [--provider <name>] [--stdio [--sshd-config <path>] | --sshpod-agent | --port <port>] [--user <user>] [--check] [--forward-agent | --no-forward-agent] [--authorize-agent] [--authorize-key <path>]... [--file <path> | --stdout]
sshpod ssh-config <workspace> --remove [--provider <name>] [--file <path>]
sshpod ssh-config --verify <workspace> [--provider <name>] [--file <path>]
sshpod ssh-config --refresh [--file <path>]
```

| Flag | Meaning |
| --- | --- |
| `--stdio` | Select native OpenSSH, the default for a new entry. Run `sshd -i` directly over container stdin/stdout. Needs `openssh-server` in the image; no background daemon, `socat`, or TCP port required. Conflicts with `--port` and `--sshpod-agent`. |
| `--sshd-config <PATH>` | Absolute container path to a custom `sshd_config` (uses `--stdio`). |
| `--sshpod-agent` | Opt-in embedded SSH fallback for minimal images without `openssh-server`. Stages the pinned, SHA-256-verified `sshpod-agent` binary on demand and shares the same Host alias, host-key path, and `authorized_keys` contract as `--stdio`. Conflicts with `--stdio`, `--sshd-config`, and `--port`. |
| `--port <PORT>` | Relay to an SSH server already listening on this container loopback port (requires `socat` or BusyBox `nc` and an isolated network namespace). Conflicts with `--stdio` and `--sshpod-agent`. |
| `--user <USER>` | OpenSSH login user inside the workspace. When omitted, `--check` and the authorization flags try to detect the session user for an entry without a saved `User`. |
| `--check` | Verify that the OpenSSH connection receives an SSH identification line before writing or printing. |
| `--forward-agent`, `--no-forward-agent` | Enable or disable agent forwarding for an OpenSSH host entry. |
| `--verify` | Check an existing entry and probe the workspace read-only. |
| `--refresh` | Repair the executable path in managed entries. Use `--file` to scope the repair. |
| `--authorize-agent` | Validate public keys from the client's SSH agent (`ssh-add -L`) and merge them atomically into the workspace user's `~/.ssh/authorized_keys`. |
| `--authorize-key <PATH>` | Validate a local `.pub` file and merge it into `~/.ssh/authorized_keys`. Repeatable. |
| `--file <PATH>` | Select a managed file. sshpod remembers explicit destinations on write. |
| `--stdout` | Print a raw `Host` entry to stdout. |
| `--remove` | Remove this workspace's managed block from `~/.ssh/sshpod` (or `--file <PATH>`). |

Existing entries keep omitted settings. Use `--check` to probe while writing
or printing an entry. Use `--verify` for a read-only probe of an existing entry.
Authorization flags are one-time operations. They install keys for the
workspace session user. Successful installation prints an
`Authorized` line with the number and source of keys, even when the managed
entry is unchanged and reported as `Kept`. With `--stdout`, the confirmation
and any user detection report go to stderr.

See [OpenSSH and editors](/openssh) for persistent host keys and agent forwarding.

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
sshpod provider show <name> [--check] [--output text|json]
sshpod provider add <name> --type <local|ssh> [--host <host>] [--podman <command>] [--ssh-arg <arg>]...
sshpod provider delete <name>
```

| Flag | Meaning |
| --- | --- |
| `--type <local\|ssh>` | Required. Run Podman on this machine or on an OpenSSH host. |
| `--host <SSH_CONFIG_HOST>` | OpenSSH host, `user@host`, or `~/.ssh/config` alias. Required for `ssh`; rejected for `local`. |
| `--podman <COMMAND>` | Podman-compatible executable or path. Defaults to `podman`. |
| `--ssh-arg <ARG>` | OpenSSH argument to store; repeatable, leading hyphens allowed (`--ssh-arg=-o --ssh-arg=ConnectTimeout=20`). Rejected for `local`. |

`provider show` displays the provider's configured `restart` policy and other
settings. Add `--check` for the same readiness checks as `doctor --provider`.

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
checkouts. The optional `Dev Container CLI` (for Feature builds) and `Python 3`
(for `delete --purge`) checks pass when the tool is available and show `skip`
when it is missing. A failed required check returns a nonzero exit status.
Rootless mode, subordinate UID/GID mappings, SELinux, host capacity, and available login-lingering facts
are also reported. When a provider opts into `restart: unless-stopped`,
doctor reports both `Podman restart service` enablement and `Podman unless-stopped`
support in the installed unit. Advisory `warn` rows do not fail. See [provider readiness](/troubleshooting#provider-readiness).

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
Approval requirements are advisory here; creation enforces them. The report also
covers local Feature runtime requests, effective `userEnvProbe`, accepted
`waitFor`, `appPort`, host requirement warnings, SSH subdirectory selection,
and multiline `remoteEnv` values that native OpenSSH stdio will skip.

## JSON output

`list`, `status`, `provider list`, `provider show`, and `doctor` print one
JSON value to stdout with `--output json`. `monitor` prints one JSON object
per sample. Progress and errors stay on stderr.

```sh
sshpod list --output json | jq '.[] | .workspace'
sshpod status demo --provider vm --output json | jq '{state, setup}'
sshpod provider list --output json | jq '.[] | select(.type == "ssh")'
sshpod doctor --provider vm --output json | jq '.checks[] | select(.status == "fail")'
```

- `list`: array of `{workspace, targets}`; each target has `provider`, `state`,
  `source`, and `setup_pending`.
- `provider list`: array of objects with `name`, `type`, `host` (null for local),
  `podman`, `allow` (canonical provider grants), `restart` (`no` or
  `unless-stopped`), and `default`.
- `provider show`: selected provider settings including `restart`, effective
  SSH settings when available, and configured workspace targets. The
  `doctor` field contains readiness checks and facts with `--check`.
- `doctor`: `podman_version`, or with `--provider`, `provider`, `checks`,
  `facts`, and `runtime`. Checks have `check`, `status` (`pass`, `warn`, `fail`,
  or `skip`), and `detail`. Required failures still produce JSON and exit nonzero;
  warnings do not.

Provider `facts` contains `cpus`, `memory_bytes`, and `available_storage_bytes`.
`runtime` contains `rootless`, `uid_mappings`, `gid_mappings`, `selinux_enabled`,
and `selinux_mode` (`enforcing`, `permissive`, or `disabled`). Mapping entries
have `container_id`, `host_id`, and `size`. Unknown facts are `null`; unknown
or unreported mappings are `null`, while an observed empty list is `[]`.

### Status fields

| Fields | Meaning |
| --- | --- |
| `workspace`, `provider`, `container`, `state`, `source` | Target identity and state; the same state names as `list` |
| `devcontainer`, `git_ref`, `pending_hook`, `setup` | Selected configuration, requested ref, pending hook; setup is `complete`, `pending-hooks`, `interrupted-rebuild`, or `pending-purge` |
| `git_checkout_ref`, `git_branch`, `git_remote_ref`, `git_warnings` | Recorded typed ref, current branch, observed origin ref, and ref warnings. `git_ref` and `git_checkout_ref` are `null` for a clone without a recorded ref. |
| `subdir`, `subdir_error` | Saved subdirectory and verification error, if any; a configuration failure can preserve known container state |
| `remote_user`, `remote_user_source`, `image_metadata` | Effective session user and source (`project`, `image metadata`, `default`, or `automatic mapping`); metadata is `recorded`, `legacy`, or `unavailable` |
| `user_mapping` | `recorded`, `observed`, and `mismatch`; unknown or incomparable information is `null` |
| `security_options`, `observed_capability_additions`, `network_mode` | Observed runtime settings, including for stopped containers; unavailable values are `null`, not inferred from configuration or grants |
| `recorded_raw_run_args` | Ordered option names recorded at creation, never values; `[]` for a new container without raw options, `null` for missing or invalid records |
| `requested_ports` | Canonical requested `appPort` mappings; `[]` for none, `null` if unavailable or Compose |
| `published_ports` | Observed running-container bindings; `[]` for none, `null` for stopped, unavailable, or Compose containers |
| `workspace_health` | Only with `--health`. The validated memory, CPU, disk and inode snapshot, or `null` when unavailable. |
| `secrets`, `secrets_skipped`, `secrets_incomplete` | Only with `--secrets`: one object per published generation with `path`, `entries`, `current`, `published_at` (Unix seconds) and `age_seconds`; `null` when unavailable. The flags mark skipped incomplete entries and mounts that could not be inspected |
| `started_at`, `uptime_seconds`, `health` | Running-container RFC 3339 start time, uptime estimated from the client clock, and Podman health; unavailable observations are `null` |

`user_mapping.recorded.state` is `auto`, `explicit`, `disabled`, `root`, or
`rootful`. An automatic record includes numeric `session` and `process`
UID/GID pairs, a `selector`, and its `origin` (`remoteUser`, `imageMetadata`,
`containerUser`, or `imageUser`). The observed namespace can report
`keep-id:uid=N,gid=N`; `mismatch` is null when it cannot be compared. Compose
has no mapping observations.

A published-port object has `host_ip`, `host_port`, `container_port`, `protocol`,
and `scope` (`loopback`, `wildcard`, or `other`). A wildcard binding can have a
null `host_ip`. Requested settings and recorded labels do not prove observed
effects or establish approval. Default capability additions may not be visible
in Podman's capability comparison.

Unknown network names and joined namespaces use fixed labels rather than raw
paths or identifiers. Source URLs omit user information, query strings, and
fragments. Saved target details remain available when an SSH provider is offline.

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
