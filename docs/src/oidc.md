# Single sign-on (OIDC)

caddy/ui can let people sign in through an OpenID Connect provider such as Authelia, Authentik or Keycloak. It's optional: with no `CADDY_UI_OIDC_*` variable set, nothing changes.

The provider decides who someone is, and your allow-list decides whether they get in. Everyone allowed gets **full management access**, the same as the administrator; there are no lesser roles.

## Set up

1. Create the local administrator first. Single sign-on is offered only after that.
1. Register a confidential client with your provider:
    - Redirect URI: `https://caddy-ui.example.com/oidc/callback`, for each address in `CADDY_UI_EXTERNAL_URL` you sign in from
    - Flow: authorization code, with PKCE (`S256`)
    - Client authentication: `client_secret_basic`
    - Scopes: `openid` and `profile`, plus `groups` if your provider has that scope and you allow groups
1. Configure the backend and restart it:

```yaml
environment:
  - CADDY_UI_EXTERNAL_URL=https://caddy-ui.example.com
  - CADDY_UI_OIDC_ISSUER=https://auth.example.com
  - CADDY_UI_OIDC_CLIENT_ID=caddy-ui
  - CADDY_UI_OIDC_CLIENT_SECRET=your-client-secret
  - CADDY_UI_OIDC_ALLOWED_GROUPS=caddy-admins
```

The login page then shows **Sign in with SSO**. An incomplete configuration stops the backend at startup and names what's missing.

## Who may sign in

Set at least one of these. Someone who matches either is allowed; values are comma-separated and case-sensitive.

- `CADDY_UI_OIDC_ALLOWED_USERS` matches the `preferred_username` claim. Use it only if people can't choose or change their own username at the provider.
- `CADDY_UI_OIDC_ALLOWED_GROUPS` matches the `groups` claim. Keycloak needs a group membership mapper for it, and sends names like `/caddy-admins` when the mapper's full path option is on.

Claims are read from both the ID token and the provider's user info endpoint.

## Provider certificates

The issuer must use HTTPS with a certificate the backend trusts. If it comes from a private CA, such as Caddy's own `tls internal`, mount the root certificate into the backend container and point `NODE_EXTRA_CA_CERTS` at it.

## Sessions and security

- Single sign-on creates the same 24-hour session as a password. Removing someone at the provider doesn't end a session they already have; restart the backend to end every session.
- caddy/ui's authenticator codes don't apply to single sign-on. Require a second factor at the provider.
- Signing out of caddy/ui doesn't sign you out of the provider.
- History and the activity log name the person who signed in, not the local administrator.
- Changing the local password, passkeys or authenticator still needs the local credentials.

## If the provider is unavailable

Local sign-in and the recovery key always keep working, so a provider outage can't lock you out. To turn single sign-on off, remove the `CADDY_UI_OIDC_*` variables and restart the backend.

If sign-in fails, the backend log has the reason (`docker compose logs caddy-ui-backend`).
