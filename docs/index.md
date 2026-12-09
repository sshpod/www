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
  - title: "No agent to install"
    details: "sshpod shells out to the system ssh command, so hosts, identities, and proxy jumps stay in ~/.ssh/config. Nothing is installed on the remote beyond Podman and Git."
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
sshpod provider add sandbox --type ssh --host your-ssh-alias

# 2. Clone the example repo on the host, build/start the container, and run hooks
sshpod up sshpod-test --provider sandbox --repo https://github.com/sshpod/test.git

# 3. Open an interactive shell inside the workspace
sshpod ssh sshpod-test --provider sandbox
```

```sh [Local Podman]
# Install sshpod (or grab a prebuilt binary / .deb / .rpm from /install)
cargo install sshpod --locked

# 1. Register local rootless Podman and clone the example repo
sshpod provider add local --type local
git clone https://github.com/sshpod/test.git sshpod-test
cd sshpod-test

# 2. Build/start the container and open an interactive shell
sshpod up sshpod-test --provider local
sshpod ssh sshpod-test --provider local
```

:::

  <div class="home-quickstart-footer">
    <span>When you're done: <code>sshpod down sshpod-test</code> stops it (keeping state &amp; volumes); <code>sshpod delete sshpod-test</code> removes the container.</span>
    <a href="/quick-start">Full Quick Start →</a>
  </div>
</div>

<div class="home-more-grid">
  <a class="home-more-card" href="/compose">
    <h3>Compose &amp; Features</h3>
    <p>Run base images, Dockerfiles, build-time Dev Container Features, or single-file <code>dockerComposeFile</code> stacks on local or SSH Podman.</p>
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
