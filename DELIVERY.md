# DinkSync local handoff

Updated from the Downloads ZIP for commit 16cd608. [File inventory](CHANGES.md) compares the extracted files with that ZIP. The distribution includes source, lockfiles, checks and synthetic screenshots. It omits installed dependencies and build output.

## Start locally in PowerShell

Use Node 24 and Chrome for the optional browser checks. Open two terminals at the extracted project root. Start with a clean shell and no production environment or email credentials. For the first install, npm and the temporary MongoDB server need network access to download packages and a binary.

Terminal one

~~~powershell
Set-Location backend
npm.cmd ci
npm.cmd start
~~~

Terminal two

~~~powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
~~~

Open http://localhost:5173/demo for practice or http://localhost:5173/tournaments for the event directory. The API defaults to http://localhost:5000/api. The demo also works without starting the API. The original verification and AI flows depend on their providers. Avoid requesting real OTPs or AI reports during local testing.

## Reproduce the checks

Run from the project root after installing both packages. The integration suite starts its own temporary replica set and Express listener. It seeds synthetic accounts and uses test JWTs. The optional Chrome test serves built assets through Playwright and forwards application API requests to the temporary server. Account lookup is simulated. The UI suite uses fixture responses for list and navigation cases.

~~~powershell
npm.cmd run lint --prefix frontend
npm.cmd run build --prefix frontend
$env:COURT_BROWSER_TEST='1'
npm.cmd test --prefix backend
npm.cmd run test:ui --prefix backend
~~~

Omit the environment assignment to run the API and rules tests without Chrome. Test files are backend/flows.test.js, backend/watch.mjs and backend/ui-check.cjs. The UI test regenerates backend/screenshots.

## Results

| Check | Outcome |
| --- | --- |
| Original frontend | Production build passed. ESLint found 64 errors and 6 warnings. Neither package declared a test script. |
| Updated frontend | ESLint passed with no findings. Vite production build passed. |
| Node suite | 4 of 4 passed, including rules parity, boundaries, service, tie ordering and isolated API integration. |
| Roles and concurrency | Checked creator, category editor, expired editor, player, viewer and anonymous access. Two edits on one version yielded one success and one conflict. Repeated finalization did not duplicate advancement. |
| Service and live updates | Saved a doubles rally, reloaded via API, undid a rally and checked server, receiver, side, game index and score. A second signed-out Chrome session saw a point in 854 ms on the final run and reflected undo. |
| Tournament progression | 12 group games, 2 semifinals and 1 final produced one doubles winner. The event remained open until a separate singles category finished. Browser practice also reached a champion and reset. |
| Entry and scheduling | Duplicate entry rejected, simultaneous final-slot approvals yielded one success and one conflict. Court and player overlaps rejected. |
| UI | Empty, failed and retry responses, old event, live count, missing date, filters, bracket refresh and Back, fixtures, public scoreboard and QR rendering passed. Checked long names, search, keyboard Tab and Escape, scoring and horizontal overflow at 360, 390, 768 and 1440 CSS pixels. |

[Mobile home](backend/screenshots/home390.png) · [Desktop home](backend/screenshots/home1440.png) · [Manual score](backend/screenshots/score390.png)

## Operating choices

- Event calendar dates use Asia/Kolkata. Match appointments display in the viewer's local timezone. Appointments last 30 minutes. Court labels are scoped to the event. The existing team model uses display names, so organizers should distinguish people with identical names. Blank times stay unscheduled.
- Select the Player role at signup for requests. On a Setup event the creator opens categories separately, reviews requests and uses Place in setup. Approved entries reserve slots. Manual edits are browser drafts until fixture generation. They do not reserve capacity on the server. Generation validates group size, duplicate names, approved placements and qualifier counts. The existing organizer action starts all categories together. Categories then advance independently.
- Each group win earns two points. Head-to-head counts wins among teams tied on points, then uses point difference and points scored. The other priorities start with difference or points scored. Remaining ties use stable team ID order. Supported knockout sizes are 2, 4, 8, 16, 32 and 64.
- Team A opens game one. Opening side alternates by game. Side-out doubles starts on server two. Rally mode awards each rally and changes service to the winner. Use Won rally for ongoing scoring. Manual score is for final submissions. Timer and timeout checkboxes are local scorer aids. Final scores lock. Advancement failure rolls back the entire transaction. Reload before retrying. A conflicting existing downstream result requires organizer review.
- Match writes require the current __v. A save-point takes side A or B. A score takes games. Deploy both packages together to avoid older clients using the previous point payload. Keep backend/rules.js and frontend/src/rules.js identical for independent builds. The parity test enforces this.
- The detail page checks revisions every 2.5 seconds while visible. A single point change returns a score patch. Larger changes refresh the board. The match link polls one match. The server excludes point history from spectator responses. QR generation runs locally. A phone needs a reachable frontend URL and API.

## Configuration and rollback

Environment names only

- Backend runtime uses NODE_ENV, PORT, MONGODB_URI and JWT_SECRET.
- Provider configuration uses GEMINI_API_KEY, BREVO_API_KEY, RESEND_API_KEY, FROM_EMAIL, SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS.
- Frontend uses VITE_API_URL. The optional test switch is COURT_BROWSER_TEST.

Use a transaction-capable MongoDB replica set or Atlas. The development default uses an ephemeral single-node replica set. A standalone MongoDB instance cannot commit the scoring transactions. Configure a private JWT secret before deployment. No data migration is required for the added fields. Existing registration starts closed. Legacy point history still uses its previous restore path. Historical points cannot recover service information that was never recorded.

For a dry run, execute the tests above. For a release, back up the database and stage both packages against a copy first. To roll back, stop writes, restore both packages from the original ZIP, and retain the backup. Older clients cannot interpret new snapshot history. Reconcile any new scores before considering a database restore.

## 90-second walkthrough

1. **0–15 seconds** Open the homepage and choose Try demo. Point out the practice label, two groups and two qualifying slots.
2. **15–35 seconds** Open Score match, award a rally and undo it. Enter 11–10 manually to show the unfinished state. Change it to 12–10 and confirm the result.
3. **35–60 seconds** Use Simulate 11–8 to complete the remaining group matches. Show standings and the generated semifinals.
4. **60–75 seconds** Simulate both semifinals and the final. Show the champion and reset the demo.
5. **75–90 seconds** On a prepared local event, open Fixtures and Scoreboard & QR. Show the public link and fullscreen view. For an empty installation, use the automated two-browser check above to demonstrate the live flow separately.

## Verification limits

No production writes, deployment, push, real email, payment or paid AI calls. Physical phone QR decoding, Render hosting, provider verification, full keyboard and screen-reader accessibility, all knockout sizes, and long-running network outages were not independently tested. Registration and scheduling concurrency were verified at the API layer. The full signup-to-approval UI journey was not automated. No load test was run.
