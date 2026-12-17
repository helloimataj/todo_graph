/**
 * todo-graph core — a framework-free data model.
 *
 * The board is a linked list of projects; every project holds a linked list
 * of tasks. A project's "current" task is the first task in its sequence that
 * is not done, so completing it moves the project on to its next step.
 *
 * This file has no DOM or storage dependencies: use it from the bundled web
 * component, from React/Vue/Svelte, or from Node.
 */

// ---------------------------------------------------------------------------
// Doubly linked list
// ---------------------------------------------------------------------------

export class ListNode {
  constructor(value) {
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

export class LinkedList {
  constructor(values = []) {
    this.head = null;
    this.tail = null;
    this.size = 0;
    for (const v of values) this.append(v);
  }

  append(value) {
    return this.#link(new ListNode(value), this.tail, null);
  }

  prepend(value) {
    return this.#link(new ListNode(value), null, this.head);
  }

  insertAfter(node, value) {
    return this.#link(new ListNode(value), node, node.next);
  }

  insertBefore(node, value) {
    return this.#link(new ListNode(value), node.prev, node);
  }

  remove(node) {
    this.#unlink(node);
    return node.value;
  }

  /** Swap a node one step toward the head (-1) or the tail (+1). */
  shift(node, direction) {
    if (direction < 0 && node.prev) {
      const before = node.prev;
      this.#unlink(node);
      this.#link(node, before.prev, before);
      return true;
    }
    if (direction > 0 && node.next) {
      const after = node.next;
      this.#unlink(node);
      this.#link(node, after, after.next);
      return true;
    }
    return false;
  }

  *nodes() {
    for (let n = this.head; n; n = n.next) yield n;
  }

  *[Symbol.iterator]() {
    for (const n of this.nodes()) yield n.value;
  }

  toArray() {
    return [...this];
  }

  #link(node, prev, next) {
    node.prev = prev;
    node.next = next;
    if (prev) prev.next = node;
    else this.head = node;
    if (next) next.prev = node;
    else this.tail = node;
    this.size++;
    return node;
  }

  #unlink(node) {
    if (node.prev) node.prev.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
    node.prev = node.next = null;
    this.size--;
  }
}

// ---------------------------------------------------------------------------
// TodoGraph
// ---------------------------------------------------------------------------

const SCHEMA_VERSION = 1;

export function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function cleanText(text, what) {
  const t = String(text ?? '').trim();
  if (!t) throw new Error(`${what} cannot be empty`);
  return t;
}

const snapshotTask = (t) => ({ ...t });

export class TodoGraph {
  #projects = new LinkedList(); // LinkedList<{ id, name, createdAt, tasks: LinkedList<Task> }>
  #projectIndex = new Map(); // projectId -> ListNode<Project>
  #taskIndex = new Map(); // taskId -> { project: ListNode<Project>, node: ListNode<Task> }
  #listeners = new Set();
  #batchDepth = 0;
  #pending = false;

  // ----- change notification ----------------------------------------------

  /** Call `listener(graph)` after every change. Returns an unsubscribe function. */
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Run several mutations and notify listeners once. */
  batch(fn) {
    this.#batchDepth++;
    try {
      return fn(this);
    } finally {
      this.#batchDepth--;
      if (this.#batchDepth === 0 && this.#pending) {
        this.#pending = false;
        this.#emit();
      }
    }
  }

  #changed() {
    if (this.#batchDepth > 0) this.#pending = true;
    else this.#emit();
  }

  #emit() {
    for (const fn of this.#listeners) fn(this);
  }

  // ----- lookup helpers ---------------------------------------------------

  #projectNode(projectId) {
    const node = this.#projectIndex.get(projectId);
    if (!node) throw new Error(`No project with id "${projectId}"`);
    return node;
  }

  #taskEntry(taskId) {
    const entry = this.#taskIndex.get(taskId);
    if (!entry) throw new Error(`No task with id "${taskId}"`);
    return entry;
  }

  #currentNode(projectNode) {
    for (const n of projectNode.value.tasks.nodes()) if (!n.value.done) return n;
    return null;
  }

  #snapshotProject(node) {
    const p = node.value;
    const tasks = p.tasks.toArray().map(snapshotTask);
    const current = this.#currentNode(node);
    return {
      id: p.id,
      name: p.name,
      createdAt: p.createdAt,
      tasks,
      currentTask: current ? snapshotTask(current.value) : null,
      done: tasks.filter((t) => t.done).length,
      total: tasks.length,
      complete: tasks.length > 0 && !current,
    };
  }

  // ----- projects ---------------------------------------------------------

  /** Every project, in order, as plain snapshot objects. */
  getProjects() {
    return [...this.#projects.nodes()].map((n) => this.#snapshotProject(n));
  }

  getProject(projectId) {
    const node = this.#projectIndex.get(projectId);
    return node ? this.#snapshotProject(node) : null;
  }

  /**
   * Add a project. `tasks` may be strings or `{ text, done }` objects.
   * Options: `afterId` / `beforeId` to position it next to another project.
   */
  addProject(name, { tasks = [], id = makeId(), createdAt = Date.now(), afterId, beforeId } = {}) {
    if (this.#projectIndex.has(id)) throw new Error(`Duplicate project id "${id}"`);
    const project = { id, name: cleanText(name, 'Project name'), createdAt, tasks: new LinkedList() };
    let node;
    if (afterId != null) node = this.#projects.insertAfter(this.#projectNode(afterId), project);
    else if (beforeId != null) node = this.#projects.insertBefore(this.#projectNode(beforeId), project);
    else node = this.#projects.append(project);
    this.#projectIndex.set(id, node);
    this.batch(() => {
      this.#changed();
      for (const t of tasks) {
        const spec = typeof t === 'string' ? { text: t } : t;
        this.addTask(id, spec.text, spec);
      }
    });
    return this.getProject(id);
  }

  renameProject(projectId, name) {
    this.#projectNode(projectId).value.name = cleanText(name, 'Project name');
    this.#changed();
  }

  removeProject(projectId) {
    const node = this.#projectNode(projectId);
    for (const t of node.value.tasks) this.#taskIndex.delete(t.id);
    this.#projects.remove(node);
    this.#projectIndex.delete(projectId);
    this.#changed();
  }

  /** Move a project up (-1) or down (+1) in the list. Returns whether it moved. */
  moveProject(projectId, direction) {
    const moved = this.#projects.shift(this.#projectNode(projectId), direction);
    if (moved) this.#changed();
    return moved;
  }

  // ----- tasks ------------------------------------------------------------

  getTask(taskId) {
    const entry = this.#taskIndex.get(taskId);
    return entry ? { ...snapshotTask(entry.node.value), projectId: entry.project.value.id } : null;
  }

  /**
   * Add a task to a project's sequence (at the end by default).
   * Options: `afterId` / `beforeId` (task ids in the same project), `done`.
   */
  addTask(projectId, text, { afterId, beforeId, done = false, id = makeId(), createdAt = Date.now(), doneAt = null } = {}) {
    const projectNode = this.#projectNode(projectId);
    if (this.#taskIndex.has(id)) throw new Error(`Duplicate task id "${id}"`);
    const task = { id, text: cleanText(text, 'Task'), done: !!done, createdAt, doneAt: done ? doneAt ?? Date.now() : null };
    const list = projectNode.value.tasks;
    const sibling = (sid) => {
      const e = this.#taskEntry(sid);
      if (e.project !== projectNode) throw new Error(`Task "${sid}" is not in project "${projectId}"`);
      return e.node;
    };
    let node;
    if (afterId != null) node = list.insertAfter(sibling(afterId), task);
    else if (beforeId != null) node = list.insertBefore(sibling(beforeId), task);
    else node = list.append(task);
    this.#taskIndex.set(id, { project: projectNode, node });
    this.#changed();
    return snapshotTask(task);
  }

  editTask(taskId, text) {
    this.#taskEntry(taskId).node.value.text = cleanText(text, 'Task');
    this.#changed();
  }

  removeTask(taskId) {
    const { project, node } = this.#taskEntry(taskId);
    project.value.tasks.remove(node);
    this.#taskIndex.delete(taskId);
    this.#changed();
  }

  /** Move a task earlier (-1) or later (+1) in its project. Returns whether it moved. */
  moveTask(taskId, direction) {
    const { project, node } = this.#taskEntry(taskId);
    const moved = project.value.tasks.shift(node, direction);
    if (moved) this.#changed();
    return moved;
  }

  setTaskDone(taskId, done = true) {
    const task = this.#taskEntry(taskId).node.value;
    if (task.done === !!done) return;
    task.done = !!done;
    task.doneAt = done ? Date.now() : null;
    this.#changed();
  }

  toggleTask(taskId) {
    this.setTaskDone(taskId, !this.#taskEntry(taskId).node.value.done);
  }

  // ----- the sequence -----------------------------------------------------

  /** The first unfinished task in a project, or null if there is none. */
  getCurrentTask(projectId) {
    const n = this.#currentNode(this.#projectNode(projectId));
    return n ? snapshotTask(n.value) : null;
  }

  /** `[{ project, task }]` — the current step for every project, in order. */
  getCurrentTasks() {
    return this.getProjects().map((p) => ({ project: p, task: p.currentTask }));
  }

  /** Mark a project's current task done; returns the new current task (or null). */
  completeCurrent(projectId) {
    const n = this.#currentNode(this.#projectNode(projectId));
    if (!n) return null;
    this.setTaskDone(n.value.id, true);
    return this.getCurrentTask(projectId);
  }

  /** Delete the finished tasks of one project, or of every project if no id is given. */
  clearCompleted(projectId) {
    const targets = projectId != null ? [this.#projectNode(projectId)] : [...this.#projects.nodes()];
    let removed = 0;
    for (const p of targets) {
      for (const n of [...p.value.tasks.nodes()]) {
        if (!n.value.done) continue;
        p.value.tasks.remove(n);
        this.#taskIndex.delete(n.value.id);
        removed++;
      }
    }
    if (removed) this.#changed();
    return removed;
  }

  // ----- serialisation ----------------------------------------------------

  /** Plain JSON-safe data: `{ version, projects: [{ ..., tasks: [...] }] }`. */
  toJSON() {
    return {
      version: SCHEMA_VERSION,
      projects: this.#projects.toArray().map((p) => ({
        id: p.id,
        name: p.name,
        createdAt: p.createdAt,
        tasks: p.tasks.toArray().map(snapshotTask),
      })),
    };
  }

  /** Replace everything with data from `toJSON()`. */
  load(data) {
    this.#projects = new LinkedList();
    this.#projectIndex.clear();
    this.#taskIndex.clear();
    this.batch(() => {
      this.#changed();
      for (const p of data?.projects ?? []) {
        this.addProject(p.name, { id: p.id ?? makeId(), createdAt: p.createdAt ?? Date.now(), tasks: p.tasks ?? [] });
      }
    });
    return this;
  }

  static fromJSON(data) {
    return new TodoGraph().load(data);
  }
}

// ---------------------------------------------------------------------------
// Storage adapters — anything with load() and save(data) works, sync or async.
// ---------------------------------------------------------------------------

/** Persist to the browser's localStorage under `key`. */
export function localStorageAdapter(key = 'todo-graph') {
  return {
    load() {
      try {
        const raw = globalThis.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    save(data) {
      try {
        globalThis.localStorage?.setItem(key, JSON.stringify(data));
      } catch {
        /* storage full or unavailable (private mode, sandboxed iframe) */
      }
    },
  };
}

/** Keep data in memory only (nothing survives a reload). */
export function memoryAdapter(initial = null) {
  let data = initial;
  return {
    load: () => data,
    save: (d) => {
      data = d;
    },
  };
}

/**
 * Persist to your own backend. Expects `GET url` to return the JSON from
 * `toJSON()` (or 404 / empty for a new board) and `PUT url` to store it.
 */
export function httpAdapter(url, { headers = {} } = {}) {
  return {
    async load() {
      const res = await fetch(url, { headers });
      if (res.status === 404 || res.status === 204) return null;
      if (!res.ok) throw new Error(`Loading todo-graph failed: ${res.status}`);
      return res.json();
    },
    async save(data) {
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`Saving todo-graph failed: ${res.status}`);
    },
  };
}
