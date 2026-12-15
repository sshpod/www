# About

`sshpod` is an early-stage Dev Container orchestrator for Podman development
workspaces running locally or on an existing Linux machine over SSH. It discovers
and interprets `devcontainer.json`, then creates and manages the corresponding
Podman workspace.

It is a small, focused alternative to DevPod for developers who only need those
two execution targets.

## Position

sshpod owns the orchestration layer — resolving a provider, materializing the
workspace source, reading the configuration, and driving the container through
its lifecycle. Podman remains the container runtime, OpenSSH remains the
transport, and Git remains the way a project reaches a remote host. None of them
is reimplemented or wrapped in an agent.

The primary compatibility target is the upstream
[Dev Container specification](https://containers.dev/implementors/spec/). sshpod
follows that specification where practical instead of defining an sshpod-specific
workspace format. The long-term goal is for existing DevPod/devcontainer projects
to migrate with little or no modification. Supported runtime settings and their
limits are documented in [Dev Containers](/devcontainer).

## Key capabilities

- **Persistent & resumable:** Client disconnection leaves workspaces running. `down` preserves the container writable layer, checkout, and named volumes; `delete` removes the container and target binding.
- **Runtime approvals:** Provider or one-run grants authorize supported host-impacting settings, including Feature requests.
- **Git workspaces:** Select branches, tags, commits, request refs, or workspace subdirectories; initialize submodules and explicitly fast-forward with `pull`.
- **Transactional rebuilds:** Detects creation-setting changes via SHA-256 fingerprinting and keeps the old container intact until the replacement succeeds.
- **Preflight & automation:** `doctor --provider`, `check`, `logs`, and `--output json` for clean troubleshooting and scripting.
- **OpenSSH, editors & forwarding:** `sshpod forward` for loopback TCP ports, plus `sshpod ssh-config` (with opt-in `--forward-agent`) for OpenSSH clients and Remote SSH editors.
- **Personal dotfiles & hands-off Git:** Optional personal dotfiles installer; never copies private keys, rewrites Git config, or hijacks your SSH agent behind your back.

## Scope

| In scope | Deliberately out of scope |
| --- | --- |
| Local Linux Podman & existing Linux hosts over OpenSSH | VM/cloud provisioning, Kubernetes, Docker runtime |
| `devcontainer.json` images, Dockerfiles, Features, multi-file Compose & lifecycle hooks | Generic provider plugin ecosystems, unrestricted runtime arguments |
| Workspace lifecycle, shells, `exec`, OpenSSH relay, TCP forwarding, preflight & recovery | IDE management, SSH reimplementation, agent orchestration |

Remote hosts must already exist, be reachable through OpenSSH, and have Podman
and Git installed as needed. sshpod manages the workspace and container
lifecycle; it does not provision machines.

## Direction

The long-term use case is persistent remote compute for humans and coding agents
such as Codex, Claude Code, and OpenCode, so the user's laptop need not remain
online. External tools such as Herdr, Moch, and tmux remain responsible for agent
and session management.

## Current state

`sshpod` is experimental before 1.0, so APIs, configuration, and behavior may
still change. It supports persistent, interactive workspaces on local and SSH
Podman providers — including image, Dockerfile, and multi-file
[Compose](/compose) workspaces, supported Feature runtime requests (including
frozen transitive OCI `dependsOn` and standalone Feature `remoteEnv`),
base-image metadata defaults, concurrent lifecycle commands, and personal
[dotfiles](/dotfiles). Standalone containers support automatic rootless user
mapping, SELinux workspace relabeling, read-only binds, image command
preservation, and provider-loopback publishing; Compose workspaces also support
SELinux checkout relabeling, `up --forward-agent`, automatic `secret map`, and
numeric-user recovery.

Sessions support environment overrides, user environment probing, and
[recovery access](/openssh#recovery-sessions) for invalid configurations.
[Git workspaces](/providers#how-a-remote-workspace-is-materialized) support
request refs, recursive submodules, subdirectories, and explicit `pull`.
Preflight, status, logs, and JSON output expose runtime and setup state.
Feature mounts and hooks, unrestricted `runArgs`, image account UID rewriting,
and GUI port actions remain outside the supported subset.

## Runtime compatibility matrix

| Scenario | Local Podman | Loopback OpenSSH | Separate SSH host |
| --- | --- | --- | --- |
| Generated Ubuntu Noble image | Started and checked OS identity | — | — |
| Rust Trixie, source bind mount, offline Cargo build/run/test | Passed | Passed from a remote clone | Passed from a remote clone |
| Interactive terminal, exit status, stop/start | PTY and persistent container ID | PTY, Ctrl-C, remote edits and container state | PTY, Ctrl-C, edits and compiled binary survived restart |
| Dockerfile build | Tested relative paths, project-root context, reuse and invalid Dockerfile recovery | — | Built a Dockerfile and read a marker created by the build |
| Ordered OCI and local Features | Tested image and Dockerfile bases, options, frozen locks and drift | — | Tested frozen lock, build order, environment, restart and changed options on rebuild |
| Lifecycle hooks and named volumes | Checked ordering, concurrent hooks, attachment and volume persistence | — | Volume and source survived rollback, replacement and deletion |
| Explicit rebuild and delete | Recovered after failed hooks, competing creation and interrupted swaps | Tested replacement and removal | Restored original ID on failure and promoted a new ID on success |
| Foreground TCP forwarding | BusyBox and socat, binary streams, conflict handling and shutdown | Same checks through OpenSSH | Binary round trip over a loopback-only listener |
| Git signing across sessions | Compared host and container Git configuration bytes | Compared configuration and signed with a disposable container agent | Checked Git configuration with agent forwarding disabled |

These runs used Linux amd64 and rootless Podman (the separate host ran Debian 13
and Podman 5.4.2). A dash indicates that the scenario was not exercised on that
target. A separate Linux Arm64 CI job exercises the loopback OpenSSH workflow
for workspace creation, lifecycle hooks, sessions, forwarding, and cleanup.

## Project

- Source: [github.com/sshpod/sshpod](https://github.com/sshpod/sshpod)
- Example workspace: [github.com/sshpod/test](https://github.com/sshpod/test)
- Architecture guide: [docs/architecture.md](https://github.com/sshpod/sshpod/blob/main/docs/architecture.md)
- Crates.io: [crates.io/crates/sshpod](https://crates.io/crates/sshpod)
- Issues: [github.com/sshpod/sshpod/issues](https://github.com/sshpod/sshpod/issues)
- Contributing: [CONTRIBUTING.md](https://github.com/sshpod/sshpod/blob/main/.github/CONTRIBUTING.md)
- Security policy: [SECURITY.md](https://github.com/sshpod/sshpod/blob/main/.github/SECURITY.md)
- This site: [github.com/sshpod/www](https://github.com/sshpod/www)

sshpod is released under the BSD 3-Clause License, and adapts its engineering
conventions from [cron-when](https://github.com/nbari/cron-when).
