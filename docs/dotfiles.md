# Personal dotfiles

Bootstrap every new workspace from your own dotfiles repository by adding a
`dotfiles` section to your sshpod `config.yaml`:

```yaml
dotfiles:
  repository: https://example.com/dotfiles.git
  script: bootstrap/setup.sh
```

`script` defaults to `install.sh`. It must be a POSIX shell script with a path
relative to the dotfiles checkout. The image needs
Git, `/bin/sh`, `realpath`, `mktemp`, and `mv -nT`.

## When it runs

sshpod clones the repository to `~/.local/share/sshpod/dotfiles` inside the
container and runs the script there as the session user, after
`postCreateCommand` and before `postStartCommand`. Unless `userEnvProbe` is
`none`, sshpod probes again after installation so later hooks see environment
changes from installed startup files. See [user environment probing](/openssh#user-environment-probe).
If the installer fails, fix it and run `up` again to resume. Keep the installer
idempotent, and only use a
repository you trust to run as that user.

A clone is published only after Git completes. Incomplete checkouts from
earlier attempts are moved aside to a sibling `dotfiles.incomplete.*` directory
before retrying.

```sh
sshpod up demo --provider local
sshpod exec demo --provider local -- sh -c 'git -C "$HOME/.local/share/sshpod/dotfiles" status --short'
```

## Existing workspaces

New targets record whether they inherit the global `dotfiles` settings, and
changes apply the next time an inherited installer runs. For an existing
workspace, set a per-target block and rebuild:

```yaml
targetOptions:
  demo:
    local:
      dotfiles:
        repository: https://example.com/dotfiles.git
      # or subscribe the target to the global settings instead:
      # inheritDotfiles: true
```

For a [Compose workspace](/compose), apply the change with `delete` followed by `up`.
