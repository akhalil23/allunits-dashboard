# SP Hub home page rules (owner approval of 6 Dec 2026)

- The SP Hub home page (`/hub`: `src/pages/Hub.tsx`, `src/components/hub/`, `src/lib/hub-destinations.ts`) lists a page only when `decideAccess` opens it and never holds a rule or data of its own; it must not import `src/staging` or Phase 2 code. Why: navigation must never grant access, and the Phase 2 gateway replaces it at the same address with the same destination ids.
- The Reporting Studio is offered only as an outside link in a new window; a Hub role is never treated as Studio access and no session or data is passed. Why: owner decision of 6 Dec 2026; the Studio enforces its own access and stays reachable without a Hub account.
- Before deploying a frozen candidate that replaces `src/App.tsx` or `src/pages/AdminPanel.tsx`, carry the `/hub` lines forward as `release/SP-HUB-HOME.md` describes. Why: the candidates predate the home page and would leave the administrator's landing on a missing page.
