/**
 * <todo-graph> — a drop-in web component for the TodoGraph model.
 *
 *   <script type="module" src="/path/to/todo-graph-element.js"></script>
 *   <todo-graph storage-key="my-todos"></todo-graph>
 *
 * Attributes
 *   storage-key   localStorage key to save under (default "todo-graph")
 *   storage       "local" (default) or "none" to keep data in memory only
 *   heading       optional title shown above the list
 *
 * Properties
 *   .graph        the TodoGraph instance (full API, see todo-graph.js)
 *   .storage      set a custom { load(), save(data) } adapter (sync or async)
 *   .ready        a Promise that resolves once data has loaded
 *
 * Events
 *   ready         data has loaded
 *   change        detail: { data } — the board's JSON after any edit
 *   error         detail: { error } — loading or saving failed
 *
 * Styling: the component inherits font and colour from the page; tune it with
 * CSS custom properties on the element (see the :host block below), or with
 * ::part(project), ::part(current), ::part(task) and ::part(button).
 */

import { TodoGraph, localStorageAdapter, memoryAdapter } from './todo-graph.js';

const STYLE = /* css */ `
  :host {
    --tg-accent: #4f6df5;
    --tg-done: #2e9e6a;
    --tg-danger: #d64545;
    --tg-radius: 10px;
    --tg-gap: 0.75rem;
    --tg-surface: color-mix(in srgb, currentColor 4%, transparent);
    --tg-border: color-mix(in srgb, currentColor 14%, transparent);
    --tg-muted: color-mix(in srgb, currentColor 58%, transparent);

    display: block;
    font: inherit;
    color: inherit;
    line-height: 1.4;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }

  h2 { font-size: 1.15em; margin: 0 0 var(--tg-gap); }

  ul, ol { list-style: none; margin: 0; padding: 0; }

  button, input { font: inherit; color: inherit; }
  button {
    cursor: pointer;
    background: none;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 0.2em 0.5em;
    line-height: 1.2;
  }
  button:hover { background: var(--tg-surface); border-color: var(--tg-border); }
  button:focus-visible, input:focus-visible { outline: 2px solid var(--tg-accent); outline-offset: 1px; }
  button:disabled { opacity: 0.35; cursor: default; background: none; border-color: transparent; }
  button.primary { background: var(--tg-accent); color: #fff; border-color: var(--tg-accent); }
  button.primary:hover { filter: brightness(1.08); }
  button.danger { color: var(--tg-danger); }

  input[type="text"] {
    flex: 1;
    min-width: 0;
    padding: 0.35em 0.6em;
    border: 1px solid var(--tg-border);
    border-radius: 6px;
    background: transparent;
  }

  .projects { display: grid; gap: var(--tg-gap); }

  .project {
    border: 1px solid var(--tg-border);
    border-radius: var(--tg-radius);
    background: var(--tg-surface);
    padding: 0.7rem 0.85rem;
  }

  .head { display: flex; align-items: center; gap: 0.5rem; }
  .toggle {
    display: inline-flex; align-items: center; gap: 0.35rem;
    flex: 1; min-width: 0; padding: 0.15em 0.3em; margin-left: -0.3em;
    text-align: left; font-weight: 600;
  }
  .toggle .chev { display: inline-block; transition: transform 0.15s; color: var(--tg-muted); font-size: 0.8em; }
  .toggle[aria-expanded="true"] .chev { transform: rotate(90deg); }
  .toggle .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { color: var(--tg-muted); font-size: 0.85em; font-variant-numeric: tabular-nums; white-space: nowrap; }

  .bar { height: 3px; border-radius: 3px; background: var(--tg-border); margin: 0.45rem 0 0.55rem; overflow: hidden; }
  .bar > span { display: block; height: 100%; background: var(--tg-done); transition: width 0.25s; }

  .row { display: flex; align-items: center; gap: 0.5rem; min-height: 2rem; }
  .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .step { color: var(--tg-muted); font-size: 0.8em; white-space: nowrap; }
  .empty { color: var(--tg-muted); font-style: italic; }
  .finished { color: var(--tg-done); font-weight: 500; }

  .check {
    flex: none;
    width: 1.35rem; height: 1.35rem; padding: 0;
    display: inline-grid; place-items: center;
    border: 2px solid var(--tg-muted); border-radius: 50%;
    font-size: 0.75rem;
  }
  /* The tick lives in its own span: the border colours are derived from currentColor,
     so the button's own colour must stay the inherited text colour. */
  .check .tick { opacity: 0; }
  .check:hover { border-color: var(--tg-done); background: none; }
  .check:hover .tick { opacity: 1; color: var(--tg-done); }
  .done > .check { background: var(--tg-done); border-color: var(--tg-done); }
  .done > .check .tick { opacity: 1; color: #fff; }

  .tasks { display: grid; gap: 0.15rem; counter-reset: step; }
  .task { padding: 0.1rem 0.35rem; border-radius: 6px; counter-increment: step; }
  .task::before {
    content: counter(step);
    width: 1.3em; text-align: right; flex: none;
    color: var(--tg-muted); font-size: 0.8em; font-variant-numeric: tabular-nums;
  }
  .task.current { background: color-mix(in srgb, var(--tg-accent) 12%, transparent); }
  .task.current .text { font-weight: 600; }
  .task.done .text { text-decoration: line-through; color: var(--tg-muted); }
  .task .text { cursor: text; }
  .task .tools { display: flex; gap: 0.1rem; opacity: 0; transition: opacity 0.1s; }
  .task:hover .tools, .task:focus-within .tools { opacity: 1; }
  @media (hover: none) { .task .tools { opacity: 1; } }
  .tools button { padding: 0.15em 0.4em; color: var(--tg-muted); }
  .tools button:hover { color: inherit; }

  form.inline { display: flex; gap: 0.4rem; margin-top: 0.5rem; }
  .task form.inline { flex: 1; margin: 0; }

  .panel-foot {
    display: flex; flex-wrap: wrap; gap: 0.25rem; justify-content: flex-end;
    margin-top: 0.6rem; padding-top: 0.5rem; border-top: 1px dashed var(--tg-border);
  }
  .panel-foot button { font-size: 0.85em; color: var(--tg-muted); }
  .panel-foot button.danger { color: var(--tg-danger); }

  .new-project { margin-top: var(--tg-gap); }
  .status { color: var(--tg-muted); }
`;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export class TodoGraphElement extends HTMLElement {
  static observedAttributes = ['storage-key', 'storage', 'heading'];

  #graph = new TodoGraph();
  #storage = null;
  #customStorage = false;
  #unsubscribe = null;
  #root;
  #view;
  #loaded = false;
  #suppressSave = false;
  #loadToken = 0;
  #resolveReady;
  #expanded = new Set();
  #editing = null; // { kind: 'task' | 'project', id }
  #focusAfterRender = null;

  ready = new Promise((r) => (this.#resolveReady = r));

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open', delegatesFocus: false });
    this.#root.innerHTML = `<style>${STYLE}</style><div class="view"></div>`;
    this.#view = this.#root.querySelector('.view');
    this.#root.addEventListener('click', (e) => this.#onClick(e));
    this.#root.addEventListener('submit', (e) => this.#onSubmit(e));
    this.#root.addEventListener('keydown', (e) => this.#onKeydown(e));
    this.#root.addEventListener('dblclick', (e) => this.#onDblClick(e));
    this.#root.addEventListener('focusout', (e) => this.#onFocusOut(e));
  }

  // ----- public API -------------------------------------------------------

  get graph() {
    return this.#graph;
  }

  get storage() {
    return this.#storage;
  }

  set storage(adapter) {
    this.#storage = adapter;
    this.#customStorage = true;
    if (this.isConnected) this.#load();
  }

  /** Open or close a project's task list. */
  toggleProject(projectId, open = !this.#expanded.has(projectId)) {
    if (open) this.#expanded.add(projectId);
    else this.#expanded.delete(projectId);
    this.#render();
  }

  // ----- lifecycle --------------------------------------------------------

  connectedCallback() {
    if (!this.#unsubscribe) {
      this.#unsubscribe = this.#graph.subscribe(() => this.#onGraphChange());
    }
    if (!this.#loaded) this.#load();
    else this.#render();
  }

  disconnectedCallback() {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if ((name === 'storage-key' || name === 'storage') && this.isConnected && !this.#customStorage) this.#load();
    else if (this.#loaded) this.#render();
  }

  #defaultStorage() {
    if (this.getAttribute('storage') === 'none') return memoryAdapter();
    return localStorageAdapter(this.getAttribute('storage-key') || 'todo-graph');
  }

  async #load() {
    const token = ++this.#loadToken;
    if (!this.#customStorage) this.#storage = this.#defaultStorage();
    this.#loaded = false;
    this.#render();
    let data = null;
    try {
      data = await this.#storage.load();
    } catch (error) {
      this.#fail(error);
    }
    if (token !== this.#loadToken) return; // a newer load superseded this one
    this.#loaded = true; // set first so the load's change notification doesn't save straight back
    this.#suppressSave = true;
    try {
      this.#graph.load(data);
    } catch (error) {
      this.#fail(error);
      this.#graph.load(null);
    } finally {
      this.#suppressSave = false;
    }
    this.#render();
    this.#resolveReady(this);
    this.dispatchEvent(new CustomEvent('ready'));
  }

  #onGraphChange() {
    if (!this.#loaded) return;
    // Forget UI state for projects that no longer exist.
    for (const id of this.#expanded) if (!this.#graph.getProject(id)) this.#expanded.delete(id);
    this.#render();
    if (this.#suppressSave) return;
    const data = this.#graph.toJSON();
    try {
      const pending = this.#storage?.save(data);
      if (pending?.catch) pending.catch((error) => this.#fail(error));
    } catch (error) {
      this.#fail(error);
    }
    this.dispatchEvent(new CustomEvent('change', { detail: { data } }));
  }

  #fail(error) {
    console.error('[todo-graph]', error);
    this.dispatchEvent(new CustomEvent('error', { detail: { error } }));
  }

  // ----- rendering --------------------------------------------------------

  #render() {
    const focus = this.#captureFocus();
    if (!this.#loaded) {
      this.#view.innerHTML = '<p class="status">Loading…</p>';
      return;
    }
    const heading = this.getAttribute('heading');
    const projects = this.#graph.getProjects();
    this.#view.innerHTML = `
      ${heading ? `<h2>${esc(heading)}</h2>` : ''}
      ${projects.length ? '' : '<p class="empty">No projects yet. Add one below.</p>'}
      <ul class="projects">${projects.map((p) => this.#renderProject(p)).join('')}</ul>
      <form class="inline new-project" data-form="add-project">
        <input type="text" name="text" placeholder="New project…" aria-label="New project name" data-focus="add-project" autocomplete="off">
        <button class="primary" type="submit">Add project</button>
      </form>`;
    this.#restoreFocus(this.#focusAfterRender ?? focus);
    this.#focusAfterRender = null;
  }

  #renderProject(p) {
    const open = this.#expanded.has(p.id);
    const editingName = this.#editing?.kind === 'project' && this.#editing.id === p.id;
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    const panelId = `panel-${esc(p.id)}`;

    const head = editingName
      ? `<form class="inline" data-form="rename-project" data-project="${esc(p.id)}" style="margin:0;flex:1">
           <input type="text" name="text" value="${esc(p.name)}" aria-label="Project name" data-focus="rename:${esc(p.id)}" data-edit autocomplete="off">
           <button type="submit" class="primary">Save</button>
         </form>`
      : `<button class="toggle" data-action="toggle" data-project="${esc(p.id)}" aria-expanded="${open}" aria-controls="${panelId}" data-focus="toggle:${esc(p.id)}">
           <span class="chev" aria-hidden="true">▶</span><span class="name">${esc(p.name)}</span>
         </button>
         <span class="count" aria-label="${p.done} of ${p.total} tasks done">${p.done}/${p.total}</span>`;

    let summary = '';
    if (!open) {
      if (p.currentTask) {
        const step = p.tasks.findIndex((t) => t.id === p.currentTask.id) + 1;
        summary = `<div class="row current" part="current">
            <button class="check" data-action="complete-current" data-project="${esc(p.id)}" aria-label="Mark “${esc(p.currentTask.text)}” done" title="Mark done" data-focus="current:${esc(p.id)}"><span class="tick" aria-hidden="true">✓</span></button>
            <span class="text">${esc(p.currentTask.text)}</span>
            <span class="step">step ${step} of ${p.total}</span>
          </div>`;
      } else if (p.complete) {
        summary = `<div class="row"><span class="finished">✓ All ${p.total} tasks done</span></div>`;
      } else {
        summary = `<div class="row"><span class="empty">No tasks yet — open the project to add some.</span></div>`;
      }
    }

    return `<li class="project" part="project">
      <div class="head">${head}</div>
      <div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
      ${summary}
      <div class="panel" id="${panelId}" ${open ? '' : 'hidden'}>
        ${open ? this.#renderPanel(p) : ''}
      </div>
    </li>`;
  }

  #renderPanel(p) {
    const currentId = p.currentTask?.id;
    const rows = p.tasks
      .map((t, i) => {
        const pid = esc(p.id);
        const tid = esc(t.id);
        const cls = ['row', 'task', t.done && 'done', t.id === currentId && 'current'].filter(Boolean).join(' ');
        if (this.#editing?.kind === 'task' && this.#editing.id === t.id) {
          return `<li class="${cls}" part="task">
            <form class="inline" data-form="edit-task" data-task="${tid}">
              <input type="text" name="text" value="${esc(t.text)}" aria-label="Edit task" data-focus="edit:${tid}" data-edit autocomplete="off">
              <button type="submit" class="primary">Save</button>
            </form>
          </li>`;
        }
        return `<li class="${cls}" part="task">
          <button class="check" data-action="toggle-task" data-task="${tid}" aria-pressed="${t.done}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.text)}" title="${t.done ? 'Mark not done' : 'Mark done'}" data-focus="check:${tid}"><span class="tick" aria-hidden="true">✓</span></button>
          <span class="text" data-task="${tid}" title="Double-click to edit">${esc(t.text)}</span>
          <span class="tools">
            <button part="button" data-action="move-task" data-dir="-1" data-task="${tid}" ${i === 0 ? 'disabled' : ''} aria-label="Move up" title="Move up" data-focus="up:${tid}">↑</button>
            <button part="button" data-action="move-task" data-dir="1" data-task="${tid}" ${i === p.tasks.length - 1 ? 'disabled' : ''} aria-label="Move down" title="Move down" data-focus="down:${tid}">↓</button>
            <button part="button" data-action="edit-task" data-task="${tid}" aria-label="Edit" title="Edit">✎</button>
            <button part="button" class="danger" data-action="remove-task" data-task="${tid}" data-project="${pid}" aria-label="Delete task" title="Delete">✕</button>
          </span>
        </li>`;
      })
      .join('');

    const projects = this.#graph.getProjects();
    const index = projects.findIndex((x) => x.id === p.id);
    const pid = esc(p.id);
    return `
      ${p.tasks.length ? `<ol class="tasks">${rows}</ol>` : '<p class="empty">No tasks yet.</p>'}
      <form class="inline" data-form="add-task" data-project="${pid}">
        <input type="text" name="text" placeholder="Add a task to the end…" aria-label="New task for ${esc(p.name)}" data-focus="add-task:${pid}" autocomplete="off">
        <button type="submit" class="primary">Add</button>
      </form>
      <div class="panel-foot">
        <button part="button" data-action="move-project" data-dir="-1" data-project="${pid}" ${index === 0 ? 'disabled' : ''} data-focus="pup:${pid}">↑ Move project up</button>
        <button part="button" data-action="move-project" data-dir="1" data-project="${pid}" ${index === projects.length - 1 ? 'disabled' : ''} data-focus="pdown:${pid}">↓ Move down</button>
        <button part="button" data-action="rename-project" data-project="${pid}">Rename</button>
        <button part="button" data-action="clear-completed" data-project="${pid}" ${p.done ? '' : 'disabled'}>Clear finished</button>
        <button part="button" class="danger" data-action="remove-project" data-project="${pid}">Delete project</button>
      </div>`;
  }

  #captureFocus() {
    const el = this.#root.activeElement;
    const key = el?.dataset?.focus;
    if (!key) return null;
    return { key, value: el.tagName === 'INPUT' && !el.dataset.edit ? el.value : null };
  }

  #restoreFocus(focus) {
    if (!focus) return;
    const el = (focus.keys ?? [focus.key])
      .map((k) => this.#root.querySelector(`[data-focus="${CSS.escape(k)}"]`))
      .find((x) => x && !x.disabled);
    if (!el) return;
    el.focus();
    if (el.dataset.edit) el.select();
    else if (focus.value != null) el.value = focus.value;
  }

  // ----- interaction ------------------------------------------------------

  #onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const { action, project, task, dir } = btn.dataset;
    const g = this.#graph;

    switch (action) {
      case 'toggle':
        this.toggleProject(project);
        break;
      case 'complete-current':
        // Keep keyboard focus on the project's next step (or its header when finished).
        this.#focusAfterRender = { keys: [`current:${project}`, `toggle:${project}`] };
        g.completeCurrent(project);
        break;
      case 'toggle-task':
        g.toggleTask(task);
        break;
      case 'move-task':
        g.moveTask(task, Number(dir));
        break;
      case 'edit-task':
        this.#startEdit('task', task);
        break;
      case 'remove-task':
        this.#focusAfterRender = { key: `add-task:${project}` };
        g.removeTask(task);
        break;
      case 'move-project':
        g.moveProject(project, Number(dir));
        break;
      case 'rename-project':
        this.#startEdit('project', project);
        break;
      case 'clear-completed':
        g.clearCompleted(project);
        break;
      case 'remove-project': {
        const p = g.getProject(project);
        const msg = `Delete “${p.name}” and its ${p.total} task${p.total === 1 ? '' : 's'}?`;
        if (p.total === 0 || confirm(msg)) {
          this.#focusAfterRender = { key: 'add-project' };
          g.removeProject(project);
        }
        break;
      }
    }
  }

  #onDblClick(e) {
    const text = e.target.closest('.task .text[data-task]');
    if (text) this.#startEdit('task', text.dataset.task);
  }

  #startEdit(kind, id) {
    this.#editing = { kind, id };
    this.#focusAfterRender = { key: kind === 'task' ? `edit:${id}` : `rename:${id}` };
    this.#render();
  }

  #finishEdit(form, save) {
    const editing = this.#editing;
    if (!editing) return;
    this.#editing = null;
    const text = form.elements.text.value.trim();
    const g = this.#graph;
    if (editing.kind === 'task') {
      this.#focusAfterRender = { key: `check:${editing.id}` };
      if (save && text && text !== g.getTask(editing.id)?.text) return g.editTask(editing.id, text);
    } else {
      this.#focusAfterRender = { key: `toggle:${editing.id}` };
      if (save && text && text !== g.getProject(editing.id)?.name) return g.renameProject(editing.id, text);
    }
    this.#render();
  }

  #onSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const text = form.elements.text.value.trim();
    const g = this.#graph;

    switch (form.dataset.form) {
      case 'add-project': {
        if (!text) return;
        g.batch(() => {
          const created = g.addProject(text);
          this.#expanded.add(created.id); // open it so its steps can be typed straight away
          this.#focusAfterRender = { key: `add-task:${created.id}` };
        });
        return;
      }
      case 'add-task':
        if (!text) return;
        this.#focusAfterRender = { key: `add-task:${form.dataset.project}` }; // keep typing the next step
        g.addTask(form.dataset.project, text);
        return;
      case 'edit-task':
      case 'rename-project':
        this.#finishEdit(form, true);
        return;
    }
  }

  #onKeydown(e) {
    if (e.key === 'Escape' && e.target.dataset?.edit != null) {
      e.preventDefault();
      this.#finishEdit(e.target.form, false);
    }
  }

  #onFocusOut(e) {
    // Clicking away from an inline editor saves it, unless focus moved to its own Save button.
    const input = e.target;
    if (input.dataset?.edit == null || !this.#editing) return;
    if (input.form?.contains(e.relatedTarget)) return;
    queueMicrotask(() => {
      if (this.#editing && input.isConnected) this.#finishEdit(input.form, true);
    });
  }
}

if (!customElements.get('todo-graph')) customElements.define('todo-graph', TodoGraphElement);

export { TodoGraph };
