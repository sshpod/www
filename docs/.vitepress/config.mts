import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "en-US",
  title: "sshpod",
  description: "Dev Container orchestrator for Podman workspaces, locally or over SSH",
  cleanUrls: true,
  sitemap: { hostname: "https://www.sshpod.com" },
  vite: {
    // The build output lives under docs/, so keep the dev watcher out of it;
    // otherwise `vitepress dev` reload-loops on its own dist/ and cache/.
    server: { watch: { ignored: ["**/.vitepress/dist/**", "**/.vitepress/cache/**"] } }
  },
  markdown: {
    theme: "github-dark"
  },
  head: [
    ["link", { rel: "icon", href: "/favicon.ico", sizes: "48x48" }],
    ["link", { rel: "icon", type: "image/png", href: "/favicon.png", sizes: "180x180" }],
    ["link", { rel: "apple-touch-icon", href: "/apple-touch-icon.png" }],
    ["meta", { name: "theme-color", content: "#0B6FD1" }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:title", content: "sshpod" }],
    ["meta", { property: "og:description", content: "Dev Container orchestrator for Podman workspaces, locally or over SSH" }],
    ["meta", { property: "og:url", content: "https://www.sshpod.com/" }],
    ["meta", { property: "og:image", content: "https://www.sshpod.com/social-card.png" }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
    ["meta", { name: "twitter:image", content: "https://www.sshpod.com/social-card.png" }]
  ],
  themeConfig: {
    logo: "/logo.svg",
    search: { provider: "local" },
    nav: [
      { text: "Install", link: "/install" },
      { text: "Quick Start", link: "/quick-start" },
      { text: "CLI", link: "/cli" }
    ],
    sidebar: [
      {
        text: "Getting started",
        items: [
          { text: "Install", link: "/install" },
          { text: "Quick Start", link: "/quick-start" }
        ]
      },
      {
        text: "Guides",
        items: [
          { text: "Providers", link: "/providers" },
          { text: "Dev Containers", link: "/devcontainer" },
          { text: "Compose", link: "/compose" },
          { text: "OpenSSH & Editors", link: "/openssh" },
          { text: "Session secrets", link: "/secrets" },
          { text: "Remote AI agents", link: "/agents" },
          { text: "Dotfiles", link: "/dotfiles" },
          { text: "Configuration", link: "/config" }
        ]
      },
      {
        text: "Reference",
        items: [
          { text: "CLI", link: "/cli" },
          { text: "Troubleshooting", link: "/troubleshooting" },
          { text: "About", link: "/about" }
        ]
      }
    ],
    socialLinks: [{ icon: "github", link: "https://github.com/sshpod/sshpod" }],
    editLink: {
      pattern: "https://github.com/sshpod/www/edit/main/docs/:path",
      text: "Edit this page on GitHub"
    },
    footer: { message: "Released under the BSD-3-Clause License" }
  }
});
