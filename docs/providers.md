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
sshpod provider add sandbox --type ssh --host sandbox
```

`--host` is required for an SSH provider and is handed to the system OpenSSH
client, so it can be a hostname, a `user@host`, or an alias defined in
`~/.ssh/config`:

```sh
sshpod provider add infra-vm --type ssh --host devops@infra.example.net \
  --ssh-arg=-J --ssh-arg=bastion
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

```text
NAME     | TYPE  | HOST                     | PODMAN | DEFAULT
---------+-------+--------------------------+--------+--------
local    | local | -                        | podman | yes
sandbox  | ssh   | sandbox                  | podman | -
infra-vm | ssh   | devops@infra.example.net | podman | -
```

Columns are aligned to the configured providers. `-` means the field does not
apply or the provider is not the default.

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
digits, `.`, `_`, or `-`, and must start with a letter or digit. The same string
is reused in the container name, so a workspace `myproject` on provider `local`
always maps to the container `sshpod-myproject-local`.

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

## How a remote workspace is materialized

On an SSH provider, pass a Git URL directly to `sshpod up <git-url> --provider sandbox`
(optionally with `--name <workspace>` and `--ref <branch|tag|commit>`), use
`--repo <URL>`, or omit the URL inside a local Git checkout to use its
`remote.origin.url`. sshpod serializes clones with `flock`, `mktemp`, and
`mv -nT` on the remote host into a predictable directory under
`.local/share/sshpod/workspaces/`. If that directory already contains a Git
checkout it is reused instead of cloned again.

The remote host needs read access to the repository. For private repositories,
use an SSH URL or configure a Git credential helper on the remote host. A remote
target can also point at an existing absolute directory on the remote host — see
[workspace targets](/config#workspaces).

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
mount an agent socket. A literal public `user.signingkey` continues to use the
signer Git selects, including native `ssh-keygen -Y sign -U` when a matching
agent is available.

If a workspace runs an SSH server and needs access to your client SSH agent,
opt in explicitly with `sshpod ssh-config --forward-agent`; see
[OpenSSH and editors](/openssh#agent-forwarding).

## Failure modes

Host and Podman commands on an SSH provider are executed through `ssh`, and two
failures are reported specifically:

| Symptom | Meaning |
| --- | --- |
| `provider "sandbox" is unreachable` | `ssh` exited 255 — the host, network, or credentials are the problem, not sshpod |
| Podman missing on that provider | The remote shell reported exit 127 or `podman: not found` |

An unreachable provider also shows up as `unreachable` in
[`sshpod list`](/cli#list) rather than failing the whole listing, while
[`sshpod status`](/cli#status) and [`sshpod logs`](/cli#logs) continue to show
saved target details offline. Run `sshpod doctor --provider <name>` to test
connectivity and prerequisites directly; see [Troubleshooting](/troubleshooting).
