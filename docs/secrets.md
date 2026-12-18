# Session secrets

Some credentials should exist in a workspace only for a working session: an
admin kubeconfig unlocked for a maintenance window, a short-lived token, a key
you remove again afterwards. `sshpod secret put` streams client files straight
into a tmpfs inside the running container, `sshpod secret rm` removes them, and
`down` clears them with the container. Nothing is written to disk on the
provider or in the container.

```sh
sshpod secret put demo ./kubeconfig ./token --to /run/secrets/admin
sshpod status demo --secrets
sshpod secret rm demo --to /run/secrets/admin
```

Session secrets work with local and SSH providers running native Linux Podman.
Podman remote mode, including a provider configured with `CONTAINER_HOST`, is
not supported.

## Automatic mappings

On a trusted workspace, sshpod can deliver client files for you on every start,
before any lifecycle hook runs, so `postCreateCommand` and later hooks can use
them. Mappings live in your own sshpod configuration; nothing in the repository
can request a client file.

```sh
sshpod secret map demo ~/.kube/config --to /run/sshpod-secrets/files/kubeconfig --provider vm
sshpod secret maps demo --provider vm
sshpod rebuild demo --provider vm
sshpod secret unmap demo --to /run/sshpod-secrets/files/kubeconfig --provider vm
```

`maps` and `unmap` operate offline, and `map` is also offline for standalone
workspaces: they check the client file and save its absolute path, without
starting a container or sending file contents. For Compose workspaces, `map`
verifies the dedicated `/run/sshpod-secrets` tmpfs on the running workspace
service first. You can also edit `config.yaml` directly:

```yaml
targetOptions:
  demo:
    vm:
      secretMappings:
        - client: /home/me/.kube/config
          to: /run/sshpod-secrets/files/kubeconfig
```

For standalone workspaces, when mappings exist sshpod adds its own tmpfs at
`/run/sshpod-secrets`, owned by the session user, when it creates the
container. An existing standalone container without it needs one `rebuild`. Each
destination is a unique name directly under `/run/sshpod-secrets/files/`.

For Compose workspaces, declare a dedicated tmpfs at `/run/sshpod-secrets` on
the workspace service with ownership for the session user, then run
`sshpod secret map` while that service is running. sshpod ties the registration
to the verified container and session user; replacing the service or changing
the session user requires registering again. Unmapping the last entry clears the
registration on the next `up` or warm `ssh --start`.

Every `up` (even on a running workspace), `ssh --start` and `rebuild`
delivers the whole mapped set atomically and removes files that are no longer
mapped. If delivery fails, hooks do not run. `rebuild` checks every client
file before it stops the running container. `initializeCommand` and the
container entrypoint run earlier and cannot rely on the files. After a restart
outside sshpod, the files are missing until the next sshpod start; plain `ssh`
and `exec` do not refresh them.

Files are mode `0400` in a `0500` directory. That restricts access but is
**not immutability**: the session user can change the modes or copy the data.

## Prepare the workspace

The target must sit on a tmpfs that Podman created for the container and that
the session user can write. For image and Dockerfile workspaces, add the mount
to `devcontainer.json` before the container is created:

```json
{
  "mounts": ["type=tmpfs,destination=/run/secrets,tmpfs-mode=0700,U=true"]
}
```

On rootless Podman a tmpfs is owned by root with mode 0700 by default; `U=true`
hands it to the container user, so make sure the session runs as that user.

Compose workspaces declare the tmpfs on the workspace service instead, with the
session user's IDs:

```yaml
services:
  app:
    tmpfs:
      - /run/secrets:mode=0700,uid=1000,gid=1000
```

[Rebuild](/cli#rebuild) an existing standalone workspace to apply a new mount;
for Compose, preserve work in the writable layer and replace the stack with
`delete` followed by `up`.

The image needs `/bin/sh`, `cat`, `mkdir`, `ln`, `mv` with `-T`, `rm`, `rmdir`,
`chmod` and `wc`, which BusyBox and GNU coreutils both provide. Python and tar
are not needed. sshpod checks for these tools and refuses with a clear message
when one is missing.

## Publishing and replacing

`secret put` publishes 1 to 64 regular files, up to 1 MiB combined, under the
target directory using their basenames. On success it confirms the number of
files and the workspace destination, for example
`Published 2 files to "/run/secrets/app" on workspace "demo"`.
Symlinks anywhere in a client path,
directories, FIFOs and devices are refused, and every file is opened and checked
before any byte is sent.

The target is a link that sshpod manages. Its parent must already exist on the
tmpfs; an existing directory, file or foreign link at the target is refused.
Each `put` replaces the whole set: files are staged on the same tmpfs, checked
against their expected names and sizes, written as mode 0600 by the session
user, and then made visible by atomically replacing the link. A reader that opens
files by path sees either the complete old set or the complete new set; two
separate opens can still straddle a switch, and there is no multi-file snapshot.

Concurrent `put` and `rm` commands on the same tmpfs, even from different
clients, are serialized by a lock; the last publication wins. An interrupted
transfer cleans up its staging files and never publishes a partial set.

## Inspecting and removing

`status --secrets` adds one container probe and lists each published target,
its file names and its age; it never reads file contents. Plain `status` stays
unchanged. With `--output json`, see the `secrets` fields in the
[CLI reference](/cli#status-fields).

`secret rm` removes only a link sshpod published for that target, then deletes
the listed files and their directories without recursive removal. Removing an
absent target succeeds, so it is safe to retry. The command confirms the
workspace destination after a successful removal, for example
`Removed the managed files at "/run/secrets/app" on workspace "demo"`.

If publication or removal skips incomplete files, the warning follows
`SSHPOD_LOG_LEVEL`. `status --secrets` still reports skipped files.

## Security limits

- **tmpfs can swap.** Host swap and crash dumps are outside sshpod's control.
- Root and other privileged processes on the provider or in the container, and
  any process running as the session user, can read the files.
- Removal cannot revoke copies already made or files already open.
- Use trusted providers and workspaces: a malicious workspace can falsify the
  checks sshpod runs inside it.
- File names, sizes and timing are visible metadata; contents never appear in
  arguments, environment variables, logs or diagnostics.
