# Install

`sshpod` is a single static binary. The latest release is available on
[crates.io](https://crates.io/crates/sshpod) and
[GitHub Releases](https://github.com/sshpod/sshpod/releases/latest), and this
site documents the latest release.

## Requirements

On the machine running `sshpod`:

- Rust 1.89 or newer, if you build from source
- OpenSSH client, for SSH providers
- Git, if you omit `--repo` and let sshpod read `remote.origin.url` from a local checkout

On the machine where containers run — your laptop for a `local` provider, the
remote host for an `ssh` provider:

- Podman, or another Podman-compatible CLI (configurable per provider)
- Git, if the workspace source is cloned there (plus `flock`, `mktemp`, `mv -nT`, `xargs -0`, `sed`, and `cut` for managed Git checkouts and submodules)
- Coreutils `timeout` and `head` for configuration reads on SSH providers
- Podman 4.3 or newer for automatic rootless user mapping, with effective subordinate UID and GID ranges
- A `podman compose` backend (optional — only needed for [Compose workspaces](/compose))
- `@devcontainers/cli` 0.92.0 or newer, `setsid`, and `mkfifo` (optional — only needed for projects that use Dev Container `features`; local Features also need Bash, GNU `tar`, coreutils, and findutils)

Container tools depend on the access method:

- Install `socat` or BusyBox `nc` for [TCP forwarding](/cli#forward) or the OpenSSH loopback relay (`ssh-config --port`).
- Install `openssh-server` for the default [OpenSSH stdio transport](/openssh#start-openssh-over-stdio-stdio). The optional embedded transport uses the verified sshpod-agent.

sshpod does not provision machines. A remote host must already exist, be
reachable through OpenSSH, and have Podman installed.

## From crates.io

```sh
cargo install sshpod --locked
```

## From source

The `main` branch always matches the latest release.

```sh
git clone --branch main https://github.com/sshpod/sshpod.git
cd sshpod
cargo install --path . --locked
```

## Prebuilt binaries

Each release attaches a `sshpod-<version>-<target>.tar.gz` archive for three
targets. Download them from the
[latest release](https://github.com/sshpod/sshpod/releases/latest):

| Platform | Target |
| --- | --- |
| Linux x86-64 | `x86_64-unknown-linux-musl` |
| Linux ARM64 | `aarch64-unknown-linux-musl` |
| macOS Apple Silicon | `aarch64-apple-darwin` |

Linux builds are statically linked against musl, so they have no libc
dependency.

```sh
tar -xzf sshpod-<version>-x86_64-unknown-linux-musl.tar.gz
install -m 0755 sshpod-<version>-x86_64-unknown-linux-musl/sshpod ~/.local/bin/sshpod
```

## RPM and DEB packages

Linux releases also attach an `.rpm` and a `.deb`, both installing the binary to
`/usr/bin/sshpod`. The DEB declares no dependencies because the binary is static.

```sh
sudo dnf install ./sshpod-<version>-1.x86_64.rpm
# or
sudo dpkg -i ./sshpod_<version>-1_amd64.deb
```

Releases are published from tags on
[github.com/sshpod/sshpod](https://github.com/sshpod/sshpod/releases).

## Verify the installation

```sh
sshpod -V
sshpod --version
sshpod doctor
```

`sshpod -V` prints the package version (for example, `sshpod 0.9.2`).
`sshpod --version` also includes the nine-character source Git commit and commit
date in parentheses when built from Git (or the nine-character commit alone for
packaged crates).

After upgrading, run [`sshpod ssh-config --refresh`](/openssh#refresh-or-verify-entries)
if managed OpenSSH entries still reference an older executable. Once sshpod
0.9.2 saves a [post-start completion record](/devcontainer#lifecycle-order),
reading that client configuration requires sshpod 0.9.2 or later.

`sshpod doctor` runs `podman --version` locally and reports it:

```text
Podman CLI: podman version 5.4.2
Local executable check passed. Runtime and remote connectivity were not checked.
```

::: tip Checking a registered provider
Once you add a provider, run `sshpod doctor --provider <name>` to verify its
Podman runtime and (for SSH) non-interactive authentication, Git, and checkout
tools, rootless mode, subordinate IDs, and SELinux. Run
`sshpod check --provider <name>` inside a project checkout to verify
Dev Container compatibility and provider readiness together. See
[Troubleshooting](/troubleshooting).
:::

Next: [Quick Start](/quick-start).
