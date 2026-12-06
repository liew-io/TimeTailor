import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSchedule, scheduleMetrics } from '../scheduler.mjs';

const travel = (from, to) => from && to && from !== to ? 15 : 0;
const options = {start: 480, end: 1020, travel};
const taskIds = result => result.items.filter(item => item.type === 'task').map(item => item.id);

test('DP can skip a greedy choice, while Priority-First and EDF follow their own ordering', () => {
  const tasks = [
    {id: 'long', duration: 90, priority: 4, location: 'Library', windowEnd: '09:00', deadline: '09:30'},
    {id: 'notes', duration: 30, priority: 3, location: 'Library', windowEnd: '08:30', deadline: '09:00'},
    {id: 'quiz', duration: 30, priority: 3, location: 'Library', windowEnd: '08:00', deadline: '08:30'},
    {id: 'class', duration: 60, isFixed: true, startTime: '10:00', location: 'Campus'}
  ];
  const hybrid = buildSchedule(tasks, options);
  assert.deepEqual(taskIds(hybrid), ['quiz', 'notes', 'class']);
  assert.deepEqual(taskIds(buildSchedule(tasks, {...options, strategy: 'priority'})), ['long', 'class']);
  assert.deepEqual(taskIds(buildSchedule(tasks, {...options, strategy: 'edf'})), ['quiz', 'notes', 'class']);
  assert.equal(scheduleMetrics(hybrid, tasks).unplaced, 1);
  assert.equal(scheduleMetrics(hybrid, tasks).missedDeadlines, 1);
  assert.equal(scheduleMetrics(hybrid, tasks).travel, 15);
  assert.equal(scheduleMetrics(hybrid, tasks).packing, 67);
});

test('latest start is inclusive and tasks must finish by their deadline', () => {
  const tasks = [
    {id: 'exact', duration: 30, windowStart: '09:00', windowEnd: '09:00', deadline: '09:30'},
    {id: 'late', duration: 30, windowStart: '09:00', windowEnd: '08:59', deadline: '09:30'}
  ];
  const result = buildSchedule(tasks, options);
  assert.equal(result.items[0].start, 540);
  assert.deepEqual(result.unplaced.map(task => task.id), ['late']);
  assert.equal(scheduleMetrics(result, tasks).missedDeadlines, 1);
});

test('a required rest break and a travel buffer are disjoint', () => {
  const tasks = [
    {id: 'long', duration: 180, priority: 4, location: 'Library'},
    {id: 'short', duration: 30, priority: 3, location: 'Campus'}
  ];
  for (const strategy of ['hybrid', 'priority', 'edf']) {
    const result = buildSchedule(tasks, {...options, strategy});
    assert.deepEqual(result.items.map(item => [item.type, item.start, item.end]), [
      ['task', 480, 660], ['break', 660, 675], ['travel', 675, 690], ['task', 690, 720]
    ]);
  }
});

test('delay keeps prior activities and fixed start times while replanning future tasks', () => {
  const tasks = [
    {id: 'earlier', duration: 30, location: 'Campus'},
    {id: 'class', duration: 60, isFixed: true, startTime: '10:00', location: 'Campus'},
    {id: 'draft', duration: 120, windowStart: '11:30', windowEnd: '11:35', location: 'Library'},
    {id: 'shift', duration: 180, isFixed: true, startTime: '14:00', location: 'Work'}
  ];
  const previous = buildSchedule(tasks, options);
  assert.deepEqual(taskIds(previous), ['earlier', 'class', 'draft', 'shift']);
  const recovery = {previous, at: 660, minutes: 30};
  const result = buildSchedule(tasks, {...options, recovery});
  assert.deepEqual(taskIds(result), ['earlier', 'class', 'shift']);
  assert.deepEqual(result.items.slice(0, 2), previous.items.slice(0, 2));
  assert.equal(result.items.find(item => item.id === 'shift').start, 840);
  assert.deepEqual(result.unplaced.map(task => task.id), ['draft']);
  assert.equal(buildSchedule(tasks, {...options, recovery: {...recovery, minutes: 180}}).conflicts.length, 1);
});

test('overlapping anchors and impossible fixed-to-fixed travel are reported', () => {
  const anchor = {id: 'class', duration: 60, isFixed: true, startTime: '10:00', location: 'Campus'};
  const shift = {id: 'shift', duration: 60, isFixed: true, location: 'Work'};
  assert.match(buildSchedule([anchor, {...shift, startTime: '10:45'}], options).conflicts[0], /overlaps/);
  assert.match(buildSchedule([anchor, {...shift, startTime: '11:05'}], options).conflicts[0], /travel/);
  assert.equal(buildSchedule([anchor, {...shift, startTime: '11:15'}], options).conflicts.length, 0);
});

test('a fixed morning commitment includes a commute before planning hours', () => {
  const tasks = [{id: 'class', duration: 60, isFixed: true, startTime: '08:00', location: 'Campus'}];
  const result = buildSchedule(tasks, {...options, origin: 'Home', travel: (from, to) => travel(from, to) * 2});
  assert.deepEqual(result.items.map(item => [item.type, item.start, item.end]), [
    ['travel', 450, 480], ['task', 480, 540]
  ]);
  assert.equal(result.items[0].from, 'Home');
  assert.equal(scheduleMetrics(result, tasks).idle, 480);
});
