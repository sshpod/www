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
`sshpod up git@github.com:example/compose-demo.git --provider vm`.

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

## Changes and limits

sshpod detects drift in the resolved Compose model, including values read from
`.env` or service environment files. To apply a change, run `delete` followed by
`up` with the same workspace name, provider, and source to keep the volumes.

The current runtime accepts one Compose file inside the checkout. Use Compose
`volumes` for extra mounts. Custom `container_name`, `include`, `extends`, Dev
Container Features, and `overrideCommand: true` are not supported yet.
