# auth.md

Audacity Tools supports agent registration for read-only access to its English
and Japanese guides. The registration endpoint and resource server share
`https://audacity-tools.asari194617.com`.

## Step 1 — Discover authentication metadata

Read [OAuth Protected Resource Metadata](/.well-known/oauth-protected-resource)
for `resource`, `authorization_servers`, `scopes_supported`, and
`bearer_methods_supported`. Read
[OAuth Authorization Server metadata](/.well-known/oauth-authorization-server)
for the issuer, `agent_auth.identity_endpoint`, and `token_endpoint`.

## Step 2 — Register an anonymous agent

Supported identity type (`identity_types_supported`): `anonymous`. Send:

```http
POST /agent/identity HTTP/1.1
Host: audacity-tools.asari194617.com
Content-Type: application/json

{"type":"anonymous"}
```

Read the `identity_assertion` and use it before `assertion_expires`.

## Step 3 — Exchange the assertion for a token

Send these form fields to the OAuth token endpoint. URL-encode the assertion
when constructing the body.

```http
POST /oauth2/token HTTP/1.1
Host: audacity-tools.asari194617.com
Content-Type: application/x-www-form-urlencoded

grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=<identity_assertion>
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

## Step 4 — Use the Bearer credential

```http
GET /api/v1/guides HTTP/1.1
Host: audacity-tools.asari194617.com
Authorization: Bearer <access_token>
```

Use the `guides:read` token for this documentation endpoint. Register again
if you receive HTTP 401 after expiry. Local audio processing uses the CLI or
stdio MCP server on the user's Mac.

See the [API documentation](/agents.md) and [OpenAPI document](/openapi.json).
