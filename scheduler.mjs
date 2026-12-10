export const DAY_START = 8 * 60;
export const DAY_END = 22 * 60;
const REST_AFTER = 180;
const REST_DURATION = 15;

export const timeToMinutes = value => {
  if (!value) return null;
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(String(value));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};

function place(state, task, gap, travel) {
  const transit = travel(state.location, task.location);
  const rest = state.work > 0 && state.work + task.duration > REST_AFTER;
  const start = Math.max(task.earliest, state.end + transit + (rest ? REST_DURATION : 0));
  const end = start + task.duration;
  if (start > task.latest || end + travel(task.location, gap.right?.location) > gap.end) return null;

  const items = [];
  let cursor = start - transit - (rest ? REST_DURATION : 0);
  if (rest) {
    items.push({type: 'break', title: 'Rest break', start: cursor, end: cursor + REST_DURATION, duration: REST_DURATION, location: state.location});
    cursor += REST_DURATION;
  }
  if (transit) items.push({type: 'travel', title: `Travel to ${task.location}`, from: state.location, start: cursor, end: start, duration: transit, location: task.location});
  items.push({...task, type: 'task', start, end});
  return {
    end, location: task.location, work: (rest ? 0 : state.work) + task.duration,
    score: state.score + task.priority, count: state.count + 1, items, previous: state
  };
}

function preferred(a, b) {
  return a.score > b.score || (a.score === b.score && (
    a.count > b.count || (a.count === b.count && a.end < b.end)
  ));
}

function fillGap(tasks, gap, strategy, travel) {
  const seed = {end: gap.start, location: gap.left?.location, work: gap.work, score: 0, count: 0};
  const byPriority = (a, b) => b.priority - a.priority || a.latest - b.latest;
  const byDeadline = (a, b) => a.due - b.due || byPriority(a, b);
  const ordered = [...tasks].sort(strategy === 'edf' ? byDeadline : byPriority);
  let best = seed;
  for (const task of ordered) best = place(best, task, gap, travel) ?? best;

  if (strategy === 'hybrid') {
    // Within this gap, compare take/skip choices in greedy priority order.
    // At each task index, states with the same time, location and work have
    // the same future feasibility, so retain the highest-scoring prefix.
    const states = new Map([[JSON.stringify([seed.end, seed.location, seed.work]), seed]]);
    for (const task of ordered) {
      for (const state of [...states.values()]) {
        const next = place(state, task, gap, travel);
        if (!next) continue;
        const key = JSON.stringify([next.end, next.location, next.work]);
        const existing = states.get(key);
        if (!existing || preferred(next, existing)) states.set(key, next);
        if (preferred(next, best)) best = next;
      }
    }
  }

  const segments = [];
  for (let state = best; state.previous; state = state.previous) segments.push(state.items);
  const items = segments.reverse().flat();
  const transit = travel(best.location, gap.right?.location);
  if (transit) {
    items.push({type: 'travel', title: `Travel to ${gap.right.title}`, from: best.location, start: gap.end - transit, end: gap.end, duration: transit, location: gap.right.location});
  }
  return items;
}

export function buildSchedule(tasks, {start = DAY_START, end = DAY_END, travel, strategy = 'hybrid', origin, recovery} = {}) {
  const anchors = tasks.filter(task => task.isFixed).map(task => {
    const start = timeToMinutes(task.startTime);
    const duration = Number(task.duration);
    return {...task, duration, type: 'task', start, end: start + duration};
  }).sort((a, b) => a.start - b.start);

  const conflicts = [];
  for (const [index, anchor] of anchors.entries()) {
    const previous = anchors[index - 1];
    if (anchor.start === null || !Number.isFinite(anchor.end) || anchor.duration <= 0 || anchor.start < start || anchor.end > end) {
      conflicts.push(`${anchor.title}: fixed commitment falls outside the planning hours or has an invalid time.`);
    }
    if (previous && previous.end + travel(previous.location, anchor.location) > anchor.start) {
      conflicts.push(previous.end > anchor.start
        ? `${previous.title} overlaps ${anchor.title}.`
        : `Insufficient travel time between ${previous.title} and ${anchor.title}.`);
    }
  }

  let items = [];
  let available = start;
  let left = origin ? {location: origin} : null;
  let work = 0;
  if (recovery) {
    items = recovery.previous.items.filter(item => item.start < recovery.at);
    left = items.at(-1) ?? left;
    for (const item of items) {
      if (item.isFixed || item.type === 'break') work = 0;
      else if (item.type === 'task') work += item.duration;
    }
    const delayStart = Math.max(recovery.at, items.at(-1)?.end ?? start);
    available = Math.min(end, delayStart + recovery.minutes);
    const next = anchors.find(anchor => anchor.start >= recovery.at);
    if (next && available + travel(left?.location, next.location) > next.start) {
      conflicts.push(`The delay leaves insufficient time to reach ${next.title} at its fixed start.`);
    }
    items = [...items, {type: 'delay', title: 'Unexpected delay', start: delayStart, end: available, duration: available - delayStart}].filter(item => item.duration > 0);
  }
  const placed = new Set(items.filter(item => item.type === 'task').map(item => item.id));
  const remaining = new Map(tasks.filter(task => !task.isFixed && !placed.has(task.id)).map(task => {
    const duration = Number(task.duration);
    const earliest = Math.max(start, timeToMinutes(task.windowStart) ?? start);
    const due = timeToMinutes(task.deadline) ?? end;
    const latest = Math.min(timeToMinutes(task.windowEnd) ?? end, due - duration, end - duration);
    return [task.id, {...task, duration, earliest, latest, due, priority: Number(task.priority) || 2}];
  }));

  if (!recovery && anchors.length && start + travel(origin, anchors[0].location) > anchors[0].start) {
    // The first commute may start before the planning window. Task starts still respect it.
    available = anchors[0].start - travel(origin, anchors[0].location);
  }

  if (!conflicts.length) {
    for (const right of [...anchors.filter(anchor => anchor.start >= available), null]) {
      const gap = {start: available, end: right?.start ?? end, left, right, work};
      const candidates = [...remaining.values()].filter(task => Number.isFinite(task.duration) && task.duration > 0 && task.earliest <= task.latest && task.latest >= gap.start && task.earliest + task.duration <= gap.end);
      for (const item of fillGap(candidates, gap, strategy, travel)) {
        items.push(item);
        if (item.type === 'task') remaining.delete(item.id);
      }
      if (!right) break;
      items.push(right);
      available = right.end;
      left = right;
      work = 0;
    }
  }
  const unplaced = [...remaining.values()];
  const errors = unplaced.map(task => task.earliest > task.latest
    ? `${task.title}: the start window or planning hours are too tight.`
    : `${task.title}: no placement selected within its window, travel and rest constraints.`);
  return {items, conflicts, errors, unplaced, start, end};
}

export function scheduleMetrics(result, tasks) {
  const minutesOf = type => result.items.filter(item => item.type === type).reduce((total, item) => total + item.duration, 0);
  const occupied = result.items.reduce((total, item) => total + Math.max(0, item.end - Math.max(result.start, item.start)), 0);
  const flexibleTasks = tasks.filter(task => !task.isFixed);
  const packed = result.items.filter(item => item.type === 'task' && !item.isFixed).length;
  const missedDeadlines = new Set(result.unplaced.filter(task => task.deadline && timeToMinutes(task.deadline) <= result.end).map(task => task.id));
  result.items.filter(item => item.type === 'task' && item.deadline && item.end > timeToMinutes(item.deadline))
    .forEach(item => missedDeadlines.add(item.id));
  return {
    conflicts: result.conflicts.length,
    unplaced: result.unplaced.length,
    missedDeadlines: missedDeadlines.size,
    travel: minutesOf('travel'),
    breaks: minutesOf('break'),
    idle: Math.max(0, result.end - result.start - occupied),
    packing: flexibleTasks.length ? Math.round(100 * packed / flexibleTasks.length) : 0
  };
}

