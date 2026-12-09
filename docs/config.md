# Configuration

sshpod keeps its own state in a single YAML file: the providers you have defined,
and the workspace targets bound to them. Nothing else.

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

dotfiles:
  repository: https://github.com/example/dotfiles.git
  script: install.sh

providers:
  local:
    type: local

  sandbox:
    type: ssh
    host: sandbox

  infra-vm:
    type: ssh
    host: build-host
    podman: podman
    sshArgs:
      - -J
      - bastion

workspaces:
  myproject:
    targets:
      local:
        source: /home/me/projects/myproject
      sandbox:
        source: git@github.com:example/myproject.git
        devcontainer: .devcontainer/rust/devcontainer.json
```

## `dotfiles` and `targetOptions`

Add a top-level `dotfiles` block (`repository`, plus optional `script`
defaulting to `install.sh`) to bootstrap new workspaces from a personal dotfiles
repository. Per-target overrides and extended target metadata (such as per-target
`dotfiles`, `inheritDotfiles`, requested Git refs, and Compose project identity)
are stored under `targetOptions.<workspace>.<provider>`. See
[Personal dotfiles](/dotfiles).

## `providers`

A map of provider name to definition. Only `local` and `ssh` types exist.

| Key | Applies to | Default | Meaning |
| --- | --- | --- | --- |
| `type` | both | — | `local` or `ssh`. Required. |
| `host` | `ssh` | — | OpenSSH host, `user@host`, or `~/.ssh/config` alias. Required for `ssh`. |
| `podman` | both | `podman` | Podman-compatible executable or path used on that provider. |
| `sshArgs` | `ssh` | `[]` | Extra connection arguments passed to the system `ssh` command. |

Because `podman` and `sshArgs` have defaults, a minimal provider needs only
`type` (plus `host` for SSH). `defaultProvider`, custom `podman` paths, and
`sshArgs` all take effect during workspace operations.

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
inactivity state. sshpod stores only its own providers and workspace target
state; everything about the container itself comes from
[`devcontainer.json`](/devcontainer), and everything about SSH comes from
`~/.ssh/config`.
