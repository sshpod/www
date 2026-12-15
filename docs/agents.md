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
  `devcontainer.json`. It stays up when every client disconnects, until you run
  `sshpod down`.
- **Herdr** runs a persistent server inside the workspace. Your laptop is only a
  client: closing it does not stop the agents.

## 1. Add the provider

```sh
sshpod provider add vm --type ssh --host devbox
sshpod doctor --provider vm
```

`devbox` is the host alias from your `~/.ssh/config`. On systemd hosts,
`doctor` warns when login lingering is disabled; without it, rootless Podman
containers can stop when you log out of the provider.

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

Install `openssh-server` in the workspace image, add your client public key to
`~/.ssh/authorized_keys`, and mount a named volume at
`~/.local/state/sshpod-sshd` so the host key persists across rebuilds (see
[OpenSSH & Editors](/openssh#start-openssh-over-stdio-stdio)). Then add the
workspace's SSH alias to your SSH config and to Herdr:

```sh
sshpod ssh-config project --provider vm --stdio --user developer --forward-agent --check >> ~/.ssh/config
herdr machine add project.vm.sshpod
```

Start your agents in Herdr panes. When your laptop disconnects, the panes and
agents keep running on the provider; Herdr reconnects to them when you come
back. To run agents on the provider host itself instead of in a container, add
the provider's own SSH alias to Herdr.

## What keeps running, and what does not

- The container, the Herdr server and every agent process keep running with no
  client attached.
- Your forwarded SSH agent is available only while a client session that
  forwards it is connected. An agent working on its own while you are away can
  edit, build, test and commit, but pushing or signing over SSH waits until you
  reconnect.
- Secret files stay in memory until the workspace stops. After a restart that
  sshpod did not perform, run `sshpod up` to deliver them again.
- `sshpod down` stops everything; `sshpod delete --purge` also removes a
  checkout that sshpod cloned.

Treat everything inside a running workspace as able to use what you give it:
the forwarded agent while connected, and the mapped secret files.
