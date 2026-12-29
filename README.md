# Audacity Tools website

This repository contains the English and Japanese pages for [Audacity Tools](https://github.com/asari194617/audacity-tools). Cloudflare Workers Static Assets serves the site at [audacity-tools.asari194617.com](https://audacity-tools.asari194617.com/).

## Preview locally

Run these commands from the repository root with Node.js 24 LTS and Python 3.

```sh
npm ci
site_output=$(node scripts/build-website.mjs) &&
  python3 -m http.server 8080 --bind 127.0.0.1 --directory "$site_output"
```

Open [localhost:8080](http://localhost:8080/) for English or [localhost:8080/ja/](http://localhost:8080/ja/) for Japanese.

## Deploy

Install the [Cloudflare CLI](https://developers.cloudflare.com/cf/get-started/) and sign in to the account that manages `asari194617.com`.

```sh
npm install --global cf@latest
cf auth login
npm ci
npm run build &&
  cf deploy --prebuilt --dry-run &&
  cf deploy --prebuilt
```

The [Cloudflare configuration](cloudflare.config.ts) connects the custom domain. The [Japanese deployment and font guide](docs/website.md) explains the crawl policy, Markdown responses, and how to update the self-hosted fonts.
