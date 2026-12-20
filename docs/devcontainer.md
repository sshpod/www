# Dev Containers

sshpod discovers and reads the project's `devcontainer.json`.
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

Strict JSONC (`//` and `/* ... */` comments) is accepted. If a string is
supplied where another type is expected, the error reports its type and
location. For an invalid keyword, it lists the accepted values and the
location. Both diagnostics withhold the submitted string.

## Supported properties

| Property | Notes |
| --- | --- |
| `name` | Used as the workspace label. |
| `image` | With the default `overrideCommand: true`, must provide `/bin/sh` and `sleep`. Base-image `devcontainer.metadata` can supply `remoteUser`, `containerUser`, `containerEnv`, `remoteEnv`, and `userEnvProbe` defaults. |
| `build` | Configuration-relative `dockerfile` and `context`, plus `args`, `target`, `cacheFrom` (untagged Buildah cache repositories populated with `podman build --layers --cache-to`), and validated `options` (`--add-host`, `--platform`, `--label`, `--network` `none`/`default`/`private`, `--no-cache`, `--pull`). |
| `dockerComposeFile`, `service`, `runServices` | One or more files for [Compose workspaces](/compose) on local and SSH Podman providers with a `podman compose` backend. |
| `features`, `overrideFeatureInstallOrder` | Build-time OCI references and relative local Feature directories beneath `.devcontainer`. Requires `@devcontainers/cli` 0.92.0+ on the provider. Existing project lockfiles are enforced and kept byte-identical. [Compose Features](/compose#features) require a frozen lockfile. |
| `workspaceFolder` | Defaults to `/workspaces/<workspace>`. |
| `workspaceMount` | String-form mount overriding the default bind of the source onto `workspaceFolder`. |
| `mounts` | String-form and object-form bind and named-volume mounts. |
| `runArgs`, `init`, `capAdd`, `securityOpt` | Validated runtime settings; host-impacting settings require [approval](/config#runtime-approvals). See [runtime options](#runtime-options). |
| `containerEnv`, `remoteEnv` | `containerEnv` applies at container creation; `remoteEnv` applies to sessions and container hooks (a `null` value unsets an inherited variable). Native OpenSSH stdio skips multiline values and warns with the variable names. See [environment transport](/openssh#environment-transport). |
| `containerUser`, `remoteUser`, `updateRemoteUserUID` | Process and session users, with automatic rootless mapping. See [users and image metadata](#users-and-image-metadata). |
| `userEnvProbe` | Defaults to `loginInteractiveShell`; see [session environment](/openssh#user-environment-probe). |
| `overrideCommand` | Defaults to `true` for image/Dockerfile workspaces; `false` retains the image command. |
| `appPort` | Publish TCP ports on the provider loopback; see [published ports](#published-ports). |
| `waitFor` | All valid values accepted; startup still waits through `postStartCommand`. |
| `hostRequirements` | Advisory CPU, memory, storage, and GPU requirements. |
| `shutdownAction` | Explicit `none` is supported. Workspace availability after the last logout or a provider reboot depends on [provider settings](/providers#recover-after-a-provider-reboot). |
| `forwardPorts`, `portsAttributes`, `otherPortsAttributes` | Used by [`sshpod forward`](/cli#forward) to bind local IPv4 loopback TCP listeners on request. |
| `customizations` | Exposed with resolved variables via [`sshpod customizations`](/cli#customizations). |
| `initializeCommand` | Runs on the selected host on each `up`, in the workspace directory. |
| `onCreateCommand`, `updateContentCommand`, `postCreateCommand`, `postStartCommand`, `postAttachCommand` | Run inside the container in string, array, or concurrent object form. |

## Dev Container Features

For projects using `features`, install stable Dev Container CLI `0.92.0` or
later on the provider (for example, `npm install --global @devcontainers/cli@0.92.0`).
The provider also needs `setsid` and `mkfifo` for Feature builds.
Local Feature directories beneath `.devcontainer` additionally require Bash, GNU
`tar`, coreutils, and findutils, and must contain only regular files and
directories.

- Feature installers run as `root` during the image build. Review Features and
  their dependencies before starting a project. Feature options can appear in
  generated image layers and build caches.

For an image-backed Compose service, see [Compose Features](/compose#features)
for lockfile, metadata, and runtime restrictions. For standalone image and
Dockerfile workspaces:

- Feature `init`, `capAdd`, and `securityOpt` requests merge with the project's
  settings. `init` is enabled if either requests it (a project `false` cannot
  cancel a Feature's `true`); capabilities and security options form canonical
  unions. The merged request needs the same [approvals](/config#runtime-approvals).
- Standalone workspaces also apply verified Feature `remoteEnv` defaults in
  installation order (from local Feature manifests and attributed Feature
  entries in `devcontainer.metadata`). Each Feature can override or remove
  (`null`) a base-image default or an earlier Feature's entry; project
  `remoteEnv` and session overrides (`--env-file`, `--env`) take precedence.
  Feature templates may reference `${containerEnv:NAME}`, but provider
  environment lookups (`${localEnv:NAME}`, `${env:NAME}`) are rejected and
  `SSHPOD*`, `REMOTE_CONTAINERS`, and `SSH_AUTH_SOCK` stay protected. Values
  are authenticated against a digest of the built image's `devcontainer.metadata`
  label on hooks, sessions, and `pull`.
- sshpod checks Feature requests after the build, before user mapping or any
  workspace container change. Installers have already run at this point.
  Features cannot grant approval or select raw `runArgs`.
- Feature mounts, entrypoints, lifecycle hooks, `privileged: true`, and other
  runtime properties remain unsupported. A local `dependsOn` dependency must be
  declared by the project; transitive OCI `dependsOn` dependencies are supported
  when pinned by a complete frozen `devcontainer-lock.json` (or
  `.devcontainer-lock.json` for a dotfile config), and when a lockfile exists
  every directly declared OCI Feature must also be present in it during both
  `check` and `up`. Indirect Features receive the same runtime approval policy.
- Local Feature manifests are checked as JSONC before building, including
  properties such as `waitFor` and `initializeCommand` that the builder omits
  from metadata. `check` reports their requests and validates local `remoteEnv`;
  OCI Feature metadata remains unresolved until the build. Omitted OCI metadata
  is not applied.
- Built metadata must preserve the base-image entries followed by entries for
  direct and locked transitive Features in installation order (and optionally a
  final project entry). A declared Feature may reuse an ID that also appears in
  the verified base-image prefix, attributing only its newly installed entry.
  Missing direct Features, repeated IDs after the base prefix, undeclared
  unlocked Features, repeated keys, labels over 64 KiB, or more than 128 entries
  are refused. Applied settings are recorded on the container and reported on
  resume; existing Feature containers need a rebuild to acquire newly supported
  settings.
- When a standalone Feature build fails, sshpod reports a safe diagnostic
  summary in the command error and in `sshpod logs` (identifying a uniquely
  matched declared Feature when possible) while keeping raw builder output
  private at every log level.
- The Feature builder stages configuration in a private directory under `/tmp`
  (`sshpod-feature.??????????`) and cleans it up on completion or signal.

## Runtime options

These options apply to image and Dockerfile workspaces. Compose service
settings belong in the Compose files. Run `sshpod check --provider local` to
see validation errors and approval requirements before starting.

| Setting | Accepted forms and behavior |
| --- | --- |
| Init | `"init": true` or one bare `"--init"` in `runArgs`; both together emit one flag. `init: false` conflicts with `--init`. Valued or repeated flags are rejected. No approval needed. |
| User namespace | One `--userns=keep-id` or `--userns=keep-id:uid=N,gid=N`, also split as `"--userns", "keep-id"`. IDs are unsigned 32-bit decimal values. No approval needed. |
| Capabilities | `"capAdd": ["NET_RAW"]`, `--cap-add=NET_RAW`, or split `--cap-add`, `NET_RAW`. Case and one `CAP_` prefix normalize; property and flag values merge and deduplicate. Every explicit addition needs `cap-add:<NAME>`, even a default capability. |
| Security options | `securityOpt` or joined/split `--security-opt`; exact tokens are listed below. Property and flag values merge and deduplicate. |
| Host network | One literal `--network=host` or split `--network`, `host`; requires `host-network`. Other modes, variables, duplicates, and `--net` are rejected. |

| Security token | Required approval |
| --- | --- |
| `label=disable` | `selinux-label-disable` |
| `seccomp=unconfined` | `seccomp-unconfined` |
| `apparmor=unconfined` | `apparmor-unconfined` |
| `no-new-privileges` | None; may prevent setuid or file-capability based operations |

```json
{
  "image": "alpine",
  "init": true,
  "capAdd": ["NET_RAW"],
  "securityOpt": ["no-new-privileges"]
}
```

```sh
sshpod up demo --provider local --allow cap-add:NET_RAW
```

Capability and security values must be literal individual tokens. Variables,
comma lists, unknown capabilities, and security profile paths are rejected.
Privileged execution and additions of `ALL` or `SYS_ADMIN` are always refused,
even with a grant. Every `--privileged` argument is rejected, including
`--privileged=false`; the property `"privileged": false` requests nothing.

Host networking shares the provider's network and loopback; broad binds can
expose services on its interfaces. It cannot be combined with nonempty
`forwardPorts` or `appPort`. Forwarding and OpenSSH relays also refuse observed
host or joined namespaces. Ordinary `ssh` and `exec` remain available.

Namespace values may use provider variables; option names cannot. A legacy
single variable-only `runArgs` element may resolve only to a complete
`--userns=keep-id` argument, optionally with UID/GID settings. Invalid arguments
are reported with their original zero-based index before host initialization.

### Vetted raw runArgs

`raw-run-args` approval permits only this additional list. Each entry must be
one `--name=value` element. Values may use project variables, but names are
literal. Detached values, short forms, and positional arguments are rejected.

| Option | Value |
| --- | --- |
| `--shm-size` | Positive integer size, at most `64g` |
| `--memory`, `--memory-reservation` | Integer size from `6m` through `1024g` |
| `--cpus` | Greater than zero, at most `1024`, up to three fractional digits; digits required on both sides of a decimal point |
| `--pids-limit` | Integer from `1` through `4194304` |
| `--ulimit` | `nofile=soft:hard` or `nproc=soft:hard`, with `1 <= soft <= hard <= 1048576` |
| `--hostname` | RFC 1123 name, at most 253 characters; labels of 1–63 ASCII letters, digits, or hyphens, without leading/trailing hyphens |

Sizes are integer bytes or use a case-insensitive `b`, `k`, `m`, or `g` suffix
in powers of 1024. Each option may occur once, except two `--ulimit` entries
with distinct limit types. For example:

```json
{
  "image": "alpine",
  "runArgs": ["--shm-size=1g", "--cpus=2.5", "--ulimit=nofile=1024:65536"]
}
```

```sh
sshpod up demo --provider local --allow raw-run-args
```

Accepted option values can appear in diagnostics and inspection. Diagnostics
for rejected `--env`, `-e`, or `--env-merge` entries withhold assigned values
and environment defaults, including in nested expressions. For a separate
assignment element, the diagnostic withholds the entire element. Set creation
environment variables in `containerEnv`. Exact spelling and order
enter the creation fingerprint. `status` records option names only; effects
are not fully observed. Podman and host limits may still reject valid requests.

Unlisted options remain refused, including raw publishing flags, devices,
mounts, environment files, labels, users, entrypoints, and container names.
`raw-run-args` grants no capability, security relaxation, or host network access;
those require their own grants. It never enables privileged execution.

## Workspace mounts

The default image/Dockerfile bind mounts the canonical provider checkout at
`workspaceFolder`, with `relabel=shared` (`z`). This lets SELinux-enforcing
providers read the checkout and permits sharing it between containers with
access to the mount. Podman skips relabeling when SELinux is disabled.

Relabeling recursively changes host labels and can take time for large
checkouts. Delete, rebuild, and rollback do not restore the previous labels.
When SELinux is enabled, sshpod rejects home roots, their ancestors,
protected top-level directories, and system trees before creating that mount.
Use a project subdirectory such as `~/src/project`. The guard follows provider
symlinks after `initializeCommand`; it does not isolate host hooks or prevent
concurrent path replacement.

Explicit `workspaceMount` and additional `mounts` do not get automatic
relabeling; their label options remain your responsibility. New [Compose
bindings](/compose#workspace-access-and-permissions) apply shared relabeling
(`z`) to the generated checkout bind on SELinux-enabled providers, while
companion services and repository-defined mounts retain their Compose settings.
`label=disable` disables label separation for the entire container; it does
not bypass the default mount's shared relabeling or source guard.

Existing containers with the exact older default-mount fingerprint can resume.
On SELinux providers, sshpod warns and recommends `rebuild` to acquire the
relabeling fix. Other creation changes still report drift.

### Read-only bind mounts

Bind objects accept the lowercase boolean `readonly` extension:

```json
{
  "image": "alpine",
  "mounts": [
    {
      "source": "${localWorkspaceFolder}/settings",
      "target": "/opt/settings",
      "type": "bind",
      "readonly": true
    }
  ]
}
```

`false` and omission keep the bind writable. Volume objects reject `readonly`,
even `false`; unknown object options are errors. The string equivalent is
`type=bind,source=${localWorkspaceFolder}/settings,target=/opt/settings,readonly`.
The object extension is outside the upstream schema. Changing access mode
requires `rebuild` for a fingerprinted container. Explicit binds receive no
SELinux options automatically.

### Named volumes under non-root home directories

Rootless Podman can create missing parent directories of a named-volume mount
target as container `root`. For example, mounting a volume at
`/home/vscode/.local/share/mise` can leave `/home/vscode/.local` unwritable to
`vscode`, causing hooks that create `$HOME/.local/bin` to fail.

Pre-create the parent and target directories with the intended ownership in the
image (for example in a `Dockerfile` `RUN install -d -o vscode -g vscode ...`
build step). To also opt into Podman's ownership adjustment on a dedicated
named volume, use a string mount in a standalone `devcontainer.json`:

```json
{
  "mounts": ["type=volume,source=infra-mise-data,target=/home/vscode/.local/share/mise,U=true"]
}
```

`U=true` recursively changes the volume's contents to match the container
process UID/GID (`containerUser` or image `USER`), leaving image parent
directories untouched. Verify ownership before enabling `U=true` on a shared or
populated volume, and run `sshpod rebuild` to apply mount changes to an
existing workspace.

## Users and image metadata

When creating a standalone image or Dockerfile workspace, sshpod reads defaults
from the base image's `devcontainer.metadata` label before installing Features.
The last applicable non-Feature entry wins per property:

- **`containerUser`**: used when the project omits `containerUser`, and
  participates in automatic user mapping and creation drift detection.
- **`remoteUser`**: used when the project omits `remoteUser` for sessions,
  hooks, and dotfiles.
- **`containerEnv` and `remoteEnv`**: supply defaults per variable name;
  project settings (including `remoteEnv: null` removals) and session overrides
  take precedence, while `SSHPOD*`, `REMOTE_CONTAINERS`, and `SSH_AUTH_SOCK`
  stay protected. Image templates may reference `${containerEnv:NAME}` in
  `remoteEnv`; provider lookups (`${localEnv:NAME}`, `${env:NAME}`) are
  forbidden.
- **`userEnvProbe`**: used when the project omits `userEnvProbe`.

Base Feature entries, lifecycle hooks, and security options in the base image's
label stay inert. Compose workspaces do not apply image metadata defaults.
Existing containers retain their earlier recorded behavior until rebuilt;
`status` reports the user and its source.

For new rootless image/Dockerfile containers, sshpod automatically maps a
non-root session user's UID/GID to the provider account through
`keep-id:uid=N,gid=N`, while preserving the image or configured process user.
The session selector is, in order: project `remoteUser`, image metadata
`remoteUser`, `containerUser`, image user, then root. Named accounts are resolved
from the prepared image. Automatic mapping needs Podman 4.3 or newer.

This maps IDs through the user namespace without rewriting image accounts.
Set `"updateRemoteUserUID": false` or an explicit `--userns` to opt out.
Root sessions, rootful providers, and Compose do not get automatic mapping.
Rebuild existing containers to opt in. sshpod records both process and session
IDs and reuses the numeric session identity; changing the effective selector
requires a rebuild. `status` compares the recorded mapping with the observed
namespace and reports mismatches or unavailable observations.

## Keeping the image command

Image and Dockerfile workspaces default to `overrideCommand: true`, replacing
the image command with a waiting shell. Set `false` to retain ENTRYPOINT and
CMD. The image must keep running and handle shutdown; `init` can add child
reaping and signal forwarding. Shell-form hooks and interactive shells still
need `/bin/sh`; array hooks and explicit executable commands run directly.

After starting an `overrideCommand: false` container, sshpod verifies the same
start instance stays running for at least one second within a 10-second
deadline before hooks, and checks again before success. An entrypoint that
exits, even successfully, fails startup. This is not a service readiness check.
Unknown start outcomes are not retried automatically. Errors name a provider
`podman logs --tail 20 <container-id>` command. Switching this setting requires
rebuild; legacy containers without a fingerprint must rebuild to use `false`.

## Published ports

`appPort` publishes TCP ports on the **provider's IPv4 loopback** at container
creation. It works for image and Dockerfile workspaces locally and over SSH,
requires no runtime approval, and never tunnels ports to the client. Use
[`sshpod forward`](/cli#forward) for client access.

```json
{
  "image": "alpine",
  "appPort": [8080, "9000:3000", "7000-7002:8000-8002/tcp"]
}
```

A number maps the same provider and container port. Strings use
`host:container` or equal-length ascending ranges; an explicit IPv4 loopback
prefix and `/tcp` suffix are optional. Ports are decimal integers from 1 through
65535 without leading zeros. Bare strings, other addresses, UDP, variables,
fractions, and overlapping host ports are rejected. Identical mappings merge;
limits are 128 entries and 256 ports in total.

Publishing requires an engine local to the provider and refuses Podman machine
guests. Unknown locality also fails. sshpod verifies locality before host hooks
and creation or restart, and checks the container network before starting it.
Host networking cannot be combined with `appPort`. Compose rejects `appPort`;
configure service ports in the Compose files instead.

`check`, `up`, and `status` report requested mappings; `up` and `status` also
report observed bindings. Changing mappings requires `rebuild`. A stopped
container retains its creation-time mappings.

## Host requirements

`hostRequirements` is advisory:

```json
{
  "image": "alpine",
  "hostRequirements": { "cpus": 4, "memory": "8gb", "storage": "20gb" }
}
```

`up` and `check --provider` warn when CPU, total memory, or available checkout
storage falls short or cannot be read. These warnings never enforce limits,
change approvals, or fail the operation. `doctor --provider` reports inventory;
`rebuild` does not compare capacity yet. Facts describe the provider host, even
when its Podman uses a virtual machine, and are unknown on non-Linux hosts.
Sizes use lowercase `kb`, `mb`, `gb`, or `tb` in powers of 1024, or bytes with
no suffix. Invalid types, overflow, and explicit `null` fail validation.
GPU requests warn that GPU access is not configured; `false` is quiet.

## Variable substitution

The planner resolves seven Dev Container variables in supported runtime settings
and tool customizations:

- `${localWorkspaceFolder}` and `${localWorkspaceFolderBasename}`
- `${containerWorkspaceFolder}` and `${containerWorkspaceFolderBasename}`
- `${localEnv:NAME}` (and `${localEnv:NAME:default}`), also `${env:NAME}` — reads the selected provider's environment
- `${containerEnv:NAME}` (and `${containerEnv:NAME:default}`) — in `remoteEnv`, reads the container environment
- `${devcontainerId}` — stable ID per workspace, provider, and checkout; survives rebuilds

Substitution preserves argument boundaries in array-form lifecycle hooks. Use
array form when a value may contain whitespace or shell syntax.

On SSH providers, referenced environment values are read once per operation and
kept in memory. A hook's changes are seen by the next operation. An unset value
uses its fallback; an empty value stays empty. Failed reads are errors, not
unset values. Provider environment lookup does not source login profiles;
`sshpod exec --env NAME` instead reads the client environment.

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
- **Reusing a standalone container started by Podman**: The next `sshpod up`
  runs `postStartCommand` once for that start in each client configuration.
  The first `up` with a new or upgraded client can also run the hook for the
  current start.
- **Interactive shell (`sshpod ssh`)**: `postAttachCommand` runs before the
  shell starts (`sshpod exec` runs the requested command directly without
  `postAttachCommand`).

If a lifecycle hook fails, setup stops and records the pending hook. Fix the
cause and run `sshpod up` again to resume from that hook. A hook interrupted
before its successful completion was recorded may run again.

Every valid `waitFor` value is accepted: `initializeCommand`, `onCreateCommand`,
`updateContentCommand` (the default), `postCreateCommand`, or `postStartCommand`.
`up`, `rebuild`, and `ssh --start` always finish every scheduled startup hook
through `postStartCommand`, including dotfiles, before returning. `waitFor`
does not make later hooks asynchronous. `up` never runs `postAttachCommand`,
and an image metadata `waitFor` is not applied.

::: warning Trust boundary
Review a project's `devcontainer.json` before starting it. `initializeCommand`
runs as your user on the selected host, `mounts` grant the declared host access,
and lifecycle commands run inside the container.
:::

## Configuration changes and rebuilds

New containers carry a SHA-256 fingerprint of creation settings — including the
image reference or Dockerfile path/contents/context/args/target, Features and
lockfile, mounts, workspace folder, `containerEnv`, `containerUser`, user
namespace mode, init, capabilities, security options, network mode, raw runtime
options, published ports, command override, and creation hooks.

- If creation settings change, `sshpod up` refuses to proceed and preserves the
  existing container and its run state. Revert the change to resume, or run [`sshpod rebuild`](/cli#rebuild)
  to stage a replacement with automatic rollback on failure.
- `remoteEnv` changes take effect on the next session. `remoteUser` changes also
  do so unless automatic mapping recorded a different selector; that requires
  a rebuild to establish the new identity.
- `rebuild` always re-prepares the image, even when only files in the Dockerfile
  build context changed.

For standalone workspaces with a creation record, the drift error lists
changed setting names. Environment and build argument values are withheld.
A numeric runtime option can show its old and new values.

```text
Changed creation settings:
  mounts: + volume worktrees -> /workspaces/worktrees
  mounts: - bind /srv/cache -> /cache (readonly)
  runArgs[2]: --pids-limit=4096 -> --pids-limit=4097
```

Mounts are matched by container target and shown as added, removed, changed,
or reordered. The report shows the source, target, type and supported literal
options when available. Other option values are redacted. If a mount has
ambiguous fields, such as fields supplied by a variable or quoted as CSV, it
is reported by position. Mount changes come first. Other settings follow by
name, with indexed settings sorted by number within a setting. The first
twelve lines are listed after matching mounts, followed by the number of
remaining changes. `runArgs[N]` uses the zero-based position in the
`runArgs` array. A removed entry uses its option number from the old record.

Records from 0.8.2 have mount digests and positions, so some prior mount
details are unavailable until a rebuild creates a new record. `up` explains
when a container has no record or this client cannot read it. The key lives in
the creating client's configuration directory.

Podman can quote values supplied through mount variables. If a string mount
uses a variable and resolves to withheld options or ambiguous fields, `up`
and `rebuild` withhold raw Podman creation diagnostics. A Podman refusal
names `workspaceMount` or `mounts[N]` as the setting that triggered
withholding. The failure may be unrelated to the mount. Write the substituted
option as a literal in `devcontainer.json` to see Podman's message. Literal
mounts keep normal diagnostics, and SSH and private environment delivery
failures report the stage that failed.

## Outside the supported runtime subset

- Compose custom `container_name`, `include`, `extends`,
  and `overrideCommand: true` (see [Compose workspaces](/compose))
- Feature runtime properties beyond `init`, `capAdd`, `securityOpt`, and standalone `remoteEnv`, plus unpinned transitive OCI Features
- `runArgs` outside the supported options below
- Rewriting user IDs in the image; automatic mapping uses a user namespace
- GUI/browser port actions (`openBrowser`, `openPreview`), command-regex port
  selectors, and automatic port elevation (`elevateIfNeeded`)
- Secrets metadata and unknown extensions remain inert

## Sibling worktrees

A new standalone container with its checkout mounted at `/workspaces/<name>`
gets a writable, 1 GiB tmpfs at `/workspaces` unless another configured mount
overlaps that path. From the checkout, run `git worktree add ../branch` to
create a sibling worktree as the session user. These worktrees disappear when
the container stops, while Git's registrations remain in the main checkout.
Use a dedicated named volume under `/workspaces` for persistent worktrees.
The provider checkout retains its own bind mount.

## Workspace identity and labels

New workspace containers automatically receive four environment variables that
take precedence over matching `containerEnv`, `remoteEnv`, and session overrides: `SSHPOD=true`,
`SSHPOD_WORKSPACE_ID` (workspace name), `SSHPOD_WORKSPACE_UID` (same stable
value as `${devcontainerId}`), and `REMOTE_CONTAINERS=true`. See
[Workspace identity](/troubleshooting#workspace-identity).

sshpod creates standalone containers directly with Podman:

```sh
podman create --name sshpod-<workspace>-<provider>.<hash> \
  --label sshpod.managed=true \
  --label sshpod.workspace=<workspace> \
  --label sshpod.provider=<provider> \
  [--env-file <private-file>] [--user U] [--mount ...] \
  <image>
```

sshpod verifies all three ownership labels before entering, starting, stopping,
or deleting an existing container. Because naming and labels are deterministic,
plain `podman ps`, `podman logs`, and `podman exec` work directly against an
sshpod workspace. See [naming rules](/providers#naming-rules) for recorded names
and compatibility with existing targets.
