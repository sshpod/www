# Roadmap

Dev Container compatibility is the primary milestone. Checked items below
describe behavior verified on the current development branch.

## Core

- [x] Discover `.devcontainer/devcontainer.json`
- [x] Discover `.devcontainer.json`
- [x] Discover `.devcontainer/<folder>/devcontainer.json`
- [x] Parse JSONC and validate the Dev Container configuration
- [x] Resolve provider `${localEnv:NAME}` and use `${containerEnv:NAME}` in session environment values
- [x] Derive the container name from the workspace and provider on every invocation

## Dev Container compatibility

- [x] Start an `image` workspace from a pinned registry reference
- [x] Build a Dockerfile with a configuration-relative file and context, `build.args`, and `build.target`
- [x] Use Podman cache repositories and supported `build.options` for Dockerfile builds
- [x] Set `containerEnv` at creation and string-valued `remoteEnv` for sessions
- [x] Unset an inherited variable for sessions and container hooks with a `null` `remoteEnv` entry
- [x] Bind the project using a string-form `workspaceMount` and enter the configured `workspaceFolder`
- [x] Attach a named volume using a string-form `mounts` entry
- [x] Support object-form bind and volume `mounts` entries
- [x] Run a session as an explicitly configured numeric `remoteUser`
- [x] Use distinct non-root container and session users with a writable checkout across a restart
- [x] Forward `forwardPorts` over local and SSH transports on request
- [x] Apply terminal `portsAttributes` and `otherPortsAttributes` for declared ports
- [x] Install build-time OCI and local Features with options and explicit install order
- [x] Expose project `customizations` as JSON for the consuming tool
- [x] Resolve the seven Dev Container variables in supported runtime settings and tool customizations

## Lifecycle

- [x] Run `onCreateCommand` once, resume a failed `postCreateCommand`, and run `postStartCommand` after each start
- [x] Run `initializeCommand` on the provider for each `up` and `updateContentCommand` between the container's create and post-create hooks
- [x] Run `postAttachCommand` before each `sshpod ssh` session
- [x] Execute named lifecycle commands concurrently and wait before advancing
- [x] Start, report status, stop, and resume the same workspace container
- [x] Delete a managed workspace container while preserving its source and named volumes
- [x] Interactive `exec` and `ssh` into a workspace
- [x] Retain named-volume data across stop/start and read it from a second container

## Local Podman

- [x] Local Podman workspace creation

## SSH/Remote Podman

- [x] Remote Podman workspace creation over system SSH
- [x] Clone and reuse a remote Git workspace source

## Compatibility and testing

- [x] Unit coverage without requiring Podman or SSH
- [x] Live tests for generated official Ubuntu and Rust image configurations
- [x] Run the Rust workflow as a non-root user on a separate SSH host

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
target. ARM64 runtime behavior remains unverified.

## Out of scope

These are not unchecked items — they are decisions. See [About](/about).

- Kubernetes and cloud provider backends
- Docker as a container runtime
- A generic provider or plugin ecosystem
- Machine provisioning, IDE management, and agent orchestration
