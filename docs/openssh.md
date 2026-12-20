# OpenSSH and editors

`sshpod ssh` opens a shell in any running workspace without extra setup. When
you want an OpenSSH client, [Herdr](https://herdr.dev), or an editor
with Remote SSH support, use one of the workspace's OpenSSH transports.

<img class="d2-diagram d2-light" src="/openssh-flow.svg" alt="OpenSSH connection flows in sshpod: direct sshpod ssh/exec, recommended ProxyCommand ssh-proxy --stdio starting sshd -i with a persistent host-key volume, and legacy --port loopback relay" />
<img class="d2-diagram d2-dark" src="/openssh-flow-dark.svg" alt="OpenSSH connection flows in sshpod: direct sshpod ssh/exec, recommended ProxyCommand ssh-proxy --stdio starting sshd -i with a persistent host-key volume, and legacy --port loopback relay" />

Choose between three OpenSSH transports:

- **Native OpenSSH stdio (`--stdio`, default):** each connection starts
  `sshd -i` as the workspace user directly over container standard input and
  output. No background daemon, no `socat` or BusyBox `nc`, and no listening
  TCP port—works with `--network=host` on both local and SSH providers.
  `sshd -i` also forwards `SSHPOD`, `SSHPOD_WORKSPACE_ID`,
  `SSHPOD_WORKSPACE_UID`, `REMOTE_CONTAINERS`, and `SSHPOD_WORKSPACE_FOLDER`
  via `-o SetEnv=...` so shells, prompt tools, `direnv`, and Herdr see the same
  workspace identity as `sshpod ssh` without breaking `internal-sftp`.
- **Optional embedded SSH fallback (`--sshpod-agent`):** strictly opt-in
  fallback for minimal Linux images without `openssh-server`. Stages the
  version-pinned, `SHA256SUMS`-verified static musl
  [`sshpod-agent`](https://github.com/sshpod/agent) binary (`x86_64`/`aarch64`)
  on demand into a session-user `0700` directory and runs `sshpod-agent ssh-stdio`
  over container stdio, sharing the exact same host-key and `authorized_keys`
  contract as `--stdio`.
- **Loopback relay (`--port <PORT>`):** relays stdio via `socat` or BusyBox `nc`
  to an SSH daemon already listening on container loopback inside an isolated
  network namespace.

## Client agent in workspace commands

In a trusted workspace, `sshpod ssh` and `sshpod exec` can use your
client's SSH agent without an SSH server in the container. Enable the agent
mount when creating the workspace, then request forwarding for each session:

```sh
sshpod up demo --forward-agent
sshpod exec demo --forward-agent -- ssh-add -l
sshpod ssh demo --forward-agent
```

If the container already exists without the mount, `rebuild --forward-agent`
adds it and replaces the writable layer. Set `forwardAgent: true` in the
[provider configuration](/config#providers) to enable the mount and forward
sessions by default. Use `--no-forward-agent` to override that default.

Only an explicit `--forward-agent` on `up`, `rebuild`, or `ssh --start` gives
pending container startup hooks and the dotfiles installer a relay. On `ssh`,
the provider default forwards to the shell. Pass `--forward-agent` to give
`postAttachCommand` access too. Recovery sessions use the recorded mount and
follow the same forwarding rules. Builds, host initialization, and source
checkout do not receive the relay.

For Compose workspaces, pass `sshpod up --forward-agent` when creating the
workspace service so sshpod binds a private agent generation to that service
only; see [Compose workspace access](/compose#workspace-access-and-permissions).
Forwarding through an in-container SSH server uses the separate
[OpenSSH host entry](#agent-forwarding).

The client needs a responsive agent and a user-owned `XDG_RUNTIME_DIR` with
mode `0700`. SSH providers need Linux, Python 3, and remote Unix socket
forwarding. By default, the provider stores agent directories under its
user-owned `/run/user/<uid>` with mode `0700`. Standalone workspaces with
[automatic restart](/providers#recover-after-a-provider-reboot) use
`~/.sshpod-agent` on the provider when created or rebuilt with sshpod 0.9.2
or later. If Unix socket forwarding fails on an enforcing provider, see
[SELinux agent forwarding](/troubleshooting#selinux-agent-forwarding).

The relay permits only listing keys and signing. Any process in the workspace
can request signatures while a forwarded session is live, even if another
session opted out. Destination constraints (`ssh-add -h`) do not restrict
signing through the relay because it connects to the agent as a local client.

## Prepare the workspace

### Start OpenSSH over stdio (`--stdio`)

Install `openssh-server` **inside the workspace container** (either in your
`Dockerfile` or in `postCreateCommand`) and add your client public key to the
login user's `~/.ssh/authorized_keys` (`0600`, inside a `0700` `~/.ssh`
directory).

::: tip Required in the container image (no daemon needed)
`openssh-server` is only needed so `/usr/sbin/sshd` and `ssh-keygen` exist on
disk inside the container. You do **not** need to configure, enable, or start a
background `sshd` service, install `socat`/BusyBox `nc`, or publish a port—`sshpod`
runs `sshd -i` on demand per connection.
:::

::: code-group

```dockerfile [Debian / Ubuntu]
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssh-server \
 && rm -rf /var/lib/apt/lists/*
```

```dockerfile [Alpine]
RUN apk add --no-cache openssh-server
```

```dockerfile [Fedora / RHEL]
RUN dnf install -y openssh-server && dnf clean all
```

:::

If your `devcontainer.json` uses a stock `image` without a `Dockerfile`, install
`openssh-server` in `postCreateCommand` (for example
`sudo apt-get update && sudo apt-get install -y --no-install-recommends openssh-server`).

Use `--authorize-agent` to add public keys listed by your local agent, or
specify a client key with repeatable `--authorize-key PATH`. sshpod merges
validated keys into the workspace session user's authorized-key file.

```sh
sshpod ssh-config demo --provider vm --authorize-agent --check
```

By default `--stdio` runs `sshd -i` with public-key authentication only,
`internal-sftp`, agent forwarding support, and an Ed25519 host key generated
once in `${XDG_STATE_HOME:-$HOME/.local/state}/sshpod-sshd`. To keep the same
host identity across `sshpod rebuild` (so `known_hosts` and Herdr never hit a
changed key), mount a named volume at that directory in `devcontainer.json`:

```json
{
  "mounts": [
    "type=volume,source=demo-sshd-state,target=/home/developer/.local/state/sshpod-sshd"
  ]
}
```

Ensure the session user owns and can write to `/home/developer/.local`,
`.local/state`, and `sshpod-sshd` (for example in the `Dockerfile` or
`postCreateCommand`; see
[named volumes under non-root home directories](/devcontainer#named-volumes-under-non-root-home-directories)).
If your image uses a different home directory or sets `XDG_STATE_HOME`, adjust
the mount target to match.

To supply your own `sshd_config`, pass `--sshd-config /etc/ssh/workspace_sshd_config`
with an absolute path inside the container. In that mode the configuration file
and its host keys must be readable by the workspace session user, and your
project manages host-key persistence.

The default native stdio server preserves the workspace process's umask
when it launches `sshd`. The generated host key and any staged
`sshd_config` use mode `0600`.

The default native stdio server stages single-line `remoteEnv` values
privately. It skips multiline values and warns with each variable name, so the
workspace remains accessible with the remaining environment. `check` warns
about literal and locally resolved multiline values. `up` also checks values
resolved for the selected provider. For sensitive data, use
[session secrets](/secrets).

### Embedded SSH fallback without `openssh-server` (`--sshpod-agent`)

<img class="d2-diagram d2-light" src="/sshpod-agent-flow.svg" alt="sshpod 0.7.0 companion architecture: client verifies pinned SHA256SUMS, provider caches and stages sshpod-agent 0700 on demand, supporting default native OpenSSH --stdio, opt-in --sshpod-agent ssh-stdio sharing ~/.local/state/sshpod-sshd and ~/.ssh/authorized_keys, and independent status --health / monitor telemetry to Herdr" />
<img class="d2-diagram d2-dark" src="/sshpod-agent-flow-dark.svg" alt="sshpod 0.7.0 companion architecture: client verifies pinned SHA256SUMS, provider caches and stages sshpod-agent 0700 on demand, supporting default native OpenSSH --stdio, opt-in --sshpod-agent ssh-stdio sharing ~/.local/state/sshpod-sshd and ~/.ssh/authorized_keys, and independent status --health / monitor telemetry to Herdr" />

Native OpenSSH (`--stdio`) remains the default, zero-agent path. When a minimal
Linux image does not include `openssh-server`, opt into `--sshpod-agent`:

```sh
sshpod up demo --provider vm
sshpod ssh-config demo --provider vm --sshpod-agent --authorize-key ~/.ssh/id_ed25519.pub --check
```

`sshpod` verifies the pinned [`sshpod-agent`](https://github.com/sshpod/agent)
release (`0.1.2`, static Linux musl `x86_64` or `aarch64`) against its pinned
`SHA256SUMS`, tarball digest, and extracted ELF digest on the client, caches it
on the client and provider host, detects the container architecture (`uname -m`
with `podman image inspect` fallback), and stages it on demand into a private
`0700` directory owned by the session user (`XDG_STATE_HOME` / `~/.local/state`,
private `XDG_RUNTIME_DIR`, or an unpredictable ephemeral tmpfs cleaned up on
exit and signals). Nothing is ever downloaded from inside the container.

- **Shared SSH identity:** `--sshpod-agent` uses the exact same Host alias
  (`<workspace>.<provider>.sshpod`), `~/.local/state/sshpod-sshd/ssh_host_ed25519_key`,
  and `~/.ssh/authorized_keys` contract as `--stdio`. Switching a workspace
  between native OpenSSH and `--sshpod-agent` preserves `known_hosts` and
  Herdr reconnects.
- **Sessions & forwarding:** interactive shells and `exec` start natively in
  `SSHPOD_WORKSPACE_FOLDER` with `SSHPOD*` and `REMOTE_CONTAINERS` preserved,
  and support PTYs, SFTP, `--forward-agent`, `-L` local TCP forwarding, and
  `--network=host`.
- **Supported public keys:** `sshpod-agent` accepts bare Ed25519, RSA, and
  uncompressed NIST ECDSA (`nistp256`/`nistp384`/`nistp521`) keys. Security-key
  (`sk-*`) identities are rejected before writing `authorized_keys`; pass a
  compatible `.pub` file with `--authorize-key`.
- **Offline / mirror releases:** configure `sshpodAgent.releaseDir` or
  `sshpodAgent.releaseBaseUrl` in [`config.yaml`](/config#sshpodagent). Both
  enforce the same pinned SHA-256 verification.

### Relay to a running SSH server (`--port`)

Pass `--port <PORT>` (for example `--port 22`) to relay to an SSH server already
listening on container loopback instead of starting `sshd -i`. Configure the
listening daemon, login user, authorized keys, and persistent host keys in your
image or project setup. The container also needs `socat` or BusyBox `nc` for the
stdio relay. Keep host keys across rebuilds so clients do not see a changed key.

## Generate and manage a host entry

Add this line near the top of your OpenSSH client config, usually
`~/.ssh/config`. OpenSSH generally uses the first matching value.

```text
Include ~/.ssh/sshpod
```

`sshpod ssh-config` writes marked entries to `~/.ssh/sshpod` by default.
New directories use mode `0700` and the managed file uses mode `0600`.
Deleting a workspace also attempts to remove its managed entry. The client
config stays under your control. Use the reported alias in OpenSSH, Herdr, or your editor.
If entry cleanup fails after `delete`, sshpod reports a warning according to
`SSHPOD_LOG_LEVEL`. The workspace deletion still succeeds.

```sh
ssh demo.vm.sshpod
herdr machine add demo.vm.sshpod
```

Re-running `ssh-config` preserves the recorded login user, forwarding setting,
transport and other connection options unless you change them. A new entry uses
native stdio and `ForwardAgent no`. Use `--stdio` to select the default native
server again. Use `--remove` to remove the managed entry or `--stdout` to print
a raw snippet for your own configuration. An unchanged entry is reported as
`Kept` with its file path. If you authorize keys, sshpod also prints an
`Authorized` line with the number and source of the distinct keys, including
keys already present. With `--stdout`, that confirmation goes to stderr.

Use [`sshConfigPath`](/config#managed-openssh-files) for a different default or
`--file PATH` to select one file. Include that file from your OpenSSH client
config. sshpod remembers explicit destinations. A new file inherits the saved
connection settings and leaves the earlier copy in place. Remove a copy with
`--remove --file PATH`.

## Refresh or verify entries

```sh
sshpod ssh-config --refresh
sshpod ssh-config --verify demo --provider vm
```

sshpod records a verified absolute executable path and preserves a stable
symlink when available. Run the current sshpod through its normal `PATH` or
stable symlink and use `--refresh` to repair existing managed files after moving
or upgrading sshpod. This changes only executable paths in marked entries
in the default file and remembered destinations. Use `--refresh --file PATH`
for one file, including an older custom file that sshpod has yet to remember.
If a marked block cannot be parsed safely, sshpod reports the problem and
leaves that file intact.

`--verify` reads the saved entry, checks the recorded executable, and probes
the running workspace without changing files or authorizing keys. It checks
the banner for native stdio and loopback. Native stdio needs an existing host
key. For the embedded server, verify checks workspace access and applicable
keys and skips the banner because the server would need staging.

`--check` probes before writing or printing an entry. Both `--check` and
the authorization flags fill in a missing `User` when sshpod can resolve
the workspace session login. This works with native stdio, `--sshpod-agent`,
and `--port`, including entries printed with `--stdout`. An explicit
`--user` takes precedence over a saved `User`. If lookup fails, OpenSSH
uses its configured login name. Use your OpenSSH client to test a full
login with the client's host-key and authentication settings.

## Relay networking

The `--port` loopback relay requires an observed separate container network
namespace. `ssh-config --check` and `ssh-proxy --port` reject host networking,
namespace-path joins, container or pod joins, and unavailable network
observations before connecting. Named Compose networks remain usable. With host
networking, use `--stdio`, direct service access, or a separately configured
SSH tunnel. Ordinary `sshpod ssh` and `sshpod exec` also work through Podman
exec.

`--port` only selects the destination inside the container; it does not start an
SSH server or publish a port. `--port` and `--stdio` are mutually exclusive. An
unchecked `ssh-config` can print a loopback entry for a host-network container,
but that entry cannot relay to it.

## Agent forwarding

New entries default to `ForwardAgent no`. When Git or a signing tool inside
the workspace needs your SSH agent, load the key into your local agent and
enable forwarding. Use `--no-forward-agent` to turn forwarding off.

```sh
sshpod ssh-config demo --provider vm --forward-agent
ssh demo.vm.sshpod ssh-add -l
```

With forwarding enabled, the OpenSSH client and the container OpenSSH server
carry the agent connection for that session. Only enable it for workspaces you
trust to request signatures.

## Session environment for `ssh` and `exec`

For one-off values without an SSH server, pass them to `sshpod ssh` or
`sshpod exec`:

```sh
sshpod exec demo --provider vm --env APP_MODE=debug -- printenv APP_MODE
sshpod ssh demo --provider vm --env TERM --env-file ./local.env
```

`--env NAME` inherits the value from your client, which keeps secrets out of
shell history. Env files use literal `NAME=VALUE` lines with blank lines and `#`
comments, passed without shell expansion. Command-line values override files,
and both override the project's `remoteEnv` for that session only. Later files
override earlier files. The four [workspace identity variables](/troubleshooting#workspace-identity)
always keep the container's values; overrides are ignored with a warning.

Sessions and hooks without a relay unset `SSH_AUTH_SOCK`, including values
from the image or `remoteEnv`. To use your own socket for a session, pass
`--no-forward-agent` and set `SSH_AUTH_SOCK` with `--env` or `--env-file`.

## Git identity for `ssh` and `exec`

Commits made in a workspace need `user.name` and `user.email`. If the image,
a hook, or your dotfiles do not configure them, pass `--git-identity` to supply
the values from your client's global Git configuration for one session:

```sh
sshpod ssh demo --git-identity
sshpod ssh demo --start --git-identity
sshpod exec demo --git-identity -- git commit -m "Update docs"
```

sshpod reads both keys on the client, including includes, from `/` with system
settings excluded. At session start, after any attach hook, it checks as the
session user in the workspace folder which keys the workspace already
configures. A configured key wins, even an empty one. Only missing keys enter
the session command through `GIT_CONFIG_COUNT`; they then apply for the rest of
that session, including in other repositories and after later configuration
edits. Hooks, builds, editor connections, and sshd sessions receive no identity.

sshpod never writes Git configuration files and never configures signing. The
values reach the provider: local sessions use a private environment file, while
SSH providers see them in process arguments, and verbose `sshArgs` such as `-v`
may print them. Client values must be valid UTF-8 without control characters.
A session that already sets `GIT_CONFIG_COUNT` or `GIT_CONFIG_PARAMETERS` fails
instead of merging; set the identity in the container or omit the flag.

## Environment transport

Container creation, lifecycle hooks, dotfiles installation, attach hooks, and
local `ssh` / `exec` pass environment values in a private `--env-file`, keeping
them out of Podman's process arguments and process environment. Locally the
file is unlinked before execution and read through an inherited descriptor;
custom Podman wrappers must preserve that descriptor. Over SSH a fixed wrapper
receives the file on stdin and removes its private temporary directory on exit.
Without a controlling terminal, these calls require non-interactive SSH access.

SSH provider sessions still pass `remoteEnv` and session overrides as process
arguments because the session owns stdin. Multi-line values, values over
32 KiB, and lines beyond Podman's 64 KiB limit also remain arguments on either
provider, with a warning naming the variable. Build arguments and Feature
options keep their existing handling. `--env NAME` avoids putting a value in
shell history, but does not eliminate these process-argument exceptions.

Native OpenSSH stdio normally stages its resolved `remoteEnv` in a private
directory in the workspace's `/dev/shm`. If that location is unavailable or
full, it uses `/tmp` and warns if `/tmp` is on disk. The staged environment
is removed when the session closes or the client disconnects before launch.
A hard kill can leave a disk-backed file behind until rebuild. Free space
in `/dev/shm` or mount a tmpfs at `/tmp` to keep the staging in memory.
Use [session secrets](/secrets) for sensitive files.

When native stdio checks a configuration containing escaped `remoteEnv`
values, it reports an `sshd -T` failure separately. The OpenSSH 8.7 guidance
applies when the check succeeds but the values cannot be read back correctly.

## User environment probe

`userEnvProbe` loads environment changes from the session user's container
startup files. It defaults to `loginInteractiveShell`; explicit `null` is invalid.

| Mode | Shell flags |
| --- | --- |
| `loginInteractiveShell` | `-l -i` |
| `loginShell` | `-l` |
| `interactiveShell` | `-i` |
| `none` | No probe |

Startup probes run before the first container hook that launches a command,
and again after dotfiles installation. The result is reused for that operation,
never cached between commands. Local `ssh` and `exec` probe per session.
`check` reports the effective mode and whether it was explicit or defaulted,
but never runs the probe. On standalone workspaces, base-image
`devcontainer.metadata` can supply a default `userEnvProbe` when the project
omits it (which warns and continues on failure, like the specification default).

For hooks and local sessions, precedence is container environment, then probed
variables, then `remoteEnv`, then `--env-file` and `--env`. `remoteEnv: null`
removes a variable. Probes overlay variables; a startup file's `unset` does not
remove a container variable. Workspace identity values remain protected.

On SSH providers, `ssh` probes only for an attach hook that launches a command
(or reuses a startup probe with `--start`). The shell itself starts in the
selected mode, so its profile assignments happen after `remoteEnv` and session
overrides and may replace them. After a failed default-mode probe it starts
without those flags. SSH `exec` skips the probe. Set `SSHPOD_LOG_LEVEL=debug`
to see this diagnostic. Run a login shell explicitly for a command that needs
startup files.

```sh
sshpod exec demo --provider vm -- sh -lc 'command -v git'
```

The image needs `/bin/sh`, `id`, and `env -0`. Probing has a 30-second deadline
and a 1 MiB output limit. Startup files must work without input or a terminal.
An explicit mode makes probe failure fatal and leaves hooks pending; the
default mode warns and continues without the captured environment. Set `none`
to disable it. Probe output and values never appear in diagnostics or logs.
Values that cannot use private-file transport are dropped. Debug logging
lists the skipped names and reasons without showing values. Changing the
probe mode needs no rebuild.

## Recovery sessions

If the selected Dev Container configuration can be read but no longer parses
or validates, use `--recover` to enter the still-running container and repair it:

```sh
sshpod ssh demo --provider vm --recover
sshpod exec demo --provider vm --recover -- vi .devcontainer/devcontainer.json
```

Recovery uses the workspace folder and numeric session user recorded at
creation by [automatic user mapping](/devcontainer#users-and-image-metadata).
It skips `remoteUser`, `remoteEnv`, `userEnvProbe`, and `postAttachCommand`.
`--env` and `--env-file` still work, except protected workspace variables. The
container environment remains, including values ordinary `remoteEnv: null`
would remove. The shell starts without login or interactive mode flags.

With a valid configuration the flag changes nothing. Missing, unreadable,
ambiguous, or oversized configurations, variable-read failures, and transport
failures still fail. Both providers enforce a 1 MiB configuration limit. SSH
reads need `timeout` and `head` on the provider and have a 30-second client
deadline, including authentication.

Recovery is also supported for running [Compose workspaces](/compose#workspace-access-and-permissions)
when sshpod recorded the workspace folder and an explicit non-root numeric
`remoteUser` or `containerUser` at service creation (requiring the same
container ID and saved project fingerprint).

Recovery is refused for missing or invalid recorded folder/user metadata, or
containers without a trustworthy recorded identity. This includes Compose
services without an explicit numeric non-root user, rootful providers, root
session users, `updateRemoteUserUID: false`, explicit `--userns`, and older
containers without the record. It never guesses a user.
Repair the configuration on the provider if recovery is unavailable.
`--recover` cannot be combined with `ssh --start`, and an interrupted rebuild
must be recovered with `rebuild` first. A failed configuration load is recorded
in [`sshpod logs`](/cli#logs).
