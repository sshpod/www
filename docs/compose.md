# Compose workspaces

Use a Compose file when your project needs a development container plus
companion services such as a database. Compose workspaces work on local and SSH
providers.

## Requirements

On the provider, install Podman and a `podman compose` backend that accepts a
second Compose file on stdin and supports `config --format json`. The live
workflow was verified with Docker Compose 2.26 running against Podman. Run
`sshpod check --provider <name>` to confirm the backend is available.

## Example

`.devcontainer/devcontainer.json`:

```json
{
  "dockerComposeFile": "../compose.yaml",
  "service": "app",
  "runServices": ["app", "db"],
  "workspaceFolder": "/workspaces/compose-demo"
}
```

`compose.yaml` at the checkout root. The app keeps running so sshpod can open a
shell, and the database is reachable from the app as `db`:

```yaml
services:
  app:
    image: docker.io/library/alpine:3.22
    command: ["sleep", "infinity"]
  db:
    image: docker.io/library/postgres:18-alpine
    environment:
      POSTGRES_HOST_AUTH_METHOD: trust
```

From the checkout, with a registered local provider:

```sh
sshpod up compose-demo --provider local
sshpod exec compose-demo --provider local -- pwd
sshpod ssh compose-demo --provider local
sshpod down compose-demo --provider local
sshpod delete compose-demo --provider local
```

On an SSH provider, commit the files to a repository the host can read and run
`sshpod up https://example.com/project.git --provider vm`.

## Behavior

- sshpod bind-mounts the checkout at `workspaceFolder` on the selected
  `service`. Shells, commands, and lifecycle hooks run in that service.
- `runServices` limits the launch to the listed services plus the workspace
  service and their dependencies. Omit it to start the default services and the
  workspace service, even when that service declares a profile.
- `down` stops the project; `delete` removes its containers and project
  networks. Both use the saved project identity, so they work after the Compose
  file or checkout is gone.
- Named volumes are kept and reused when the same workspace, provider, and
  source are brought up again.

## Multiple Compose files

```json
{
  "dockerComposeFile": ["../compose.yaml", "compose.dev.yml"],
  "service": "app",
  "workspaceFolder": "/workspaces/compose-demo"
}
```

Entries resolve relative to `devcontainer.json` on the provider. Compose gets
them in listed order, followed by sshpod's override. It runs in the first file's
directory, so relative paths inside every file, including build contexts,
mounts, `.env`, and `env_file`, use that directory.

Each entry must resolve to a regular file inside the checkout. Limits are
16 entries, 1 MiB per file, and 4 MiB total; repeats retain their positions and
count toward limits. Empty lists are rejected. Partial overrides and `!reset`
/ `!override` tags are accepted. Services and profiles come from the merged
model, including additions from later files. Errors identify the entry before
services start.

New workspace service containers use the [recorded hashed name](/providers#naming-rules).
Existing Compose workspaces keep their earlier service name. Another target's
container holding that name blocks startup. Project names remain `sshpod-`
followed by 32 hexadecimal digits.

## Features

Declare `features` in `devcontainer.json` for an image-backed workspace
service. In the merged Compose files, the selected service must have an
`image` and omit both `build` and `platform`. Companion services keep their
own images, builds, and pull policies.

The provider needs the [Feature build prerequisites](/devcontainer#dev-container-features),
including `setsid` and `mkfifo`. Generate the lockfile beside the selected
configuration and commit it:

```sh
devcontainer upgrade --workspace-folder .
```

The frozen `devcontainer-lock.json` (named `.devcontainer-lock.json` beside a
`.devcontainer.json`) must pin every direct and transitive OCI Feature by
SHA-256 digest. Each must be published with the `dev.containers.metadata`
manifest annotation. Local `./` Features are hashed and need no lockfile
entry. The build uses `--frozen-lockfile` and fails if it would change the file.

sshpod honors the workspace service's base image pull policy (`always`,
`never`, or `missing`, the default). It installs the Features into a private
local image and applies that image with `pull_policy: never` only to the
workspace service. Feature `containerEnv` is baked into that image. Runtime
requests such as capabilities, mounts, and hooks are rejected even with
provider approval. On restart, sshpod reuses the verified image without
rebuilding. It checks the container image before running any container hook.

## Changes and limits

sshpod detects drift in the resolved Compose model, including values read from
`.env` or service environment files. To apply a change, run `delete` followed by
`up` with the same workspace name, provider, and source to keep the volumes.

Every listed file participates in drift detection: adding, removing, reordering,
repeating, or editing an entry blocks reuse. Single-file fingerprints stay
compatible. Multi-file workspaces use a newer fingerprint that older releases
cannot load; delete those targets with this release before downgrading.

Use Compose `volumes` for extra mounts and Compose service ports for publishing.
Custom `container_name`, `include`, `extends`, multi-document YAML,
`overrideCommand: true`, Dev Container `mounts`, `appPort`, `runArgs`,
and top-level init, capability, or security requests are not supported.
Automatic user mapping, default-mount SELinux relabeling, subdirectory targets,
and recovery sessions are not applied to Compose.

The [runtime approval policy](/config#runtime-approvals) does not inspect or
authorize service settings in Compose files, including capabilities and network
settings. Review the files before running them; `check` reports this boundary.
