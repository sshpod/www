# Troubleshooting

Check a host and a project before the first start, and read the latest
provisioning attempt when something fails. None of the commands below builds or
starts a container.

```sh
sshpod doctor --provider vm            # Podman, SSH authentication, Git and checkout tools
sshpod check --provider vm             # Dev Container compatibility plus provider readiness
sshpod status myproject --provider vm  # state, checkout, Git ref and pending setup
sshpod logs myproject --provider vm    # timeline of the latest up or rebuild
```

## Common situations

| Symptom | What to do |
| --- | --- |
| A lifecycle hook or dotfiles installer failed | Fix the cause, then run `up` again (or `ssh --start`) to resume at the pending step. |
| `apt-get` reports `Unable to mkstemp /tmp/apt.sig.*` after a multi-Feature build | See [`/tmp` permissions after multi-Feature builds](#tmp-permissions-after-multi-feature-builds). |
| A non-root hook cannot write under a named volume's parent directory | Pre-create the parent directories with the container user's ownership in the image (or opt into `U=true` for the volume contents); see [named volumes under non-root home directories](/devcontainer#named-volumes-under-non-root-home-directories). |
| `up` reports changed creation settings | Restore the previous settings, or run [`rebuild`](/cli#rebuild) to apply them. |
| A rebuild was interrupted | Run the same `rebuild` command again; it restores or finishes the replacement. |
| `provider "vm" is unreachable` | `ssh` exited 255: check the host, network, and SSH authentication with `doctor --provider vm`. |
| Podman missing on a provider | Install Podman there, or point the provider at another executable with `--podman`. |
| A project uses unsupported settings | Run `check` to list every blocker at once. |
| A runtime setting requires approval | Add the named provider `allow` entry or use `--allow` on `up`, `rebuild`, or `pull` with an explicit provider. See [approvals](/config#runtime-approvals). |
| OpenSSH reports a missing ProxyCommand executable after upgrading | Run the current binary through its stable path and use [`ssh-config --refresh`](/openssh#refresh-or-verify-entries). |
| A workspace is stopped after a provider reboot | Run `sshpod up <workspace> --provider <name>` and redeliver one-time secrets. If Podman reports a missing agent bind directory, see [provider reboot recovery](/providers#recover-after-a-provider-reboot) for the rebuild step. |
| `remote port forwarding failed for listen path` on an enforcing SELinux provider | See [SELinux agent forwarding](#selinux-agent-forwarding). |
| An edited configuration no longer parses or validates | Try [`ssh --recover` or `exec --recover`](/openssh#recovery-sessions) in the running container. |
| A target is busy | Let its active lifecycle operation finish, then retry; other targets can run concurrently. |
| An init-enabled container cannot be created | If Podman reports a missing init binary, install catatonit or correct `init_path` on the provider. Do not mount over `/run`. |
| `overrideCommand: false` exits during startup | Keep the image process running and use the provider log command named by the error. |
| A Compose project changed | Run `delete` then `up` with the same name, provider, and source to keep volumes. See [Compose](/compose). |
| `delete --purge` kept the checkout | The report names the reason: no creation receipt (reused or older checkout), another user of the checkout, or an unusual layout. The workspace is deleted as with plain `delete`; remove the checkout by hand only if you are sure nothing else uses it. |
| `secret put` cannot verify writable Podman tmpfs storage | Add a session-user-owned tmpfs mount (`U=true`, or `uid`/`gid` in Compose) and rebuild. See [session secrets](/secrets#prepare-the-workspace). |
| `secret put` or `secret rm` reports the secret mount busy | Another secret operation holds the lock; retry when it finishes. If an operation was killed hard, `down` and `up` clear the tmpfs. |
| A Compose Feature is missing from the lockfile | Run `devcontainer upgrade --workspace-folder .`, review and commit the lockfile, then retry `up`. Include direct and transitive OCI dependencies. |
| A locked Feature lacks `dev.containers.metadata` | Pin a version published with the manifest annotation, or use the Feature in a standalone image or Dockerfile workspace. See [Compose Features](/compose#features). |
| Commits in a workspace have no author | Configure `user.name` and `user.email` in the image or dotfiles, or pass [`--git-identity`](/openssh#git-identity-for-ssh-and-exec) to `ssh` or `exec`. |
| The agent works in the shell but a hook cannot sign | Pass `--forward-agent` to the command that runs the hook. The provider default enables [session forwarding](/openssh#client-agent-in-workspace-commands) only. |
| The first `up` fails with Git's `Permission denied (publickey)` | Give the provider account an SSH key for the Git host, or use HTTPS with a provider-side Git credential helper. `--forward-agent` applies inside the workspace after checkout. |
| OpenSSH refuses the key after `ssh-config` authorized it | Check the entry's `User`. Authorization fills in a missing login name when it can resolve the workspace session user. If the lookup failed, pass `--user` with the session login. For a different login, configure that account's keys in the workspace. |
| `ssh-config --sshpod-agent` rejects a public key | `sshpod-agent` supports Ed25519, RSA, and NIST ECDSA (`nistp256`/`nistp384`/`nistp521`) keys without `authorized_keys` options. If your local agent holds an `sk-*` security key, pass a compatible `.pub` file with `--authorize-key`. |
| `sshpod-agent` staging reports no writable, executable location | Make `XDG_STATE_HOME` / `~/.local/state`, a private `0700` `XDG_RUNTIME_DIR`, or a temporary filesystem (`TMPDIR`, `/tmp`, `/dev/shm`, `/var/tmp`) writable and executable (not `noexec`) for the workspace session user. |
| `sshpod-agent` download fails on an air-gapped client | Stage the pinned `SHA256SUMS` and `.tar.gz` release files locally and point [`sshpodAgent.releaseDir`](/config#sshpodagent) at that directory. |

### `/tmp` permissions after multi-Feature builds

Rootless Podman `5.8.11` (for example on Fedora 44) can change `/tmp` from
`1777` to `0755` during a multi-Feature build, causing `apt-get update` (`_apt`)
or non-root sessions to fail writing temporary files. Podman `5.4.2` preserves
mode `1777`.

If the build finishes but hooks or sessions fail on `/tmp`, add a sticky tmpfs
mount to your standalone `devcontainer.json` and run `sshpod rebuild`:

```json
{
  "mounts": ["type=tmpfs,destination=/tmp,tmpfs-mode=1777"]
}
```

Feature installers run before runtime mounts are attached; if an installer
itself fails because of this Podman regression, build on a provider whose
Podman/Buildah version preserves `/tmp` permissions.

## Provider readiness

`doctor --provider <name>` checks the configured Podman executable and runtime.
For SSH providers it also checks non-interactive authentication against an
already trusted host key, Git, and the utilities used for remote checkouts
(`flock`, `mktemp`, `mv -nT`). Configuration reads also require coreutils
`timeout` and `head`; submodule initialization uses `xargs -0`, `sed`, and `cut`.
The optional `Dev Container CLI` and `Python 3` rows show `skip` when those
tools are missing. Python 3 is used by `delete --purge`.
A failed required check returns a nonzero exit status, so
the command works in scripts and CI. Advisory `warn` results do not change the
exit status.

| Runtime check | Result |
| --- | --- |
| Rootless | Pass for rootless Podman; warn for rootful or unknown mode |
| Subordinate UIDs / GIDs | Pass when each effective mapping has a range larger than one ID; fail for rootless mode without one; warn if unknown; skip for rootful mode |
| SELinux | Pass for enforcing or disabled; warn for permissive or an unknown enabled mode |

For missing subordinate ranges, arrange entries in `/etc/subuid` and
`/etc/subgid`, install `newuidmap` / `newgidmap`, and run `podman system migrate`.
The check reads Podman's effective mappings, not just those files. A passing
range does not guarantee every requested `keep-id` mapping fits.

Enforcing SELinux needs no extra option for the default standalone workspace
mount or new Compose checkout binds: both use shared relabeling (`z`). Explicit
mounts remain the project's responsibility; see
[workspace mounts](/devcontainer#workspace-mounts).
An older engine can pass readiness while reporting runtime details as unknown.
For a remote Podman engine, an enabled SELinux mode remains unknown.
On an enforcing SSH provider, the `SELinux agent forwarding` row shows `skip`
and explains which [policy permission](#selinux-agent-forwarding) to check.

The report also inventories CPU, memory, and available storage; unknown facts
are not passes. On SSH providers, disabled login lingering produces an advisory
when the system reports it. If workspaces must survive the last login session,
enable lingering for the rootless Podman account. When `restart: unless-stopped`
is configured, doctor checks whether `podman-restart.service` is enabled for boot.
The `Podman unless-stopped` row checks whether the installed boot and
shutdown commands honor the policy. When enabling the service would help,
doctor prints the command for the selected systemd manager. A disabled
service is reported as `skip` if the installed unit starts only `always`
containers. Run `sshpod up` after reboot if the unit cannot restart the workspace.
See [provider reboot recovery](/providers#recover-after-a-provider-reboot).
These runtime checks also appear in `check --provider`.

If a probe times out during a Podman runtime or Compose check, that check is
reported as skipped with an incomplete inspection, and completed checks are kept.

## SELinux agent forwarding

On an enforcing SSH provider, Podman labels the agent bind directory
`container_file_t`. The provider policy must let the OpenSSH session domain
(`sshd_session_t` on recent Fedora) create and remove sockets there.

If `sshpod exec --forward-agent` or a startup hook reports
`remote port forwarding failed for listen path`, run
`sshpod doctor --provider vm` and ask the provider administrator to check
the SELinux audit log. For a matching denial, use a provider policy that
permits the required socket operations and retains workspace label separation.

For an interactive OpenSSH connection, a [workspace host entry with forwarding
enabled](/openssh#agent-forwarding) carries the agent to the workspace's own SSH
server. That path is available even when provider policy blocks the relay used
by `sshpod exec --forward-agent` and lifecycle hooks.

## Project compatibility

`check` discovers or selects a Dev Container in the current checkout and runs
the same static checks as `up`. It reports unsupported properties together and
lists checks that require the provider, such as image metadata, Compose service
resolution, Feature installation, or variable substitution. With `--provider`,
it also runs the readiness checks and looks for the Compose backend or Dev
Container CLI when the project needs them. It never clones, builds, or runs hooks.

`check` lists `Requires approval` or `Approved by provider` for runtime requests.
For local Features it validates the manifest (including `remoteEnv`) and reports
requested runtime settings; when a lockfile exists it also verifies that every
directly declared OCI Feature is pinned, while OCI Feature runtime metadata
stays unresolved until a build. It also
reports multiline `remoteEnv` values that the default OpenSSH server will skip,
the effective `userEnvProbe`, accepted `waitFor` behavior, requested
`appPort` mappings, and the required `--subdir` when run from a subdirectory of a
local clone with an SSH provider selected. `hostRequirements` shortfalls or unknown facts are warnings and
do not fail the check. Compose service settings remain outside runtime approval
coverage, which the report explicitly notes.

```sh
sshpod check
sshpod check --config .devcontainer/rust/devcontainer.json
sshpod check --provider vm
```

## Provisioning logs

```sh
sshpod logs demo --provider vm
```

The log contains timestamped stages, hook outcomes, and failure summaries for
checkout, configuration loading, image builds, failed standalone Feature builds
(safe summary without raw builder output), container creation, and Compose
startup. It includes failed attempts even when the target was never saved, and
you can read it while the SSH host is offline or after deleting the workspace.

sshpod keeps up to 16 KiB of recent entries per target in
`logs/<workspace>/<provider>.log` next to its configuration. Each attempt
replaces the previous log. Raw subprocess output stays in the live terminal.

## Progress and verbosity

`up`, `rebuild`, `down`, and `delete` report lifecycle stages on stderr, each
line starting with an ISO 8601 UTC timestamp and followed by the elapsed time.
Git, Podman, and lifecycle command output streams as it runs.

```sh
SSHPOD_LOG_LEVEL=debug sshpod up demo --provider local
SSHPOD_LOG_LEVEL=warn sshpod down demo --provider local
sshpod up demo --provider local >result.txt 2>progress.log
NO_COLOR=1 sshpod up demo --provider local
```

`SSHPOD_LOG_LEVEL` accepts `emerg`, `alert`, `crit`, `error`, `warn`, `notice`,
`info` (default), or `debug`. A green `done` label marks successful completion.

## Workspace identity

Inside a workspace, scripts and shell prompts can rely on these variables:

| Variable | Value |
| --- | --- |
| `SSHPOD` | `true` inside an sshpod workspace |
| `SSHPOD_WORKSPACE_ID` | The workspace name from `sshpod up` |
| `SSHPOD_WORKSPACE_UID` | Stable identifier of the workspace target, also `${devcontainerId}` |
| `REMOTE_CONTAINERS` | `true`, for tools that recognize this Dev Container marker |

```sh
sshpod exec demo --provider local -- printenv SSHPOD SSHPOD_WORKSPACE_ID SSHPOD_WORKSPACE_UID
```

Containers created before these variables existed pick them up after
`sshpod rebuild`.
