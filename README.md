# Audacity Tools website

This repository contains the English and Japanese pages for [Audacity Tools](https://github.com/asari194617/audacity-tools). Cloudflare Workers Static Assets serves the site at [audacity-tools.asari194617.com](https://audacity-tools.asari194617.com/).

## Continuous deployment

Cloudflare Workers Builds deploys pushes to `main` to the `audacity-tools` Worker. The build and deployment logs are under **Workers & Pages → audacity-tools → Builds**.

The Worker connects to `asari194617/audacity-tools-web` with repository root `/` and previews disabled. Leave **Build command** empty and set **Deploy command** to `sh scripts/deploy-website.sh`. The build variables are `NODE_VERSION=24` and `SKIP_DEPENDENCY_INSTALL=1`. The script builds the site and deploys it with a pinned Cloudflare CLI version. [Cloudflare Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Preview locally

Run these commands from the repository root with Node.js 24 LTS and Python 3.

```sh
site_output=$(node scripts/build-website.mjs) &&
  python3 -m http.server 8080 --bind 127.0.0.1 --directory "$site_output"
```

Open [localhost:8080](http://localhost:8080/) for English or [localhost:8080/ja/](http://localhost:8080/ja/) for Japanese.

## Deploy

Install the [Cloudflare CLI](https://developers.cloudflare.com/cf/get-started/) and sign in to the account that manages `asari194617.com`.

```sh
npm install --global cf@latest
cf auth login
site_output=$(node scripts/build-website.mjs) &&
  cf deploy "$site_output" --dry-run &&
  cf deploy "$site_output"
```

The [Cloudflare configuration](cloudflare.config.ts) connects the custom domain. The [Japanese deployment and font guide](docs/website.md) explains how to update the self-hosted fonts and how the build prepares response headers.
