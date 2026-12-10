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

Both location fields show matching saved addresses and campus presets as you type. With a valid Google Maps browser key and Places API (New), they also show live nearby place suggestions after two characters. Select a suggestion to fill the full address. Manual entry remains available.

Enter a starting location to include the first commute. Later trips start at the location of the previous activity. Recommended departure is the scheduled start of the travel block; it reserves estimated driving time plus a 15-minute arrival buffer. The first commute can precede the planning hours. The fallback drive time is editable and defaults to 15 minutes.

For traffic-aware driving estimates, configure the empty `GOOGLE_MAPS_API_KEY` constant in `index.html` with Maps JavaScript API, Places API (New) and Routes API. Restrict the browser key to the deployment referrers and required APIs. Until configured, the interface clearly reports that place suggestions are unavailable and uses the editable fallback drive time plus a 15-minute arrival buffer. With a key configured, the app uses a traffic-aware driving matrix for one reference departure time near the first fixed commitment, and shows that reference in Malaysia time. It can show traffic-related slowdowns when Google supplies a non-traffic baseline. Unexpected delays may exceed the buffer, and the app does not identify individual incidents. Missing route data and sample days use the labeled fallback. Use Auto Pack to update the plan and traffic forecast.

## Time input

All time fields use explicit English 24-hour `HH:MM` text (for example, `14:30`) so their appearance does not depend on the computer's language settings. Generated schedule times are displayed with English AM/PM.

## Research scope

The sample case and regression tests use synthetic tasks. ATUS 2024 record selection, preprocessing, the planned semi-synthetic experiments and UTS participant UAT are separate research work. The comparison on the website evaluates the selected day under the supplied inputs.

