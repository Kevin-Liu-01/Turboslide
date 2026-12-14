# Lane 1: the port's conventions

The rules every part of the lane 1 port follows (docs/REBUILD.md 4.2 and 4.3). The shared server
layer they rest on is `apps/studio/src/server/next/`; the decisions behind it are 4.3 items 1, 2,
9 and 19 of the plan.

## Layout

- The App Router lives in `apps/studio/src/app/`, the Pages Router (the four static pages of 4.3
  item 18) in `apps/studio/src/pages/`, the proxy in `apps/studio/src/proxy.ts` and the startup
  hook in `apps/studio/src/instrumentation.ts`. `apps/studio/src/routes/` is gone at the end of the
  lane: every route moves with `git mv`, so its history follows it.
- A dash file of the old router (`src/routes/-access-page.tsx`, a module that was not a route)
  moves to `src/page-parts/` without the dash (`src/page-parts/access-page.tsx`).
- A TanStack path maps to a folder: `/api/decks/$deckId/ticket` is
  `src/app/api/decks/[deckId]/ticket/route.ts`; a splat `$` is an optional catch all
  `[[...path]]`, and the handler reads `(params.path ?? []).join('/')` where it read
  `params._splat`; an escaped dot `[.]` is a plain dot in the folder name
  (`llms[.]txt.ts` is `src/app/llms.txt/route.ts`).

## The request chain

`route()` (`server/next/route.ts`) wraps every route handler and runs the five request steps that
`start.ts` ran: the principal, the security headers with `server-timing`, the 415 rule, the CSRF
check and the merge question. A handler is `(request, params) => Response`:

```ts
import { route } from '../../../../server/next/route';

export const maxDuration = 300;

export const GET = route<{ deckId: string }>((request, { deckId }) => serve(request, deckId));
```

Every route file exports `maxDuration`: 800 on the export, render and bundle routes
(`/api/export/**`, `/api/render/**`, `/api/x/export/**`, `/api/x/render/**`, `/api/decks/bundle`,
`/api/decks/[deckId]/bundle`) and on `/api/s/[name]`, 60 on `/api/assist`, and 300 everywhere
else, the values `vite.deploy.config.ts` wrote. No route exports `dynamic`, `revalidate` or
`fetchCache`: Cache Components refuses them. A GET handler that reads neither the request nor its
params is prerendered at build, which is what the static contracts want.

`@tanstack/react-start/server` is gone. `getRequest`, `setResponseHeader`, `setCookie` and
`setResponseStatus` come from `server/next/request-scope.ts` with the same signatures.

## Server functions

- On the server, `createServerFn` comes from `server/next/server-fn.ts`. Its options gain a
  `name`, `<module>.<function>`: the module is the file's base name in camel case (`write`,
  `agentActions`, `pageReads`) and the function is the constant's name without its `Fn` suffix
  (`writeDeckFn` is `write.writeDeck`). The constant is exported. `.validator()` and
  `.handler()` keep their bodies.
- A module that defines one is listed in `server/next/fn-index.ts`.
- The browser never imports a module under `src/server/` at run time. Every runtime value a
  browser module imported from `src/server/<module>.ts` moves to `src/rpc/<module>.ts`, under the
  same name, with its body unchanged, and a stub stands in for each server function it calls:

  ```ts
  import type * as S from '../server/write';
  import { rpcFn } from './call';

  const writeDeckFn = rpcFn<typeof S.writeDeckFn>('write.writeDeck', 'POST');
  ```

  A module in `src/rpc/` imports only `./call`, other `src/rpc/` modules, types (`import type`),
  `server/next/server-fn-path.ts` and the browser safe packages. Server code that needs a moved
  helper imports it from `src/rpc/`; server code never calls a stub.

- A browser module keeps a type only import from `src/server/` where it needs one (`import type`).
- `server/next/fn-registry.test.ts` holds every stub's name and method to the registry and fails
  on a runtime import of `src/server/` from `src/rpc/`.

## Pages

A page is a server component (`page.tsx`) that reads what the route's loader read, inside
`withPageScope()` (`server/next/page-scope.ts`) and a `<Suspense>` whose fallback is the route's
skeleton, and renders the route's component, now a client component (`'use client'`), with the
data as props. A loader's `notFound()` is `notFound()` from `next/navigation`. The search params
the route validated are parsed from the page's `searchParams` by the same function.

## Checks while porting

Each part runs, from `apps/studio`:

```bash
node_modules/.bin/tsc -p tsconfig.json --noEmit --composite false --declaration false --declarationMap false --emitDeclarationOnly false
```

and reads only the errors in its own files, because the other parts are moving at the same time.
Nobody starts a server, installs, builds or commits during the port; the lane's owner does.
