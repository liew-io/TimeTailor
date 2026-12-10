# TimeTailor

TimeTailor is a daily planner for working students at the University of Technology Sarawak (UTS). It schedules flexible commitments around classes and work shifts, accounts for travel and rest, and replans the remainder of the day after a delay.

## Run

From the project directory, run `python3 -m http.server 3000` and open `http://localhost:3000/`.

Choose **Try a sample day** to exercise the timetable, delay recovery and algorithm comparison with an editable example. The sample is temporary and never writes to Firebase. It includes a weekly fixed commitment and opens the baseline comparison automatically. For saved plans, enable Email/Password authentication and Realtime Database in the Firebase project configured in `index.html`. Apply `database.rules.json` in Firebase Console → Realtime Database → Rules to restrict task data to its owner and reserve the user directory for admins.

Run the scheduling regression tests with `node --test`.

## Scheduling model

- **RO1 — Planning inputs.** Select a date from the Monday-to-Sunday weekly planner and set a same-day planning horizon. Commitments may be assigned to one date or repeated on selected weekdays starting from a chosen date. Fixed commitments use a start time and duration. Flexible commitments use duration, priority, deadline, location and an available start window. The latest start is inclusive, and each task must finish by its deadline and within the planning hours. Locations accept free text.
- **RO2 — Greedy-DP and delay recovery.** Fixed commitments split the day into gaps. For each gap, the engine first constructs a feasible greedy schedule in priority order, breaking ties by window close. It then compares alternatives in that same order by taking or skipping each task. The DP state tracks the task index, finish minute, location and flexible work since the previous break. The engine prefers higher total priority, then more tasks, then an earlier finish. It optimizes within the chosen order and gap. It does not search all task permutations or move tasks already assigned to earlier gaps. All methods check travel to the next fixed commitment and reserve 15 minutes of rest before another flexible task would take the block past 180 minutes of flexible work. A fixed commitment starts a new flexible-work block.
- **RO3 — Matched comparison.** Priority-First and Earliest Deadline First (EDF) each make a single greedy pass within each gap, ordering by priority or earliest deadline respectively. All three methods use the same inputs and feasibility rules. They report fixed timetable conflicts, missed deadlines, unplaced tasks, scheduled travel and rest minutes, idle minutes and packing rate. Missed deadlines and unplaced tasks are counted separately. Packing rate is placed flexible tasks divided by all flexible tasks. Idle time is unallocated time inside the selected planning horizon. Timings measure the scheduling function and exclude route lookup.

Enter the report time and delay duration on a generated plan. Recovery retains activities that started before the report, reserves delay time from the end of any retained in-progress activity, and repacks the remaining flexible tasks. Fixed starts never move. If a delay makes a fixed commitment unreachable, the timeline shows the conflict. Each method recovers from its own initial schedule using the same delay input. The comparison presents initial and recovery results separately.

## Travel estimates

Enter task duration as hours and minutes. Existing records still use total minutes internally.

Save one home address and up to three favorites from the starting-location controls. Addresses are stored in this browser for each account. GPS uses browser permission on HTTPS or localhost and supplies both the starting coordinates and a bias for nearby search. Sibu is the default search area before GPS is used.

Both location fields show matching saved addresses and campus presets as you type. When the free routing proxy is configured, they also show OpenRouteService place suggestions after two characters. Select a suggestion to save its coordinates with the task. Manual entry remains available.

Enter a starting location to include the first commute. Later trips start at the location of the previous activity. Recommended departure is the scheduled start of the travel block; it reserves estimated driving time plus a 15-minute arrival buffer. The first commute can precede the planning hours. The fallback drive time is editable and defaults to 15 minutes.

The project uses OpenRouteService (ORS) through a Cloudflare Worker so the ORS key is never included in this public repository. ORS estimates road travel time without live traffic; Waze can still be used for turn-by-turn navigation and current traffic. If route lookup is unavailable, TimeTailor uses the editable fallback drive time plus a 15-minute arrival buffer. The free route service supports up to 25 locations per plan. Sample days use the labeled fallback.

### Configure the free routing proxy

1. Create a Cloudflare account and keep the account on the Free plan; do not enable a paid Workers plan.
2. Install Node.js and Wrangler, then from `cloudflare-worker` run `npx wrangler login` and `npx wrangler deploy`.
3. In Cloudflare → Workers & Pages → `timetailor-routing` → Settings → Variables and Secrets, add a **Secret** named `ORS_API_KEY` and paste your key. Never add it as a plain variable or commit it to GitHub.
4. Deploy the Worker again if prompted. Copy its `https://...workers.dev` URL.
5. Set `ROUTING_PROXY_URL` in `index.html` to that Worker URL, commit the change, and let GitHub Pages redeploy.

The Worker only accepts browser requests from the published GitHub Pages origin and local `http://localhost:3000`. The public source contains no ORS key. Do not share the key in chat, screenshots, or source files. If the key has ever been committed or shared, revoke it and create a replacement.

## Time input

All time fields use explicit English 24-hour `HH:MM` text (for example, `14:30`) so their appearance does not depend on the computer's language settings. Generated schedule times are displayed with English AM/PM.

## Research scope

The sample case and regression tests use synthetic tasks. ATUS 2024 record selection, preprocessing, the planned semi-synthetic experiments and UTS participant UAT are separate research work. The comparison on the website evaluates the selected day under the supplied inputs.

