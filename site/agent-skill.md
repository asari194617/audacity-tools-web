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

## Contribute to the project or website

- Use AI assistance by default and verify its output before submitting. Follow
  the [AI assistance policy](https://github.com/asari194617/audacity-tools/blob/main/CONTRIBUTING.md#ai-assistance)
  and the [contribution guide](https://github.com/asari194617/audacity-tools/blob/main/CONTRIBUTING.md)
  for English-language communication.
- Use the [pull request template](https://github.com/asari194617/audacity-tools/blob/main/.github/pull_request_template.md)
  and fill in the summary and validation. For issues, check for duplicates and
  use the [bug report template](https://github.com/asari194617/audacity-tools/blob/main/.github/ISSUE_TEMPLATE/bug_report.md)
  or [feature request template](https://github.com/asari194617/audacity-tools/blob/main/.github/ISSUE_TEMPLATE/feature_request.md).
  For website contributions, use these same templates in
  [audacity-tools-web](https://github.com/asari194617/audacity-tools-web) and
  include the affected page URL and browser for website bugs.
- Follow the [Code of Conduct](https://github.com/asari194617/audacity-tools/blob/main/CODE_OF_CONDUCT.md)
  in project interactions and use the private reporting channel in the
  [Security Policy](https://github.com/asari194617/audacity-tools/blob/main/SECURITY.md)
  for vulnerabilities.
- Use the [project accessibility guidance](https://github.com/asari194617/audacity-tools/blob/main/ACCESSIBILITY.md)
  when preparing accessibility reports. For website changes, follow the
  [website guide](https://github.com/asari194617/audacity-tools-web/blob/main/docs/website.md)
  and comply with the [website license](https://github.com/asari194617/audacity-tools-web/blob/main/LICENSE)
  and applicable [font licenses](https://github.com/asari194617/audacity-tools-web/tree/main/site/fonts)
  when changing distributed assets.
