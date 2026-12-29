---
name: audacity-tools
description: Install Audacity Tools and use its local CLI and MCP server to inspect and process audio.
---

# Audacity Tools

Use the local tools when the user asks to inspect, edit, or export audio or saved
Audacity projects. The website's remote MCP endpoint searches documentation.

1. Read the [installation instructions](https://github.com/asari194617/audacity-tools/blob/main/README.md#install)
   and check `audacity-cli --version` and `audacity-mcp --version` locally.
2. For MCP, follow the [stdio setup](https://github.com/asari194617/audacity-tools/blob/main/docs/mcp-setup.md)
   and call `audacity_capabilities` to check which operations are available.
   Use the default read-only configuration for inspection. File output requires
   the `--enable-file-output` profile.
3. Inspect the input before planning edits. Use
   [dry-run validation](https://github.com/asari194617/audacity-tools/blob/main/docs/dry-run.md)
   for batch edits and write to new output paths. Check each job's result before
   reporting success.
