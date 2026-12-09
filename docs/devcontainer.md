# Dev Containers

sshpod reads the same `devcontainer.json` that other Dev Container tools read.
The [Dev Container specification](https://containers.dev/implementors/spec/) is
the compatibility target: sshpod follows it where practical instead of defining
an sshpod-specific workspace format.

The parser models the official base schema. Unknown top-level properties are
preserved and reported as warnings for forward compatibility, while malformed
known properties remain errors. Unsupported runtime properties fail clearly
before container creation so you always know what sshpod did and did not act on.
Run [`sshpod check`](/cli#check) inside a checkout to inspect compatibility
before starting a workspace.

## Discovery

Locations are searched in specification order:

1. `.devcontainer/devcontainer.json`
2. `.devcontainer.json`
3. `.devcontainer/<folder>/devcontainer.json` (one level of nesting)

If several nested configurations exist, an interactive terminal prompts for one;
non-interactive callers pass `--config <workspace-relative-path>`. The choice is
saved to the workspace target, so it only has to be made once. When nothing is
found, sshpod stops with an error listing the locations it checked — it never
invents a default environment.

Strict JSONC (`//` and `/* ... */` comments) is accepted.

## Supported properties

| Property | Notes |
| --- | --- |
| `name` | Used as the workspace label. |
| `image` | Must provide `/bin/sh` and `sleep`. sshpod warns if the image carries a `devcontainer.metadata` label because it does not merge label-defined defaults, users, or hooks. |
| `build` | Configuration-relative `dockerfile` and `context`, plus `args`, `target`, `cacheFrom` (untagged Buildah cache repositories populated with `podman build --layers --cache-to`), and validated `options` (`--add-host`, `--platform`, `--label`, `--network` `none`/`default`/`private`, `--no-cache`, `--pull`). |
| `dockerComposeFile`, `service`, `runServices` | Single-file [Compose workspaces](/compose) on local and SSH Podman providers with a `podman compose` backend. |
| `features`, `overrideFeatureInstallOrder` | Build-time OCI references and relative local Feature directories beneath `.devcontainer`. Requires `@devcontainers/cli` 0.92.0+ on the provider. Existing project lockfiles are enforced and kept byte-identical. |
| `workspaceFolder` | Defaults to `/workspaces/<workspace>`. |
| `workspaceMount` | String-form mount overriding the default bind of the source onto `workspaceFolder`. |
| `mounts` | String-form and object-form bind and named-volume mounts. |
| `runArgs` | Rootless user namespace mapping via `--userns=keep-id` or `--userns=keep-id:uid=…,gid=…`. |
| `containerEnv`, `remoteEnv` | `containerEnv` applies at container creation; `remoteEnv` applies to sessions and container hooks (a `null` value unsets an inherited variable). |
| `containerUser`, `remoteUser` | `containerUser` applies at creation; `remoteUser` applies to sessions and container hooks. |
| `forwardPorts`, `portsAttributes`, `otherPortsAttributes` | Used by [`sshpod forward`](/cli#forward) to bind local IPv4 loopback TCP listeners on request. |
| `customizations` | Exposed with resolved variables via [`sshpod customizations`](/cli#customizations). |
| `initializeCommand` | Runs on the selected host on each `up`, in the workspace directory. |
| `onCreateCommand`, `updateContentCommand`, `postCreateCommand`, `postStartCommand`, `postAttachCommand` | Run inside the container in string, array, or concurrent object form. |

## Dev Container Features

For projects using `features`, install stable Dev Container CLI `0.92.0` or
later on the provider (for example, `npm install --global @devcontainers/cli@0.92.0`).
Local Feature directories beneath `.devcontainer` additionally require Bash, GNU
`tar`, coreutils, and findutils, and must contain only regular files and
directories.

- Feature installers run as `root` during the image build. Review Features and
  their dependencies before starting a project, and keep credentials out of
  Feature options (which can appear in generated image layers and build caches).
- Image-baked tools and environment variables work. If Feature metadata requests
  additional runtime behavior (such as a mount, capability, or lifecycle hook),
  sshpod reports the unsupported property before creating the container.
- The Feature builder stages configuration in a private directory under `/tmp`
  (`sshpod-feature.??????????`) and cleans it up on completion or signal.

## Variable substitution

The planner resolves seven Dev Container variables in supported runtime settings
and tool customizations:

- `${localWorkspaceFolder}` and `${localWorkspaceFolderBasename}`
- `${containerWorkspaceFolder}` and `${containerWorkspaceFolderBasename}`
- `${localEnv:NAME}` (and `${localEnv:NAME:default}`) — reads the selected provider's environment
- `${containerEnv:NAME}` (and `${containerEnv:NAME:default}`) — in `remoteEnv`, reads the container environment
- `${devcontainerId}` — stable ID per workspace, provider, and checkout; survives rebuilds

Substitution preserves argument boundaries in array-form lifecycle hooks. Use
array form when a value may contain whitespace or shell syntax.

## Lifecycle order

Lifecycle commands accept string form (run via `/bin/sh -c`), argv-array form
(run directly), and object form (named commands run concurrently in batches of
up to 16, waiting for all commands in the stage before advancing):

- **Every `up`**: `initializeCommand` runs on the selected host in the workspace
  directory.
- **New container**: `onCreateCommand` → `updateContentCommand` →
  `postCreateCommand` → [personal dotfiles](/dotfiles) (if configured) →
  `postStartCommand`.
- **Restarting a stopped container**: `postStartCommand`.
- **Interactive shell (`sshpod ssh`)**: `postAttachCommand` runs before the
  shell starts (`sshpod exec` runs the requested command directly without
  `postAttachCommand`).

If a lifecycle hook fails, setup stops and records the pending hook. Fix the
cause and run `sshpod up` again to resume from that hook.

::: warning Trust boundary
Review a project's `devcontainer.json` before starting it. `initializeCommand`
runs as your user on the selected host, `mounts` grant the declared host access,
and lifecycle commands run inside the container.
:::

## Configuration changes and rebuilds

New containers carry a SHA-256 fingerprint of creation settings — including the
image reference or Dockerfile path/contents/context/args/target, Features and
lockfile, mounts, workspace folder, `containerEnv`, `containerUser`, user
namespace mode, and creation hooks.

- If creation settings change, `sshpod up` stops and preserves the existing
  container. Revert the change to resume, or run [`sshpod rebuild`](/cli#rebuild)
  to stage a replacement with automatic rollback on failure.
- Changes to per-session settings (`remoteEnv`, `remoteUser`) take effect on the
  next session without a rebuild.
- `rebuild` always re-prepares the image, even when only files in the Dockerfile
  build context changed.

## Outside the supported runtime subset

- Multi-file Compose configurations, custom `container_name`, `include`, `extends`, Compose + Dev Container Features, and `overrideCommand: true` (see [Compose workspaces](/compose))
- Feature-defined runtime metadata (mounts, capabilities, hooks, security options)
- Generic `runArgs` beyond `--userns=keep-id`
- `waitFor`, automatic UID updates (`updateRemoteUserUID`), and environment probing
- GUI/browser port actions (`openBrowser`, `openPreview`), command-regex port
  selectors, and automatic port elevation (`elevateIfNeeded`)
- Secrets metadata and unknown extensions remain inert

## Workspace identity and labels

New workspace containers automatically receive four environment variables that
take precedence over matching `containerEnv` entries: `SSHPOD=true`,
`SSHPOD_WORKSPACE_ID` (workspace name), `SSHPOD_WORKSPACE_UID` (same stable
value as `${devcontainerId}`), and `REMOTE_CONTAINERS=true`. See
[Workspace identity](/troubleshooting#workspace-identity).

sshpod creates standalone containers directly with Podman:

```sh
podman create --name sshpod-<workspace>-<provider> \
  --label sshpod.managed=true \
  --label sshpod.workspace=<workspace> \
  --label sshpod.provider=<provider> \
  [--env K=V ...] [--user U] [--mount ...] \
  <image>
```

sshpod verifies all three ownership labels before entering, starting, stopping,
or deleting an existing container. Because naming and labels are deterministic,
plain `podman ps`, `podman logs`, and `podman exec` work directly against an
sshpod workspace.
