import { bindings } from "@cloudflare/config";

export default {
  worker: {
    name: "audacity-tools",
    entrypoint: "./worker.mjs",
    compatibilityDate: "2026-12-25",
    domains: ["audacity-tools.asari194617.com"],
    workersDev: false,
    assets: { notFoundHandling: "none" },
    env: { ASSETS: bindings.assets() },
  },
};
