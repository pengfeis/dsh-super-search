/**
 * Exercises the two Host route handlers against both carrier contracts:
 * DSH 0.3 authenticates a declared route itself and passes the Peer as the
 * handler's third argument; DSH 0.2 leaves the Peer undefined and expects the
 * handler to call connection.admit().
 *
 * Usage: node test/routes.test.mjs
 */
import { apply } from '../index.js'

let failures = 0
const check = (condition, message) => {
  if (condition) {
    console.log(`ok   ${message}`)
    return
  }
  failures += 1
  console.log(`FAIL ${message}`)
}

/** A response double that records what the handler wrote. */
function makeResponse() {
  const out = { status: undefined, headers: {}, body: undefined, sent: false }
  return {
    out,
    writeHead(status, headers) {
      out.status = status
      out.headers = headers ?? {}
      out.sent = true
    },
    end(body) {
      out.body = body
      out.sent = true
    },
    get headersSent() {
      return out.sent
    }
  }
}

/** Mount the plugin against a minimal context and collect its routes. */
function mount(webServerExtras, admit) {
  const routes = []
  const webCtx = {
    effect: (fn) => fn(),
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
      ...webServerExtras
    },
    connection: {
      admit: admit ?? (() => {
        throw new Error('connection.admit must not be called')
      })
    },
    logger: { warn: () => {} }
  }
  const ctx = {
    provide: () => {},
    tools: { register: () => () => {} },
    inject: (_deps, callback) => callback(webCtx),
    sessions: { list: () => [] },
    get: () => undefined,
    sessionQuery: {},
    logger: { warn: () => {} }
  }
  apply(ctx, {})
  return { routes, webCtx }
}

// --- DSH 0.3: WebServer admits the route and supplies the Peer ------------

let admitCalls = 0
const modern = mount({ authorize: () => ({ kind: 'allow' }) }, () => {
  admitCalls += 1
  throw new Error('DSH 0.3 must not re-admit a normalized request')
})
const searchRoute = modern.routes.find((route) => route.path === '/api/super-search')
const workspacesRoute = modern.routes.find((route) => route.path === '/api/super-search/workspaces')
check(searchRoute !== undefined, 'the search route is registered')
check(workspacesRoute !== undefined, 'the workspaces route is registered')
check(searchRoute.auth === 'required', 'the search route declares the required admission policy')
check(workspacesRoute.auth === 'required', 'the workspaces route declares the required admission policy')

const peer = { principal: { kind: 'owner' }, signal: new AbortController().signal }
const request = { headers: {}, method: 'GET', url: new URL('http://x/api/super-search?q=%E6%9C%AC%E4%BD%93&workspace=all'), signal: peer.signal, socket: { destroyed: false } }
const response = makeResponse()
await searchRoute.handler(request, response, peer)
check(admitCalls === 0, 'DSH 0.3 search does not call connection.admit again')
check(response.out.status === 200, 'DSH 0.3 search answers 200')
check(typeof response.out.body === 'string' && JSON.parse(response.out.body).query === '本体', 'the normalized URL object carries the decoded query')

const workspacesResponse = makeResponse()
await workspacesRoute.handler({ ...request, url: new URL('http://x/api/super-search/workspaces') }, workspacesResponse, peer)
check(admitCalls === 0, 'DSH 0.3 workspaces does not call connection.admit again')
check(workspacesResponse.out.status === 200, 'DSH 0.3 workspaces answers 200')
check(Array.isArray(JSON.parse(workspacesResponse.out.body).workspaces), 'DSH 0.3 workspaces carries the workspace list')

const unauthenticated = makeResponse()
await searchRoute.handler(request, unauthenticated, undefined)
check(unauthenticated.out.status === 401, 'a modern route without a Peer refuses the request')
check(admitCalls === 0, 'a modern route without a Peer still does not re-admit')

// --- DSH 0.2: the handler admits the raw request itself ------------------

let legacyAdmitCalls = 0
const legacy = mount({}, () => {
  legacyAdmitCalls += 1
  return { peer }
})
const legacySearch = legacy.routes.find((route) => route.path === '/api/super-search')
const legacyResponse = makeResponse()
await legacySearch.handler({ headers: {}, method: 'GET', url: '/api/super-search?q=%E6%9C%AC%E4%BD%93' }, legacyResponse)
check(legacyAdmitCalls === 1, 'DSH 0.2 search admits the raw request once')
check(legacyResponse.out.status === 200, 'DSH 0.2 search answers 200')
check(JSON.parse(legacyResponse.out.body).query === '本体', 'DSH 0.2 reads the query from the string URL')

const rejected = makeResponse()
const legacyReject = mount({}, () => ({ rejection: 401 }))
const rejectedRoute = legacyReject.routes.find((route) => route.path === '/api/super-search')
await rejectedRoute.handler({ headers: {}, method: 'GET', url: '/api/super-search?q=x' }, rejected)
check(rejected.out.status === 401, 'DSH 0.2 relays an admission rejection')

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${String(failures)} CHECK(S) FAILED`}`)
process.exit(failures === 0 ? 0 : 1)
