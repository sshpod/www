---
layout: home

hero:
  name: sshpod
  tagline: "Podman development workspaces, locally or over SSH."
  image:
    src: /logo.svg
    alt: sshpod logo
  actions:
    - theme: brand
      text: Install
      link: /install
    - theme: alt
      text: Quick Start
      link: /quick-start

features:
  - title: "devcontainer.json is the input"
    details: "sshpod discovers .devcontainer/devcontainer.json in specification order and interprets it. The Dev Container specification is the compatibility target, not an sshpod-specific workspace format."
    link: /devcontainer
  - title: "Two execution targets"
    details: "A local Podman socket, or Podman on an existing Linux machine reached over SSH. Those are the only two, on purpose."
    link: /providers
  - title: "Agents that keep running"
    details: "Run Codex, Claude Code or OpenCode in a workspace on your own machine. The container and its agent sessions keep working when your laptop disconnects; reattach with Herdr or tmux."
    link: /agents
  - title: "No agent to install"
    details: "sshpod shells out to the system ssh command, so hosts, identities, and proxy jumps stay in ~/.ssh/config. The provider runs Podman with Git and standard host utilities; additional build tools are needed only for configurations that use them."
    link: /providers
---

<div class="home-quickstart">
  <div class="home-quickstart-header">
    <div>
      <h2>Try it in a minute</h2>
      <p>Register a provider and launch the <a href="https://github.com/sshpod/test" target="_blank" rel="noreferrer"><code>sshpod/test</code></a> example Dev Container—copy, paste, and get a running shell.</p>
    </div>
    <div class="home-quickstart-links">
      <a href="/install">Prebuilt binaries &amp; packages →</a>
    </div>
  </div>

::: code-group

```sh [Remote over SSH]
# Install sshpod (or grab a prebuilt binary / .deb / .rpm from /install)
cargo install sshpod --locked

# 1. Register an existing Linux host from ~/.ssh/config (with Podman & Git)
sshpod provider add sandbox --type ssh --host my-server

# 2. Clone the example repo on the host (needs @devcontainers/cli >= 0.92.0 for Features), build/start, and run hooks
sshpod up git@github.com:sshpod/test.git --provider sandbox --name sshpod-test \
  --allow cap-add:NET_RAW \
  --allow selinux-label-disable \
  --allow raw-run-args

# 3. Open an interactive shell inside the workspace
sshpod ssh sshpod-test --provider sandbox
```

```sh [Local Podman]
# Install sshpod (or grab a prebuilt binary / .deb / .rpm from /install)
cargo install sshpod --locked

# 1. Register local rootless Podman
sshpod provider add local --type local

# 2. Clone and start directly from Git (no manual git clone needed; needs @devcontainers/cli >= 0.92.0 for Features)
sshpod up git@github.com:sshpod/test.git --provider local --name sshpod-test \
  --allow cap-add:NET_RAW \
  --allow selinux-label-disable \
  --allow raw-run-args

# 3. Open an interactive shell inside the workspace
sshpod ssh sshpod-test --provider local
```

:::

  <div class="home-quickstart-footer">
    <span>When you're done: <code>sshpod down sshpod-test</code> stops it (keeping state &amp; volumes); <code>sshpod delete sshpod-test</code> removes the container.</span>
    <a href="/quick-start">Full Quick Start →</a>
  </div>
</div>

<div class="home-architecture">
  <div class="home-quickstart-header">
    <div>
      <h2>How it works</h2>
      <p><code>sshpod</code> runs as a single Rust binary on your machine, delegating containers to rootless <strong>Podman</strong> and remote transport to your <strong>system OpenSSH client</strong>—reusing <code>~/.ssh/config</code>, keys, and <code>ProxyJump</code> directly.</p>
    </div>
    <div class="home-quickstart-links">
      <a href="/providers">Providers →</a>
    </div>
  </div>
  <img class="d2-diagram d2-light" src="/architecture.svg" alt="sshpod architecture: single Rust CLI orchestrating local rootless Podman or remote Linux hosts over system OpenSSH, with TCP port forwarding" />
  <img class="d2-diagram d2-dark" src="/architecture-dark.svg" alt="sshpod architecture: single Rust CLI orchestrating local rootless Podman or remote Linux hosts over system OpenSSH, with TCP port forwarding" />
  <div class="home-quickstart-footer">
    <span>Built for persistent workspaces shared by humans and coding agents (Codex, Claude Code, OpenCode) without keeping your laptop online.</span>
    <a href="/about">Capabilities &amp; scope →</a>
  </div>
</div>

<div class="home-more-grid">
  <a class="home-more-card" href="/compose">
    <h3>Compose &amp; Features</h3>
    <p>Run base images, Dockerfiles, Dev Container Features with supported runtime settings, or multi-file <code>dockerComposeFile</code> stacks on local or SSH Podman.</p>
  </a>
  <a class="home-more-card" href="/openssh">
    <h3>OpenSSH, editors &amp; ports</h3>
    <p>Forward container services to loopback with <code>sshpod forward</code>, or generate Remote SSH editor entries with <code>sshpod ssh-config</code>.</p>
  </a>
  <a class="home-more-card" href="/troubleshooting">
    <h3>Safe rebuilds &amp; preflight</h3>
    <p>SHA-256 creation fingerprinting, transactional <code>rebuild</code> with automatic rollback, <code>doctor --provider</code>, <code>check</code>, and offline <code>logs</code>.</p>
  </a>
</div>
