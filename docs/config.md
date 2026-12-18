# Configuration

sshpod keeps its own state in a single YAML file: the providers you have defined,
workspace targets, runtime approvals, and personal dotfiles settings.

## Location

```text
$XDG_CONFIG_HOME/sshpod/config.yaml
```

If `XDG_CONFIG_HOME` is unset, empty, or relative, sshpod falls back to:

```text
$HOME/.config/sshpod/config.yaml
```

Reading configuration creates neither the file nor its directory — a missing file
simply means no providers and no workspaces. Commands that write configuration
create the directory when needed, serialize updates with an advisory
`config.lock` file, and write atomically via a private temporary file renamed
over `config.yaml`. Both the directory and the file are created with private
permissions (`0700` and `0600`).

Provisioning logs for [`sshpod logs`](/cli#logs) are stored alongside the
configuration under `logs/<workspace>/<provider>.log` (up to 16 KiB per target).

## Example

```yaml
---
defaultProvider: local
sshConfigPath: ~/.ssh/sshpod

dotfiles:
  repository: https://example.com/dotfiles.git
  script: install.sh

providers:
  local:
    type: local

  sandbox:
    type: ssh
    host: my-server

  infra-vm:
    type: ssh
    host: my-server
    podman: podman
    sshArgs:
      - -o
      - ConnectTimeout=20

workspaces:
  myproject:
    targets:
      local:
        source: /srv/src/project
      sandbox:
        source: https://example.com/project.git
        devcontainer: .devcontainer/rust/devcontainer.json
```

## `dotfiles` and `targetOptions`

Add a top-level `dotfiles` block (`repository`, plus optional `script`
defaulting to `install.sh`) to bootstrap new workspaces from a personal dotfiles
repository. Per-target overrides and extended target metadata (such as per-target
`dotfiles`, `inheritDotfiles`, requested Git refs, `subdir` / `physicalSubdir`,
recorded resource names, and Compose project identity)
are stored under `targetOptions.<workspace>.<provider>`. See
[Personal dotfiles](/dotfiles).

## `sshpodAgent`

Optional release-source override for the pinned [`sshpod-agent`](https://github.com/sshpod/agent)
companion binary (used only when you explicitly opt into
`ssh-config --sshpod-agent`, `status --health`, or `monitor`). Mirrors must
provide the pinned release, sshpod-agent 0.1.3:

```yaml
sshpodAgent:
  # Use either a local offline directory OR an HTTPS mirror (never both):
  releaseDir: /srv/sshpod-agent-releases
  # releaseBaseUrl: https://mirror.example.com/sshpod-agent
```

| Key | Format | Meaning |
| --- | --- | --- |
| `releaseDir` | Absolute path (`<= 1024` bytes, no `..` or controls) | Read pinned `SHA256SUMS` and `.tar.gz` archives from a local directory without network access. |
| `releaseBaseUrl` | `https://` URL (`<= 1024` bytes, no credentials/query/fragment) | Fetch pinned `SHA256SUMS` and `.tar.gz` archives from an HTTPS mirror instead of GitHub Releases. |

`releaseDir` and `releaseBaseUrl` are mutually exclusive. Both still enforce
the exact compiled-in `SHA256SUMS`, tarball, and extracted ELF binary SHA-256
pins before caching under `${XDG_CACHE_HOME:-$HOME/.cache}/sshpod/agent/<version>/<target>/sshpod-agent`.

## Managed OpenSSH files

`sshConfigPath` selects the default managed OpenSSH file. Use an absolute
path or a path starting with `~/`.

```yaml
sshConfigPath: ~/.ssh/config.d/sshpod
```

The default is `~/.ssh/sshpod`. `ssh-config --file PATH` selects a file for an
individual host and remembers it for later commands. Add an `Include` to your
OpenSSH client config. See [managed host entries](/openssh#generate-and-manage-a-host-entry).

## `providers`

A map of provider name to definition. Only `local` and `ssh` types exist.

| Key | Applies to | Default | Meaning |
| --- | --- | --- | --- |
| `type` | both | — | `local` or `ssh`. Required. |
| `host` | `ssh` | — | OpenSSH host, `user@host`, or `~/.ssh/config` alias. Required for `ssh`. |
| `podman` | both | `podman` | Podman-compatible executable or path used on that provider. |
| `sshArgs` | `ssh` | `[]` | Extra connection arguments passed to the system `ssh` command. |
| `forwardAgent` | both | `false` | Enable the agent mount on new standalone containers and forward the client agent to sessions (including Compose services created with `up --forward-agent`) by default. Hooks and dotfiles require an explicit [forwarding flag](/openssh#client-agent-in-workspace-commands). |
| `allow` | both | `[]` | Provider-wide runtime approvals; see below. |
| `restart` | both | `"no"` | Opt standalone containers into Podman restart with `unless-stopped`. See [recovery after reboot](/providers#recover-after-a-provider-reboot). |

Because `podman` and `sshArgs` have defaults, a minimal provider needs only
`type` (plus `host` for SSH). `defaultProvider`, custom `podman` paths, and
`sshArgs` all take effect during workspace operations.

## Runtime approvals

Provider `allow` lists authorize host-impacting settings for every workspace on
that provider, including Git URL checkouts. Approval comes from the client's
configuration or a one-run CLI grant, never from the repository, image,
Feature, or saved workspace checkpoint.

```yaml
providers:
  local:
    type: local
    allow: ["cap-add:NET_RAW", selinux-label-disable]
  vm:
    type: ssh
    host: my-server
    allow: [host-network]
```

| Entry | Authorizes |
| --- | --- |
| `cap-add:<CAPABILITY>` | One explicit Linux capability addition, such as `cap-add:NET_RAW` |
| `host-network` | Literal `--network=host` |
| `selinux-label-disable` | `label=disable` security option |
| `seccomp-unconfined` | `seccomp=unconfined` security option |
| `apparmor-unconfined` | `apparmor=unconfined` security option |
| `raw-run-args` | Only the [vetted raw options](/devcontainer#vetted-raw-runargs) |

Fixed entries are case-sensitive. Capability names accept either ASCII case
and one optional `CAP_` prefix, then normalize to uppercase without it.
Duplicates collapse. Unknown entries, whitespace, comma lists, wildcards,
Unicode, and entries over 64 bytes are rejected.

For a temporary grant, repeat `--allow` on `up`, `rebuild` or `pull` with an
explicit `--provider`.

```sh
sshpod up demo --provider local --allow cap-add:NET_RAW --allow selinux-label-disable
sshpod rebuild demo --provider vm --allow host-network
sshpod pull demo --provider vm --allow selinux-label-disable
```

The command combines temporary and provider grants. Temporary grants expire
with the command and are never saved. `ssh --start` uses provider grants only.
`pull` checks current project and recorded Feature requests against the combined
grants. Additional elevated settings require their own approval.

Creating or replacing a standalone container is refused without the required
grants. Project settings are checked before host initialization, image builds,
or rebuild journaling. Feature requests are checked after the Feature build
and before user mapping or container changes; their installers have already
run. Existing containers can resume without renewed approval. Revocation does
not alter them until rebuild, and interrupted rebuild rollback and cleanup can
restore existing state without new approval. Grants do not enter fingerprints.

`init`, supported `keep-id` modes, and `no-new-privileges` need no approval.
Privileged execution and capability additions `ALL` and `SYS_ADMIN` are always
refused. A `raw-run-args` grant never authorizes other elevated settings.
Rootless capability additions remain constrained by the user namespace;
approval does not promise that the workload will succeed.

This policy does not cover Compose service settings, repository bind mounts,
`initializeCommand`, Feature installers, or clone-time Git behavior. Review
those inputs before use. Host initialization runs as the provider account; on
a local provider it can also modify the client's configuration. Compose
`runArgs` and top-level `capAdd` / `securityOpt` remain unsupported, even though
Compose files can configure their own service settings.

::: warning Upgrade note
Host-impacting settings now require approval. Existing provider configurations
that use them must add the corresponding `allow:` entries before creating or
rebuilding workspaces. Grant a setting with `--allow` for one invocation, or
save a provider grant for workflows that need recurring approval. Older
releases reject provider definitions containing `allow`.
:::

## Concurrent lifecycle commands

`up`, `rebuild`, `down`, `delete`, and `ssh --start` can operate on different
workspace/provider targets at the same time, including on one provider. Each
holds its own target lock for the operation. A second lifecycle command for the
same target fails immediately with a busy message. `provider delete` also
fails while an operation is using one of its targets.

Each configuration write reloads the file and changes only its own target,
waiting at most five seconds for the short configuration lock. Builds, Git,
prompts, and hooks do not hold that lock. If a rebuild cannot write its journal
after changing containers, it preserves them; rerun `rebuild` to recover.
Locks are released when the process exits. The private `locks` directory beside
`config.yaml` retains its lock files; do not delete them to resolve contention.

## `workspaces`

A map of logical workspace name to its `targets`, keyed by provider name.

| Key | Required | Meaning |
| --- | --- | --- |
| `source` | yes | Where the project lives for that provider: an absolute local path, a Git URL to clone on the remote host, or an existing absolute remote path. |
| `devcontainer` | no | Workspace-relative path to the `devcontainer.json` to use. Managed for you when `--config` or the interactive selector is used. |
| `pendingHook` | managed | Recorded while lifecycle setup is incomplete so the next `sshpod up` resumes from the failing hook. |
| `rebuild` | managed | Transient transaction journal kept during an active `sshpod rebuild` so an interrupted rebuild can recover safely. |

The first `sshpod up` writes the target for you, so this section is normally
generated rather than hand-written. Editing `source` by hand is how you point an
SSH target at an existing absolute directory on the remote host instead of a Git
URL.

Targets created by `sshpod sync` in version 0.2.0 may also contain legacy
`syncFrom` / `syncPending` fields; sshpod preserves them on disk so unfinished
0.2.0 syncs can still be completed with 0.2.0 before starting or rebuilding.

## Validation

The file is parsed strictly with YAML 1.2 boolean rules (so values like
`host: no` remain strings). Duplicate mapping keys are rejected, and unknown
fields inside providers or workspace targets are rejected rather than silently
ignored. Configuration is also rejected when:

- `defaultProvider` names a provider that does not exist
- a workspace references a provider that does not exist
- a workspace has no targets, or a target has an empty `source`
- a provider name or workspace name breaks the [naming rules](/providers#naming-rules)
- `provider add` reuses an existing provider name
- `provider delete` targets the provider named by `defaultProvider` (change `defaultProvider` first) or a provider with an unfinished workspace rebuild (recover with `sshpod rebuild` first)

## What is deliberately absent

The format intentionally carries none of DevPod's contexts, initialization
metadata, plugin options, credential-injection settings, agent paths, ports, or
inactivity state. sshpod stores only its own providers, workspace target state,
approvals, and dotfiles preferences; everything about the container itself comes from
[`devcontainer.json`](/devcontainer), and everything about SSH comes from
`~/.ssh/config`.
