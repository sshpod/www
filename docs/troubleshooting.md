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
| `up` reports changed creation settings | Restore the previous settings, or run [`rebuild`](/cli#rebuild) to apply them. |
| A rebuild was interrupted | Run the same `rebuild` command again; it restores or finishes the replacement. |
| `provider "vm" is unreachable` | `ssh` exited 255: check the host, network, or credentials with `doctor --provider vm`. |
| Podman missing on a provider | Install Podman there, or point the provider at another executable with `--podman`. |
| A project uses unsupported settings | Run `check` to list every blocker at once. |
| A Compose project changed | Run `delete` then `up` with the same name, provider, and source to keep volumes. See [Compose](/compose). |

## Provider readiness

`doctor --provider <name>` checks the configured Podman executable and runtime.
For SSH providers it also checks non-interactive authentication against an
already trusted host key, Git, and the utilities used for remote checkouts
(`flock`, `mktemp`, `mv -nT`). Optional tools, such as the Dev Container CLI,
appear as skipped. A failed required check returns a nonzero exit status, so
the command works in scripts and CI.

If a probe times out during a Podman runtime or Compose check, that check is
reported as skipped with an incomplete inspection, and completed checks are kept.

## Project compatibility

`check` discovers or selects a Dev Container in the current checkout and runs
the same static checks as `up`. It reports unsupported properties together and
lists checks that require the provider, such as image metadata, Compose service
resolution, Feature installation, or variable substitution. With `--provider`,
it also runs the readiness checks and looks for the Compose backend or Dev
Container CLI when the project needs them.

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
checkout, configuration loading, image builds, container creation, and Compose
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
