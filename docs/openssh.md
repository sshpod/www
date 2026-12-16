# OpenSSH and editors

`sshpod ssh` opens a shell in any running workspace without extra setup. When
you want a regular OpenSSH client, [Herdr](https://herdr.dev), or an editor
with Remote SSH support, connect over OpenSSH directly—without installing a
custom agent inside the container.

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
mode `0700`. For an SSH provider, the host must run Linux, have a user-owned
`/run/user/<uid>` with mode `0700`, provide Python 3, and allow remote Unix
socket forwarding.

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

To copy the public keys from your local SSH agent into a running workspace
(public keys only; never private keys):

```sh
ssh-add -L | sshpod exec demo --provider vm -- \
  sh -c 'umask 077 && mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh" && cat > "$HOME/.ssh/authorized_keys" && chmod 600 "$HOME/.ssh/authorized_keys"'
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

By default, `sshpod ssh-config` uses `--stdio` and manages `# sshpod Start <alias>`
/ `# sshpod End <alias>` blocks inside `~/.ssh/sshpod` (configurable via
`sshConfigPath` in [`config.yaml`](/config) or `--file <PATH>`, such as
`~/.ssh/config.d/sshpod`). It keeps standard OpenSSH host-key verification
enabled, creates missing directories with `0700` and the file with `0600`, and
automatically cleans up the block on `sshpod delete` / `delete --purge`.

Add `Include ~/.ssh/sshpod` at the top of `~/.ssh/config` once, then authorize
your agent keys and register the workspace entry in one command:

```sh
sshpod up demo --provider vm
sshpod ssh-config demo --provider vm --authorize-agent --check
```

With `--check`, sshpod verifies that `sshd -i` answers with an SSH
identification line and automatically detects the container login user (`id -un`)
when `--user` is omitted. Pass `--authorize-key <PATH>` (repeatable) to
authorize explicit `.pub` files instead of (or alongside) `--authorize-agent`.

To print the raw `Host` block without modifying `~/.ssh/sshpod`, pass `--stdout`;
to remove one managed entry, pass `--remove`:

```sh
sshpod ssh-config demo --provider vm --stdout --check
sshpod ssh-config demo --provider vm --remove
```

Or for a container already running a loopback SSH daemon (`--port`):

```sh
sshpod ssh-config demo --provider vm --port 2222 --user developer --check
```

Then connect with the alias directly, or register it in Herdr or your editor:

```sh
ssh demo.vm.sshpod
herdr machine add demo.vm.sshpod
```

Use the same alias in your editor. The entry calls sshpod by its absolute path,
so editors work even when their `PATH` differs from your shell's. Regenerate it
if you move the binary or an upgrade removes the referenced executable.
Regenerate entries for targets with dots or underscores in their names, and
always use the alias printed by the current command.

`--check` verifies that the running workspace's OpenSSH connection receives an
SSH identification line before writing or printing the entry. It uses
non-interactive SSH on providers, stops after 30 seconds, and does not
authenticate as the container user. Authentication and host-key verification
are done by your OpenSSH client and the container's OpenSSH server.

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

The generated entry defaults to `ForwardAgent no`. When Git or a signing tool
inside the workspace needs your SSH agent, start a local agent, load a key, and
opt in:

```sh
sshpod ssh-config demo --provider vm --forward-agent --authorize-agent --check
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
without those flags. SSH `exec` neither probes nor applies probe values; an
explicit mode other than `none` warns. For a command that needs startup files:

```sh
sshpod exec demo --provider vm -- sh -lc 'command -v git'
```

The image needs `/bin/sh`, `id`, and `env -0`. Probing has a 30-second deadline
and a 1 MiB output limit. Startup files must work without input or a terminal.
An explicit mode makes probe failure fatal and leaves hooks pending; the
default mode warns and continues without the captured environment. Set `none`
to disable it. Probe output and values never appear in diagnostics or logs.
Values that cannot use private-file transport are dropped rather than placed
in arguments. Changing the probe mode needs no rebuild.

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
