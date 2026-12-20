# Providers

A provider is an execution target: where Podman runs. sshpod supports exactly two
kinds, `local` and `ssh`. Providers are stored in the
[configuration file](/config) and referenced by name.

<img class="d2-diagram d2-light" src="/architecture.svg" alt="sshpod architecture: single Rust CLI orchestrating local rootless Podman or remote Linux hosts over system OpenSSH, with TCP port forwarding" />
<img class="d2-diagram d2-dark" src="/architecture-dark.svg" alt="sshpod architecture: single Rust CLI orchestrating local rootless Podman or remote Linux hosts over system OpenSSH, with TCP port forwarding" />

## Local providers

```sh
sshpod provider add local --type local
```

A local provider runs `podman` directly on your machine. `--podman <command>`
overrides the executable when you use a Podman-compatible CLI or a non-default
path:

```sh
sshpod provider add local --type local --podman /usr/local/bin/podman
```

## SSH providers

```sh
sshpod provider add sandbox --type ssh --host my-server
```

`--host` is required for an SSH provider and is handed to the system OpenSSH
client, so it can be a hostname, a `user@host`, or an alias defined in
`~/.ssh/config`:

```sh
sshpod provider add infra-vm --type ssh --host my-server \
  --ssh-arg=-o --ssh-arg=ConnectTimeout=20
```

`--ssh-arg` may be repeated and accepts leading hyphens; each entry is one
OpenSSH argument (for example, `-i`, `-J`, `-F`, `-l`, `-p`, or selected
connection-related `-o` options). Use an `~/.ssh/config` host alias for more
complex settings. sshpod supplies the destination, command, and terminal mode;
it does not implement SSH and does not duplicate its configuration.

Host values are validated to letters, digits, `.`, `_`, `-`, and `@`, and may not
begin with a hyphen.

## Listing providers

```sh
sshpod provider list
```

```sh
sshpod provider list --output json
```

Text output lists provider type, host, Podman command, default selection, and
runtime grants. JSON includes an `allow` array of canonical approval identifiers.
See [runtime approvals](/config#runtime-approvals).

Use `sshpod provider show <name>` to see one provider's settings, including
`Restart: no` or `Restart: unless-stopped`, and its workspace targets. Both
`provider show --output json` and `provider list --output json` include the
`restart` field.

## Deleting a provider

```sh
sshpod provider delete sandbox
```

```text
Deleted provider "sandbox"; existing containers and source directories were not deleted
```

Deleting a provider also removes its workspace targets and prunes workspaces that
no longer have any target. It does not stop or remove containers, and it does not
touch source directories — local or remote. Delete any managed containers you no
longer need with [`sshpod delete`](/cli#delete) before deleting their provider.

A provider cannot be deleted if it is named by `defaultProvider` or if one of
its workspaces has an unfinished rebuild (recover it with
[`sshpod rebuild`](/cli#rebuild) first).

## Naming rules

Provider and workspace names must be 1–48 characters of lowercase letters,
digits, `.`, `_`, or `-`, and must start with a letter or digit.

New containers use `sshpod-<workspace>-<provider>.<hash>`; managed Git checkouts
(local or SSH) use `~/.local/share/sshpod/workspaces/<workspace>-<provider>.<hash>`. The readable
portion keeps the first 15 sanitized characters of each name. The hash is the
first 24 hexadecimal digits of a SHA-256 over the exact workspace and provider
names, so punctuation differences produce separate resources.

sshpod records the names in target state and verifies container ownership
labels. Existing targets keep an earlier container name when its labels match,
and keep their checkout directory even if it must be cloned again. When legacy
targets share a checkout, the one with a container keeps it; ambiguous cases
fail and name the targets to delete. Recorded names are a one-way upgrade:
earlier releases refuse that configuration, so retain a backup before upgrading.

## Selecting a provider

When a command does not pass `--provider`:

1. For a **new workspace**, all configured providers are eligible. For an
   **existing workspace**, its saved targets are the candidates.
2. If `defaultProvider` is among the eligible candidates, sshpod selects it.
3. Otherwise, if only one candidate remains, sshpod selects it automatically.
4. With multiple remaining candidates, an interactive terminal prompts:

```text
1) local
2) sandbox
Select provider [1/2]:
```

Non-interactive callers must pass `--provider` so scripts stay deterministic:

```sh
sshpod up myproject --provider sandbox
```

## How a managed Git workspace is materialized {#how-a-remote-workspace-is-materialized}

On either a local or SSH provider, pass a Git URL to `sshpod up` or use
`--repo <URL>` to clone directly into `~/.local/share/sshpod/workspaces/`. On an
SSH provider, omitting the URL inside a local Git checkout also reuses
`remote.origin.url`. The repository basename supplies the workspace name; use
`--name` for several workspaces from one repository. The provider must already
have read access. A local target without a URL binds the current directory, and
an SSH target may also use an existing absolute provider directory; see
[workspace targets](/config#workspaces).

```sh
sshpod up https://example.com/project.git --provider local
sshpod up https://example.com/project.git --provider sandbox
sshpod up review --provider sandbox --repo https://example.com/project.git --ref feature/api
```

sshpod serializes clones with `flock`, stages with `mktemp`, and publishes the
completed checkout with `mv -nT`. Later starts reuse it and preserve edits.
Reopening never fetches, resets, checks out a ref again, or updates submodules.

### Git refs

`--ref` selects a branch, tag, full commit ID present in the clone, or a fully
qualified ref published by the remote. Branches start on a tracking branch;
tags and commit IDs use detached HEAD. Omission uses the default branch.
Use `refs/heads/<branch>` or `refs/tags/<tag>` to disambiguate.

```sh
sshpod up https://example.com/project.git --provider sandbox --name review-pr --ref refs/pull/123/head
sshpod up https://example.com/project.git --provider sandbox --name review-mr --ref refs/merge-requests/7/head
```

Other `refs/` names are fetched individually after a full clone without a
checkout, then opened at detached HEAD. The remote must publish the ref.
Reopening keeps the reviewed commit even if the request has moved upstream.
Use Git inside the workspace or a new workspace name to review an update.
A different requested ref requires a new workspace name. Ref names follow
Git's validation rules; refspec syntax, spaces, controls, and `..` are refused.
An invalid saved `gitRef` prevents loading the configuration; correct or remove
it in the YAML file.

### Submodules

New managed Git checkouts initialize all submodules recursively at their recorded
commits before publishing the checkout. This includes configuration and build
inputs inside submodules. Only `http`, `https`, `ssh`, and `git` transports
are allowed; local paths, `file://`, and `ext::` are refused. Provider-local
`insteadOf` mirrors do not apply to submodules.

Hooks and custom update commands do not run during checkout preparation. Git
never prompts. Submodules marked `update = none` or excluded by provider
active settings are still initialized. Git LFS content is not downloaded,
including for the main repository. There is a limit of 256 submodules across
all depths, and every recorded submodule must be described by `.gitmodules`.
The provider's Git must enforce the protocol allowlist or preparation fails.

A failure publishes nothing and reports up to ten incomplete paths. Retry once
the provider can reach the required commits. Reopening leaves nested edits
alone; older checkouts need explicit submodule initialization with Git or a
new checkout. Local providers use the checkout you already have.

### Workspace subdirectories

For a managed Git monorepo (local or SSH), select a workspace root inside the checkout:

```sh
sshpod up https://example.com/project.git --provider sandbox --name api --subdir services/api
```

sshpod clones the whole repository, then discovers the configuration inside
`services/api`. `--config` is relative to that subdirectory, which also becomes
the root for `${localWorkspaceFolder}`, `initializeCommand`, and the default
bind mount. Later commands use the same root. Run `sshpod check --provider sandbox`
from that directory in a local clone to see the required `--subdir` value.

The value must be a literal relative path, at most 1024 bytes, with no empty,
`.`, `..`, or `.git` components or control characters. One trailing slash is
removed. Directory-bound local targets, absolute remote sources, and Compose reject
`--subdir`. Once saved, it is fixed; use another workspace name for a different
subdirectory. Omitting it or repeating the same value reuses the selection.

The Linux provider verifies that the physical directory stays inside the
checkout and outside `.git`, including after `initializeCommand`. A checkout
replaced by a symlink or an internal link redirected to a different directory
is refused. The configuration must also resolve inside the selected subdirectory;
a link to a sibling configuration is rejected. `status` reports verification
errors alongside container state; `delete` can forget a missing subdirectory.

The default mount exposes only that subdirectory, so Git metadata at the
repository root is unavailable inside the container. Run Git on the provider,
or configure `workspaceMount` and `workspaceFolder` to expose the whole checkout.
Sibling links can otherwise dangle. [`pull`](/cli#pull) updates the whole
repository and requires that full read-write mount.

### Refresh and persist

[`sshpod pull`](/cli#pull) fast-forwards a clean running managed Git checkout
(local or SSH) from its current branch's upstream. It runs Git inside the
container as the workspace user. Detached or diverged branches need manual Git
work. Use a repeatable `--allow SETTING` with an explicit provider to approve
elevated runtime settings for this pull only.

`shutdownAction: none` lets the workspace keep running when clients disconnect.
On a systemd provider, enable lingering for the rootless Podman login account
when workspaces should stay available after the last SSH session ends. Run this
on the provider with the provider login account in place of `USER`.

```sh
sudo loginctl enable-linger USER
```

Lingering keeps the systemd user manager running after logout and starts it
at boot. `sshpod doctor --provider sandbox` reports the setting when available.
[loginctl manual](https://www.freedesktop.org/software/systemd/man/latest/loginctl.html)

### Recover after a provider reboot

Standalone workspaces stay stopped after a reboot by default. Start the existing
container with `sshpod up myproject --provider sandbox`. Its checkout and persistent
storage remain available. The reboot clears tmpfs secrets. `up` republishes
configured mappings, and you can deliver files added with `secret put` again.

To opt in to boot restart for newly created or rebuilt standalone workspaces,
add `restart: unless-stopped` to the provider entry in your client config.

```yaml
providers:
  sandbox:
    type: ssh
    host: my-server
    restart: unless-stopped
```

Run `sshpod doctor --provider sandbox` to check the installed boot unit.
When doctor advises enabling it, use `systemctl --user enable podman-restart.service`
as the rootless Podman user and enable lingering for that account. Use a
Podman release whose boot unit honors `unless-stopped` and skips explicitly stopped
containers. Upstream Podman 5.8.0 added boot selection for this policy, and
5.8.2 fixed shutdown handling. Distribution packages may backport those changes.
If the installed unit starts only `always` containers, enabling it cannot help
these workspaces. Doctor skips the enablement advice in that case. A
supported unit may name Podman by either its path or its resolved symlink
path. After Podman starts a workspace at boot, run `sshpod up` to reconcile
secret mappings and run [`postStartCommand`](/devcontainer#lifecycle-order) for
that start. Compose services use their own restart settings.
[Podman restart policies](https://docs.podman.io/en/stable/markdown/podman-create.1.html#restart-policy)

Starting with sshpod 0.9.2, a standalone workspace created or rebuilt with
automatic restart and agent forwarding keeps its agent bind directory under
`~/.sshpod-agent` on the provider. This directory survives a reboot. If an
existing workspace still binds its agent directory under `/run/user/<uid>`,
save any data you need from the container's writable layer and run
`sshpod rebuild myproject --provider sandbox --forward-agent` before removing
your boot-time workaround.

::: info Upgrading from sshpod 0.2.0 `sync`
`sshpod sync` was removed in favor of Git-bootstrapped workspaces. Workspaces
synchronized with sshpod 0.2.0 continue using their existing remote checkouts.
If an initial 0.2.0 sync was interrupted, finish it with sshpod 0.2.0 from the
original local checkout before starting or rebuilding that target, or choose a
new workspace name with `sshpod up --repo`.
:::

## Git and SSH signing

sshpod leaves host and container Git configuration under your control. It does
not write signing settings, install a signing helper, copy private keys, or
mount your original agent socket. A literal public `user.signingkey` continues to use the
signer Git selects, including native `ssh-keygen -Y sign -U` when a matching
agent is available.

Use the [filtered client agent](/openssh#client-agent-in-workspace-commands)
to sign in `sshpod ssh` or `sshpod exec` on standalone workspaces or Compose
services created with `up --forward-agent`.

If a workspace runs an SSH server and needs access to your client SSH agent,
opt in explicitly with `sshpod ssh-config --forward-agent`; see
[OpenSSH and editors](/openssh#agent-forwarding).

## Failure modes

Host and Podman commands on an SSH provider are executed through `ssh`, and two
failures are reported specifically:

| Symptom | Meaning |
| --- | --- |
| `provider "sandbox" is unreachable` | `ssh` exited 255 — check the host, network, and SSH authentication |
| Podman missing on that provider | The remote shell reported exit 127 or `podman: not found` |

An unreachable provider also shows up as `unreachable` in
[`sshpod list`](/cli#list) rather than failing the whole listing, while
[`sshpod status`](/cli#status) and [`sshpod logs`](/cli#logs) continue to show
saved target details offline. Run `sshpod doctor --provider <name>` to test
connectivity and prerequisites directly; see [Troubleshooting](/troubleshooting).
