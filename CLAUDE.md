# Claude Code Operating Guidelines: Platen (docs-editor)

## 1. Project Overview & Architecture

- **Repository**: `platen` (local folder `docs-editor`, GitHub `platenhq/platen`): a real-time
  collaborative rich-text document editor. Production: platenhq.vercel.app.
- **Framework**: Next.js 15.5 (App Router, React 19, TypeScript), Turbopack in dev
  (`npm run dev`, port **3002**). The React Compiler is on (`experimental.reactCompiler`), so
  new code needs no manual `useMemo` / `useCallback` / `React.memo`.
- **Styling**: Tailwind CSS v4, CSS-first. Theme tokens live in `app/globals.css` (`:root` and
  `.dark`); components use tokens (`bg-surface`, `text-muted`, `border-border`, ...) and never
  hardcoded hex. Editor CSS is in `styles/editor/`, Liveblocks in `styles/liveblocks/`, Clerk
  in `styles/clerk/`. Dark mode is next-themes with `attribute="class"`. Icons: `lucide-react`.
- **UI components**: shadcn/Radix primitives in `components/ui/`; standard wrappers in
  `components/ui/custom/` (`CustomToolbarButton`, `CustomDropdown`, `CustomPopover`,
  `CustomModal`, colour picker). Build toolbar and editor controls on these wrappers. Controls
  that act on the editor call `preventDefault` on mouse-down and block popover auto-focus so
  the Lexical caret is kept.
- **Editor**: Lexical 0.35 (all `lexical` / `@lexical/*` pinned together through `overrides`;
  the version must match `@liveblocks/react-lexical`'s peer range). Composer:
  `components/editor/Editor.tsx`. Nodes: `components/editor/nodes/` (registry
  `playgroundNodes.ts`). Plugins: `components/editor/plugins/`; toolbar in
  `plugins/toolbarPlugin/`; menu bar in `components/editor/menubar/`. Secondary plugins load
  with `next/dynamic` (`ssr: false`).
  - Preserve AST serialization: every custom node must round-trip through Lexical JSON, since
    that is what Liveblocks persists.
  - Prefer native `@lexical` utilities inside `editor.update()` over DOM workarounds.
  - Keep paragraph buffers around standalone blocks (tables, embeds) for caret navigation.
  - Images live in figures (`nodes/FigureNode.tsx`): one block holding one image and its caption,
    kept valid by `FigurePlugin`. Images from before figures stay inline and are not converted.
    Normalize structure in node transforms, but skip updates tagged collaboration or historic (they
    are not synced back to Liveblocks) and the run Lexical makes when a transform is registered.
  - Image files upload to Vercel Blob through `app/api/uploads/route.ts` (write access, images
    only, 10 MB); the document stores only the URL. Never store new images as base64 data: inline
    images in pasted HTML are uploaded too. Deleting a document deletes its images (`lib/blob.ts`).
  - Automatic changes to an image (an upload swapping its preview for the stored file, an older
    image getting its size) are not undo steps: they go through `lib/collab/shared-images.ts`,
    which writes to the shared Yjs document outside Lexical's undo history. It relies on how
    `@lexical/yjs` stores decorator properties; check it again when upgrading Lexical. The shared
    document comes from `getYjsProviderForRoom`, never Lexical's `yjsDocMap`, which loses it. Keep
    `@liveblocks/yjs` at the same version as the other Liveblocks packages: a second copy breaks it.
  - Table column widths are saved with the document, so they are computed from its paper and margins
    (`layout.contentWidth`), never from the screen.
  - While uploading, an image shows a local `blob:` preview, listed in the uploader's presence
    (`uploadingImages`) so others can tell a running upload from one that never finished.
- **Collaboration**: Liveblocks 3. The auth route `app/api/liveblocks-auth/route.ts` uses
  Clerk's `auth()`, never `currentUser()` (a network round trip on every connect). The
  Liveblocks `userId` is the user's **email**, and room access (`usersAccesses`) is keyed by
  email. Room operations live in `lib/actions/room.actions.ts`; updates must preserve the
  metadata (`title`, `creatorId`, `email`) and `usersAccesses`.
- **Auth**: Clerk 7 (`middleware.ts`, `<ClerkProvider>` in `app/layout.tsx`).
- **Monitoring**: Sentry (`instrumentation*.ts`, `sentry.*.config.ts`), from the live site only: off in
  development and for production builds on localhost.
- **Page layout**: `context/DocumentLayoutContext.tsx` owns the view mode, page size, margins
  and zoom. Paper size and margins belong to the document: they live in Liveblocks Storage
  (`pageSetup`), sync live to every collaborator, and only users with write access can change
  them. View mode and zoom are each viewer's own, saved in `localStorage`. View modes:
  `paged-engine` (default, labelled "Pages"), `pages` (labelled "Continuous (legacy)") and
  `pageless`. Pageless is a view only; it never changes the document's paper size.
- **Pagination**: `@platen/engine` from npm, developed in the sibling repo `../paged-engine`.
  Read its `README.md` and `ARCHITECTURE.md` before changing paged layout or print.
  `components/editor/PlatenEngineCanvas.tsx` wraps the editor in `PagedDocument`.
  - The engine never writes to the editor DOM. Do not add plugins that mutate the DOM or the
    document to paginate.
  - `PagedDocument` gets `contentSelector=".editor-input"`: its default only matches an editable
    editor, so a viewer's page would be measured wrongly.
  - Every element between `PagedDocument` and `.editor-input` must be a plain block: no
    `overflow`, `contain`, `float` or absolute positioning, and not a flex or grid item.
  - A block that must move to the next page whole (code, callout, image paragraph) needs
    `display: flow-root; width: 100%; box-sizing: border-box`, scoped under
    `.platen-engine-canvas` in `styles/editor/index.css`. Cap media with
    `var(--platen-usable-height)`.
  - Pagination bugs are fixed in the engine repo and released, not worked around here.
  - From engine 0.3, the engine handles print paper size, margins, gutters, zoom and hiding the
    rest of the page. Do not add print CSS for those, and never pass `printIsolated={false}`.
  - Dark mode is screen-only: the `dark:` variant, the `.dark` tokens and the editor dark theme
    are wrapped in `@media screen`, so print always uses the light colours without changing
    the page. Keep new dark styles screen-only, and hide editor controls inside the document
    with `print:hidden` or a scoped `@media print` rule, never by hiding content.
- **Sidebars**: the outline (`components/editor/outline/`) overlays the left of the viewport and
  the comment column (`components/editor/comments/`) sits right of the page in the scrolling
  content. Neither may resize or move the page. Comment threads render inside
  `LiveblocksPlugin`, which wraps `EditorShell`. Showing either is a per-viewer preference.
- **Errors**: `getDocument` / `getDocuments` throw when Liveblocks is unreachable (10s timeout,
  `withTimeout` in `lib/liveblocks.ts`) and `app/(root)/error.tsx` offers a retry; a missing
  document or missing access returns null. Read the signed-in user with `getSessionUser()`
  (`lib/auth/session.ts`), not `currentUser()`.
- **Room actions**: server actions are public endpoints, so every action that changes a room
  calls `requireRoomAccess(roomId, "write" | "owner")` (`lib/auth/room-access.ts`) first, never
  relying on the UI hiding a control. Editors may rename, share and change roles; only the
  owner may delete; the owner's own access can never be changed or removed.
- **Document snapshots**: `DocumentSnapshotPlugin` (editors only, local edits only, 3s idle, at
  most every 30s, and on leaving the page) calls `saveDocumentSnapshot`, which writes the
  dashboard preview to room metadata (`previewHeading`, `preview`; Liveblocks caps metadata
  values at 256 characters) and the full content (editor JSON, text, HTML, the HTML of the
  opening blocks and the page setup) to the database. All stored HTML is sanitized on the server
  (`lib/html/sanitize.ts`, an allowlist of what the editor produces); new editor classes or
  inline styles must be added there or they are dropped from saved HTML.
- **Expired sessions**: Clerk's cookie lasts about a minute and is renewed late in idle tabs, so an
  action can be refused as "Not signed in". Editor saves (snapshot, title) go through
  `retrySignedIn` (`lib/retry-signed-in.ts`). A snapshot stays marked unsaved in `localStorage`
  until a save is confirmed, and is sent again when the document is next opened.
- **Loading**: `app/Provider.tsx` renders pages on the server; never hold the whole app back there.
  Components that wait for Liveblocks outside a room get their own `ClientSideSuspense` (as
  `Notifications` does). Waiting screens are `DocumentSkeleton` and `DashboardSkeleton`, with
  `Loader` (the logo over a moving line) where there is nothing to draw yet.
- **Pages do not wait for data**: the dashboard and document pages pass their data to the client as a
  promise, never awaited, so the page shows and the editor and room start at once. Everything inside
  a document waits for `detailsPromise` (`RoomContent`), which is what confirms access. Do not add
  `generateMetadata` to the document page: the dashboard prefetches it for every visible card.
  The fallback in `CollaborativeRoom` must not suspend, or two placeholders show. The room can join
  before a role change reaches it, so `useWriteConnection` reconnects an editor let in as a viewer.
- **Liveblocks styles** are imported in `app/globals.css` only; a second import overrides dark mode in
  production. Never put a border on the emoji picker: it shrinks to nothing.
- **Layers in a document**: the page (`.editor-viewport`, isolated, so layers inside it stay inside),
  table resize lines (1), comment popups (2), ruler (10), menu bar and toolbar (20), header (40),
  menus and tooltips (50).
- **Theme on load**: `lib/theme-script.ts` sets the theme in the page head, before the first paint.
  Never put a colour transition on `body`: a slow load then fades from white to dark.
- **Signed-out visitors**: `middleware.ts` redirects them from private pages before anything renders;
  add new private pages to its list. After signing out, `app/Provider.tsx` shows the logo and
  opens the sign-in page in place; never reload there, it races Clerk and flashes white.
- **Brand**: `components/shared/Logo.tsx` in the app, files in `public/brand/`, favicon and link
  preview in `app/`. The name is set in Outfit and outlined. Dark mode is neutral charcoal; the
  document page has its own colour, `bg-page`, lighter than the panels.
- **Sign-in**: Google and GitHub open in a popup (`oauthFlow="popup"`), so the tab never leaves the
  app. `components/shared/AuthFrame.tsx` shows the logo whenever Clerk's card is not on screen.
- **Thumbnail images**: `lib/html/thumbnail-images.ts` points uploaded images at small copies from
  Next's image route when the dashboard loads; saved HTML keeps the original address. Only this
  app's Blob store is allowed (`lib/blob-host.ts`). Whatever still saves as someone leaves a
  document calls `refreshDashboard` when done, or the dashboard shows the old title or thumbnail.
- **Dashboard**: `app/(root)/(dashboard)/page.tsx` lists every room the user can open from Liveblocks (the
  source of access) and joins each with its database row for the thumbnail and the last-modified
  time. `DocumentThumbnail` renders the saved opening blocks at the document's paper size with
  the editor CSS, scaled to the card. Search (`searchDocuments`) runs Postgres full-text search
  over the user's own room ids only; without a database it falls back to filtering titles.
- **Bundle size**: `npm run analyze` runs a production build with the bundle analyzer (stop the
  dev server first; both use `.next`).
- **Data**: Liveblocks holds the live documents. Postgres (Neon, Drizzle ORM, `lib/db/`) holds
  `users` and one `documents` row per room with the latest content snapshot, for previews,
  search, exports and history; it never decides access. Database writes go through
  `lib/db/documents.ts` and are best-effort: a failure is logged and never fails the user's
  action, and without `DATABASE_URL` they are skipped. Change the schema in `lib/db/schema.ts`,
  then `npm run db:generate` and `npm run db:migrate` (committed SQL migrations in `drizzle/`;
  never push schema directly). Local development uses the Neon `dev` branch; production uses
  the `production` branch.
- **Checks**: there is no test suite. Verify with `npm run typecheck`, `npm run lint` and
  `npm run format:check`, then in the browser at `localhost:3002`. CI also runs the build and
  `npm run security:audit`.
- **Roadmap**: `docs/plans/README.md`; one file per phase in `docs/plans/`.

---

## 2. STRICT APPROVAL WORKFLOW (MANDATORY)

### Phase 1: Absolute Read-Only Investigation (Default State)

- The initial phase of any request is strictly read-only.
- Use read-only tools (file reads, search, `git status`, `git diff`, `git log`) to inspect the
  codebase, and `../paged-engine` when the change touches pagination or print.
- **CRITICAL**: You are ABSOLUTELY FORBIDDEN from creating new files, deleting files, editing
  existing code, running installation commands, or executing modifying scripts of any kind
  until approval is granted.

### Phase 2: Scope-Based Proposal Formats

- **Small/Minor Changes** (minor styling tweaks, simple fixes, few lines of code):
  - Skip creating formal artifact files.
  - Write a concise inline proposal in the chat listing target files and exact lines changing.
- **Medium to Large Changes** (structural refactoring, multiple file additions/deletions,
  complex logic):
  - You MUST create or update `implementation_plan.md` in the repo root (git-ignored).
  - Detail the architecture, proposed edits, and verification steps.
  - Present the path to the user for review.

### Phase 3: Strict Halt for User Approval

- Immediately after presenting your proposal, **halt all tool calls and end your turn**.
- You are ABSOLUTELY FORBIDDEN from performing any file write/replace operations or modifying
  terminal commands until the user explicitly approves (e.g., "proceed", "approve", "go ahead").

---

## 3. Environment

- Windows. Run shell commands directly (`npm install`, `git status`); no wrapper is needed.
- Node 24 (`.nvmrc`). Environment variables are documented in `.env.example`.

---

## 4. Git & Version Control Rules

### 4.1 Branches

- Branch from `dev`; open PRs into `dev`. `master` only accepts PRs from `dev` or Release Please
  (enforced by the branch-guard workflow).
- Release Please writes `CHANGELOG.md` and bumps the version on `master`; never edit them by
  hand.
- Husky runs lint-staged on commit, commitlint on the message and `security:audit` on push.
  Never skip hooks with `--no-verify`.

### 4.2 Git Commits

- **Format**: Conventional Commits (`feat(scope):`, `fix(scope):`, `refactor(scope):`,
  `chore(scope):`, `docs(scope):`, ...). Types allowed by commitlint: feat, fix, docs, style,
  refactor, perf, test, build, ci, chore, revert.
- **Strict Line Limit**: every line (title, body, bullets) must be **under 100 characters**.
- **No Implementation Details**: describe _what_ changed for the user or the system, not _how_.
  - Do NOT include JSX/HTML tags (e.g., `<div>`, `<form>`).
  - Do NOT include CSS classes or Tailwind utility names.
  - Do NOT include code-level variables, hook names, or state handlers (e.g., `useState`).
- **Workflow**: run `git status` and `git diff` and write from the actual diff, never from
  intent. For moved files, trace the source and list every functional change made in the move.
- **Granular Flat Bullets**: one bullet per discrete behavioural change, proportional to the
  batch. No nested bullets. Split work into logical batches rather than thinning bullets.
- **On-Demand Generation Only**: do NOT generate commit messages or git commands unless the
  user explicitly asks.
- **No Co-Author or AI Attribution**: never add `Co-Authored-By` trailers, "Generated with"
  lines, or any other AI attribution to commits or pull requests.
- **Shell-Safe Output**: quoted and escaped for safe copy-pasting in Bash and Windows
  terminals, with no `cmd /c` prefix.

### 4.3 Pull Requests

- **Tone:** formal, professional and technical, as in a release note. No casual phrasing, no
  first person, no marketing language.
- **Title:** a conventional commit header, lowercase after the scope, that starts with a verb
  and names the PR's main capability in specific terms:
  `feat(editor): implement table grid dimension picker and page break node`,
  `fix(editor): prevent unbreakable blocks from collapsing at page breaks`.
  Join capabilities with commas only when the PR delivers two or three distinct modules. A long
  comma list is for release PRs into `master`, which bundle several merged PRs. Never name
  roadmap phases in a title.
- **Template:** these sections, in this order. Breaking Changes appears only when something
  existing stops working or must be migrated.

  ```markdown
  ## Breaking Changes

  - One bullet per change that existing users, documents or deployments must account for.

  ## Summary

  Introduces document-level page setup so every collaborator sees the same paper size and
  margins. This ensures page breaks, page counts and printed output match across sessions.

  ## Key Changes

  - Save paper size and margins with the document instead of the browser.
  - Apply page setup changes to every open session without a reload.
  - Restrict page setup changes to collaborators with write access.
  ```

- **Summary:** one short paragraph that opens with a present-tense verb (Introduces, Adds,
  Fixes, Aggregates) stating what is delivered and for whom, then a sentence starting
  "This includes…", "This ensures…" or "Additionally…" with the main parts or the effect.
- **Key Changes bullets:** granular, one specific behaviour each, flat (no nesting), described
  from the user's or system's side, never as file names. Each starts with an imperative verb
  (Add, Implement, Introduce, Provide, Enforce, Prevent, Integrate, Restrict, Resolve) and ends
  with a full stop. Proportional to the change: a large PR gets a long list.
- No Test plan, Testing or follow-up sections; mention follow-ups and untested areas in chat.
- Generate from the real commits (`git log` against the base branch), never from assumptions.
- `gh` is not installed: push the branch and hand the user the PR title and body; the user
  opens the PR.

---

## 5. Frontend Code Practices & Standards

- Server Components by default. Add `"use client"` only for state, effects, browser APIs or
  event handlers, and push it as far down the tree as possible.
- Route groups: `(auth)` sign-in/up, `(root)` the dashboard and `documents/[id]` editor room.
  API routes in `app/api/`.
- Domain folders under `components/`: `home`, `editor`, `collaborators`, `liveblocks`, `modal`,
  `shared`, `providers`; design-system primitives only in `components/ui`. Move files
  incrementally as an area is touched, never in one big relocation.
- Component files are PascalCase `.tsx`; follow the surrounding file's export style. Import
  through the `@/` alias.
- Server actions live in `lib/actions/`; shared types in `types/`.
- Heavy or secondary editor plugins load with `next/dynamic` (`ssr: false`).
