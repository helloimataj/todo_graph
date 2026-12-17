import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LinkedList, TodoGraph, memoryAdapter } from '../src/todo-graph.js';

test('LinkedList: append, insert, remove, shift', () => {
  const l = new LinkedList(['b']);
  const a = l.prepend('a');
  const d = l.append('d');
  l.insertBefore(d, 'c');
  assert.deepEqual(l.toArray(), ['a', 'b', 'c', 'd']);
  assert.equal(l.size, 4);

  assert.equal(l.shift(a, -1), false, 'head cannot move up');
  assert.equal(l.shift(a, 1), true);
  assert.deepEqual(l.toArray(), ['b', 'a', 'c', 'd']);
  assert.equal(l.shift(d, 1), false, 'tail cannot move down');
  l.shift(d, -1);
  assert.deepEqual(l.toArray(), ['b', 'a', 'd', 'c']);
  assert.equal(l.tail.value, 'c');

  l.remove(l.head);
  l.remove(l.tail);
  assert.deepEqual(l.toArray(), ['a', 'd']);
  assert.equal(l.head.prev, null);
  assert.equal(l.tail.next, null);
  assert.equal(l.size, 2);
});

test('the current task is the first unfinished one, and advances on completion', () => {
  const g = new TodoGraph();
  const p = g.addProject('Website', { tasks: ['Design', 'Build', 'Deploy'] });
  assert.equal(g.getCurrentTask(p.id).text, 'Design');

  assert.equal(g.completeCurrent(p.id).text, 'Build');
  assert.equal(g.completeCurrent(p.id).text, 'Deploy');
  assert.equal(g.completeCurrent(p.id), null);
  assert.equal(g.getProject(p.id).complete, true);
  assert.equal(g.completeCurrent(p.id), null, 'completing a finished project is a no-op');

  // Un-finishing an earlier step makes it current again.
  const [design] = g.getProject(p.id).tasks;
  g.setTaskDone(design.id, false);
  assert.equal(g.getCurrentTask(p.id).id, design.id);
});

test('getCurrentTasks lists one current step per project, in order', () => {
  const g = new TodoGraph();
  g.addProject('A', { tasks: [{ text: 'a1', done: true }, 'a2'] });
  g.addProject('B', { tasks: ['b1', 'b2'] });
  g.addProject('C');
  assert.deepEqual(
    g.getCurrentTasks().map(({ project, task }) => [project.name, task?.text ?? null]),
    [['A', 'a2'], ['B', 'b1'], ['C', null]],
  );
  assert.equal(g.getProject(g.getProjects()[2].id).complete, false, 'an empty project is not "complete"');
});

test('tasks can be added at a position, edited, reordered and removed', () => {
  const g = new TodoGraph();
  const { id } = g.addProject('P', { tasks: ['one', 'three'] });
  const [one, three] = g.getProject(id).tasks;
  const two = g.addTask(id, 'two', { afterId: one.id });
  g.addTask(id, 'zero', { beforeId: one.id });
  const texts = () => g.getProject(id).tasks.map((t) => t.text);
  assert.deepEqual(texts(), ['zero', 'one', 'two', 'three']);

  g.editTask(two.id, '  2  ');
  assert.equal(g.getTask(two.id).text, '2');
  assert.equal(g.getTask(two.id).projectId, id);

  assert.equal(g.moveTask(three.id, -1), true);
  assert.deepEqual(texts(), ['zero', 'one', 'three', '2']);

  g.removeTask(one.id);
  assert.deepEqual(texts(), ['zero', 'three', '2']);
  assert.equal(g.getTask(one.id), null);
  assert.throws(() => g.editTask(one.id, 'x'), /No task/);
});

test('validation', () => {
  const g = new TodoGraph();
  assert.throws(() => g.addProject('   '), /cannot be empty/);
  const a = g.addProject('A', { tasks: ['x'] });
  const b = g.addProject('B');
  assert.throws(() => g.addTask(a.id, ''), /cannot be empty/);
  assert.throws(() => g.addTask('nope', 'x'), /No project/);
  const [x] = g.getProject(a.id).tasks;
  assert.throws(() => g.addTask(b.id, 'y', { afterId: x.id }), /not in project/);
});

test('projects can be renamed, reordered and removed (with their tasks)', () => {
  const g = new TodoGraph();
  const a = g.addProject('A', { tasks: ['a1'] });
  const b = g.addProject('B');
  const c = g.addProject('C', { afterId: a.id });
  const names = () => g.getProjects().map((p) => p.name);
  assert.deepEqual(names(), ['A', 'C', 'B']);

  g.moveProject(b.id, -1);
  assert.deepEqual(names(), ['A', 'B', 'C']);
  g.renameProject(c.id, 'Sea');
  assert.equal(g.getProject(c.id).name, 'Sea');

  const [a1] = g.getProject(a.id).tasks;
  g.removeProject(a.id);
  assert.deepEqual(names(), ['B', 'Sea']);
  assert.equal(g.getTask(a1.id), null, 'tasks go with their project');
});

test('clearCompleted removes only finished tasks', () => {
  const g = new TodoGraph();
  const a = g.addProject('A', { tasks: [{ text: '1', done: true }, '2', { text: '3', done: true }] });
  const b = g.addProject('B', { tasks: [{ text: 'x', done: true }] });
  assert.equal(g.clearCompleted(a.id), 2);
  assert.deepEqual(g.getProject(a.id).tasks.map((t) => t.text), ['2']);
  assert.equal(g.getProject(b.id).total, 1);
  assert.equal(g.clearCompleted(), 1);
  assert.equal(g.getProject(b.id).total, 0);
});

test('toJSON / fromJSON round-trips order, ids and done state', () => {
  const g = new TodoGraph();
  const a = g.addProject('A', { tasks: ['a1', { text: 'a2', done: true }] });
  g.addProject('B', { tasks: ['b1'] });
  g.moveProject(a.id, 1);
  const json = JSON.parse(JSON.stringify(g.toJSON()));
  assert.equal(json.version, 1);

  const copy = TodoGraph.fromJSON(json);
  assert.deepEqual(copy.toJSON(), json);
  assert.deepEqual(copy.getProjects().map((p) => p.name), ['B', 'A']);
  assert.equal(copy.getCurrentTask(a.id).text, 'a1');
  // The copy is fully live: lookups by id work.
  copy.completeCurrent(a.id);
  assert.equal(copy.getProject(a.id).complete, true);

  assert.deepEqual(TodoGraph.fromJSON(null).getProjects(), []);
});

test('subscribers hear about every change; batch() coalesces', () => {
  const g = new TodoGraph();
  let calls = 0;
  const off = g.subscribe(() => calls++);

  g.addProject('A', { tasks: ['1', '2', '3'] });
  assert.equal(calls, 1, 'adding a project with tasks is one change');

  const { id } = g.getProjects()[0];
  g.completeCurrent(id);
  assert.equal(calls, 2);

  g.batch(() => {
    g.addTask(id, '4');
    g.addTask(id, '5');
    g.renameProject(id, 'A!');
  });
  assert.equal(calls, 3);

  g.load(g.toJSON());
  assert.equal(calls, 4, 'load is one change');

  assert.equal(g.moveProject(id, -1), false);
  assert.equal(calls, 4, 'no-op moves do not notify');

  off();
  g.addProject('B');
  assert.equal(calls, 4);
});

test('snapshots are copies and cannot corrupt the model', () => {
  const g = new TodoGraph();
  const p = g.addProject('A', { tasks: ['x'] });
  p.tasks[0].text = 'hacked';
  p.tasks.length = 0;
  assert.equal(g.getProject(p.id).tasks[0].text, 'x');
});

test('memoryAdapter stores and returns data', () => {
  const store = memoryAdapter();
  assert.equal(store.load(), null);
  const g = new TodoGraph();
  g.addProject('A', { tasks: ['x'] });
  store.save(g.toJSON());
  assert.deepEqual(TodoGraph.fromJSON(store.load()).toJSON(), g.toJSON());
});
