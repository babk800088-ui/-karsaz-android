# Cafe Bazaar subscription backend

Package: `ir.karsaz.app.v30`

Allowed subscription SKUs:
- `karsaz_monthly_30d`
- `karsaz_yearly_365d`

## Endpoints

- `GET /v1/bazaar/connect` creates a one-time OAuth state and returns `authorizationUrl`.
- `GET /v1/bazaar/oauth/callback` exchanges the authorization code and stores encrypted access/refresh tokens.
- `POST /v1/bazaar/verify` accepts `{ "deviceId": "...", "subscriptionId": "...", "purchaseToken": "..." }`. The server validates the token with Bazaar before granting entitlement. Purchase tokens are stored encrypted with AES-GCM for server-side revalidation, while SHA-256 hashes enforce first-device binding.
- `GET /v1/bazaar/status?deviceId=...` returns the verified subscription entitlement.
- `GET /v1/status?deviceId=...` now checks verified Bazaar subscriptions as well as manual licenses and the 7-day trial.

## Security and behavior

- OAuth state expires after 10 minutes and is single-use.
- Refresh tokens are encrypted with AES-GCM; the encryption key is derived from `BAZAAR_CLIENT_SECRET`.
- Access tokens are refreshed server-side before expiry.
- The server accepts only the two configured SKU IDs; a client cannot choose an arbitrary product.
- Cancellation does not cut off access while Bazaar reports a future expiry time. The server revalidates the stored purchase token against Bazaar on each app license check, updates expiry/renewal state, and stops access after expiry or a pending payment state. If Bazaar is temporarily unreachable, the last verified future expiry is retained to avoid locking out paying users.
- Never grant access based only on the Android purchase callback; call `/v1/bazaar/verify` and use the server response.

## Deployment prerequisites

Apply the updated `schema.sql` to the existing D1 database before deploying this Worker version. Keep `BAZAAR_CLIENT_ID`, `BAZAAR_CLIENT_SECRET`, and `ADMIN_SECRET` as Worker production secrets. Do not put their values in Git.

## Important remaining client work

The Android app must use the official Poolakey SDK to subscribe to the two SKUs, submit each returned `purchaseToken` to `/v1/bazaar/verify`, and call `/v1/status` on app startup. Until that client integration is built and tested on a device with Cafe Bazaar installed, paid subscriptions are not ready for production.

## Android client integration

The Android module uses the official Cafe Bazaar Poolakey SDK (2.3.0). The app exposes a subscription panel with monthly/yearly purchase actions and restore. Successful purchase callbacks are not trusted as proof of payment: the purchase token is sent to the Worker for REST validation. On connection, the app queries subscribed products and revalidates their tokens.

Poolakey local RSA verification is disabled intentionally because the SDK recommends server-side Bazaar REST validation. The app must be distributed through Cafe Bazaar and tested on a device with Bazaar installed. A debug APK build and a real sandbox/test subscription are still required before release.
