# Audacity Tools auth.md

Agents can register for read-only access to the English and Japanese guides in
the Audacity Tools documentation API.

## Registration

The supported method is `anonymous`. No email, account, or upstream identity
assertion is required.

Send a JSON POST to
`https://audacity-tools.asari194617.com/api/v1/agent-registration` with the body
`{"method":"anonymous"}` and `Content-Type: application/json`.

The response contains `access_token`, `token_type` (`Bearer`), `expires_in`
(900 seconds), and `scope` (`guides:read`). Register again when the token
expires.

## Credential use

Send `Authorization: Bearer <access_token>` with
`GET https://audacity-tools.asari194617.com/api/v1/guides`. The token grants
access to this documentation endpoint only. Local audio processing uses the
CLI or stdio MCP server on the user's Mac.

See the [API documentation](/agents.md) and [OpenAPI document](/openapi.json).
