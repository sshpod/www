set shell := ["zsh", "-uc"]

default:
  @just --list

install:
  npm ci

update:
  npm_config_cache=/tmp/npm-cache npm install -D vitepress@latest

dev:
  npm run dev -- --host

run: dev

build:
  npm run build

check:
  npm run build

test: build

preview: build
  npm run preview -- --host

diagrams:
  d2 --layout elk --pad 24 assets/up-flow.d2 docs/public/up-flow.svg
  d2 --layout elk --pad 24 --theme 200 assets/up-flow-dark.d2 docs/public/up-flow-dark.svg
  d2 --layout elk --pad 20 --elk-nodeNodeBetweenLayers 60 --elk-padding "[top=46,left=30,bottom=30,right=30]" assets/architecture.d2 docs/public/architecture.svg
  d2 --layout elk --pad 20 --elk-nodeNodeBetweenLayers 60 --elk-padding "[top=46,left=30,bottom=30,right=30]" --theme 200 assets/architecture-dark.d2 docs/public/architecture-dark.svg
  d2 --layout dagre --pad 24 assets/openssh-flow.d2 docs/public/openssh-flow.svg
  d2 --layout dagre --pad 24 --theme 200 assets/openssh-flow-dark.d2 docs/public/openssh-flow-dark.svg
  d2 --layout dagre --pad 24 assets/sshpod-agent-flow.d2 docs/public/sshpod-agent-flow.svg
  d2 --layout dagre --pad 24 --theme 200 assets/sshpod-agent-flow-dark.d2 docs/public/sshpod-agent-flow-dark.svg

clean:
  rm -rf docs/.vitepress/dist docs/.vitepress/cache
