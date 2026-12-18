# Remote AI agents

Run Codex, Claude Code, OpenCode or any other coding agent in a sshpod
workspace on a machine you control, and let it keep working while your laptop
sleeps, travels or loses its network. sshpod keeps the container running;
[Herdr](https://herdr.dev) (or tmux) keeps the agent sessions running inside
it and lets you reattach from anywhere.

## How it fits together

- **The provider** is an always-on Linux machine with rootless Podman that you
  reach over SSH: a home server, a VM or a cloud instance.
- **The workspace** is a Dev Container that sshpod starts from your repository's
  `devcontainer.json`. sshpod leaves it running when clients disconnect.
  Provider logout and reboot behavior determine whether it stays available.
- **Herdr** runs a persistent server inside the workspace. Your laptop is only a
  client: closing it does not stop the agents.

## 1. Add the provider

```sh
sshpod provider add vm --type ssh --host devbox
sshpod doctor --provider vm
```

`devbox` is the host alias from your `~/.ssh/config`. On systemd providers,
run `sudo loginctl enable-linger USER` as an administrator on the provider
when the workspace must outlive the last login. Replace `USER` with the
rootless Podman login account. See [provider reboot recovery](/providers#recover-after-a-provider-reboot)
for the optional restart policy and doctor check.

## 2. Start the workspace

```sh
sshpod up git@github.com:org/project.git --provider vm --forward-agent
sshpod ssh project --provider vm --forward-agent --git-identity
```

sshpod clones the repository on the provider and builds the Dev Container.
`--forward-agent` lets startup hooks and your sessions use your local SSH keys
(for example to fetch private dependencies), and `--git-identity` on `ssh` or
`exec` supplies your Git name and email without editing any Git config file. To
make the workspace's lifetime explicit, set `"shutdownAction": "none"` in
`devcontainer.json`.

## 3. Give the agents their API keys

Keep API keys and tokens on your laptop and let sshpod deliver them into the
workspace's memory on every start:

```sh
sshpod secret map project ~/.config/agents/api-key --to /run/sshpod-secrets/files/api-key --provider vm
sshpod rebuild project --provider vm
```

The file is written to a RAM-only tmpfs before any lifecycle hook runs and is
never stored on the provider's disk. See [Session secrets](/secrets).

## 4. Attach Herdr

Install `openssh-server` in the workspace image and mount a named volume at
`~/.local/state/sshpod-sshd` so the host key persists across rebuilds (see
[OpenSSH & Editors](/openssh#start-openssh-over-stdio-stdio)). Add
`Include ~/.ssh/sshpod` at the top of `~/.ssh/config` once, then authorize your
agent keys, register the workspace entry, and add it to Herdr:

```sh
sshpod ssh-config project --provider vm --forward-agent --authorize-agent --check
herdr machine add project.vm.sshpod
```

Start your agents in Herdr panes. When your laptop disconnects, the panes and
agents keep running on the provider; Herdr reconnects to them when you come
back. To run agents on the provider host itself instead of in a container, add
the provider's own SSH alias to Herdr.

If your container image lacks `openssh-server`, add `--sshpod-agent` to
`sshpod ssh-config` to use the pinned, SHA-256-verified
[`sshpod-agent`](https://github.com/sshpod/agent) fallback while keeping the
exact same `project.vm.sshpod` alias, host-key path, and Herdr reconnect
behavior.

## 5. Optional workspace health and Herdr alerts

<img class="d2-diagram d2-light" src="/sshpod-agent-flow.svg" alt="sshpod 0.7.0 companion architecture: client verifies pinned SHA256SUMS, provider caches and stages sshpod-agent 0700 on demand, supporting default native OpenSSH --stdio, opt-in --sshpod-agent ssh-stdio sharing ~/.local/state/sshpod-sshd and ~/.ssh/authorized_keys, and independent status --health / monitor telemetry to Herdr" />
<img class="d2-diagram d2-dark" src="/sshpod-agent-flow-dark.svg" alt="sshpod 0.7.0 companion architecture: client verifies pinned SHA256SUMS, provider caches and stages sshpod-agent 0700 on demand, supporting default native OpenSSH --stdio, opt-in --sshpod-agent ssh-stdio sharing ~/.local/state/sshpod-sshd and ~/.ssh/authorized_keys, and independent status --health / monitor telemetry to Herdr" />

Alongside either native OpenSSH (`--stdio`) or `--sshpod-agent`, you can
inspect cgroup v2 memory/CPU limits and workspace disk/inode usage on demand or
stream debounced `sshpod:health` pressure notifications to Herdr:

```sh
sshpod status project --provider vm --health
sshpod monitor project --provider vm --interval 10 --herdr-workspace workspace-1
```

The CLI compares unlimited workspace usage with provider capacity when
available. Herdr notifications use the agent's container limits. Telemetry
inspects workspace infrastructure only; it never captures prompts,
terminal transcripts, credentials, or the host Podman socket.

## Workspace and agent lifetime

- While the workspace stays up, its Herdr server and agent processes can
  continue with no client attached.
- Your forwarded SSH agent is available only while a client session that
  forwards it is connected. An agent working on its own while you are away can
  edit, build, test and commit, but pushing or signing over SSH waits until you
  reconnect.
- After a provider reboot, run `sshpod up project --provider vm` to resume
  the workspace and republish mapped secrets. Send any files delivered with
  `secret put` again. Podman boot restart applies only when you opt in.
- `sshpod down` stops everything; `sshpod delete --purge` also removes a
  checkout that sshpod cloned.

Treat everything inside a running workspace as able to use what you give it:
the forwarded agent while connected, and the mapped secret files.
