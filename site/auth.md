# auth.md

Audacity Tools supports agent registration for read-only access to its English
and Japanese guides. The registration endpoint and resource server share
`https://audacity-tools.asari194617.com`.

## Step 1 — Register an anonymous agent

Supported identity type (`identity_types_supported`): `anonymous`.
The registration endpoint (`register_uri`) issues a Bearer access token.

```http
POST /api/v1/agent-registration HTTP/1.1
Host: audacity-tools.asari194617.com
Content-Type: application/json

{"method":"anonymous"}
```

Response (200):

```json
{
  "access_token": "<documentation token>",
  "token_type": "Bearer",
  "expires_in": 900,
  "scope": "guides:read"
}
```

## Step 2 — Use the Bearer credential

```http
GET /api/v1/guides HTTP/1.1
Host: audacity-tools.asari194617.com
Authorization: Bearer <access_token>
```

Use the `guides:read` token for this documentation endpoint. Register again
if you receive HTTP 401 after expiry. Local audio processing uses the CLI or
stdio MCP server on the user's Mac.

See the [API documentation](/agents.md) and [OpenAPI document](/openapi.json).
