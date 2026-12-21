# v1.1.3 · fix: HTTP 400 on search after DSH 0.3

Searching from the palette returned `HTTP 400` after the DSH update to `0.3.0-rc.4`.

## Cause

DSH 0.3 changed route authentication: the WebServer now admits a declared route
centrally and passes the selected `peer` to the handler as its third argument.
The plugin still called `ctx.connection.admit(req)` on the normalized request
inside its handler. That call reads `connection.authentication`, which the
plugin context had not injected, so it threw:

```
Error: cannot get property "connection.authentication" without inject
```

The WebServer maps an uncaught handler error to HTTP 400, which the palette
reported as "搜索未能完成。HTTP 400".

## Fix

- Both routes declare `auth: 'required'` and consume the Peer supplied by the
  WebServer; they no longer re-admit a normalized 0.3 request.
- DSH 0.2 compatibility is kept: when the WebServer supplies no Peer and has no
  `authorize` method, the handler falls back to `ctx.connection.admit(req)`.
- Handlers accept both request shapes (0.3's URL object and 0.2's string URL).
- The workspaces route refreshes the index before reporting workspaces.
- Unexpected handler errors now return a JSON 500 instead of escaping to the
  WebServer's bare 400.

## Verified

- Live probe on DSH 0.3.0-rc.4: `本体` returned 50 hits across 70 sessions,
  804 messages and 12 workspaces.
- New `test/routes.test.mjs` covers the 0.3 Peer contract and the 0.2 fallback;
  all test suites pass.

## Install

```bash
plugin_manager install_bundle target=git+https://github.com/pengfeis/dsh-super-search.git#v1.1.3
```
