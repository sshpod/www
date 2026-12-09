# OpenSSH and editors

`sshpod ssh` opens a shell in any running workspace without extra setup. When
you want a regular OpenSSH client, or an editor with Remote SSH support, run an
SSH server inside the workspace and let sshpod relay to it.

## Prepare the workspace

Configure the server's login user, authorized keys, and persistent host keys in
your image or project setup. The server can listen on container loopback. The
container also needs `socat` or BusyBox `nc` for the stdio relay. Keep host keys
across rebuilds so clients do not see a changed key.

## Generate a host entry

```sh
sshpod up demo --provider vm
sshpod ssh-config demo --provider vm --port 2222 --user developer --check
```

Add the printed `Host` entry to the OpenSSH configuration your client uses,
before broader matching entries (OpenSSH keeps the first value it reads). Then
connect with the alias exactly as printed:

```sh
ssh demo.vm.sshpod
```

Use the same alias in your editor. The entry calls sshpod by its absolute path,
so editors work even when their `PATH` differs from your shell's. Regenerate it
if you move the binary or an upgrade removes the referenced executable.

`--check` verifies that the running workspace's relay receives an SSH
identification line before printing the entry. It uses non-interactive SSH on
providers, stops after 30 seconds, and does not authenticate as the container
user. Authentication and host-key verification are done by your OpenSSH client
and the container's SSH server.

## Agent forwarding

The generated entry defaults to `ForwardAgent no`. When Git or a signing tool
inside the workspace needs your SSH agent, start a local agent, load a key, and
opt in:

```sh
sshpod ssh-config demo --provider vm --port 2222 --user developer --forward-agent
ssh demo.vm.sshpod ssh-add -l
```

With forwarding enabled, the OpenSSH client and the container SSH server carry
the agent connection for that session. Only enable it for workspaces you trust
to request signatures.

## Session environment for `ssh` and `exec`

For one-off values without an SSH server, pass them to `sshpod ssh` or
`sshpod exec`:

```sh
sshpod exec demo --provider vm --env APP_MODE=debug -- printenv APP_MODE
sshpod ssh demo --provider vm --env TERM --env-file ./local.env
```

`--env NAME` inherits the value from your client, which keeps secrets out of
shell history. Env files use literal `NAME=VALUE` lines with blank lines and `#`
comments, passed without shell expansion. Command-line values override files,
and both override the project's `remoteEnv` for that session only.
