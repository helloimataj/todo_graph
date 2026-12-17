# todo-graph

A to-do list for people juggling several projects. Each project is a **sequence of
tasks**, and the list shows only the **current step** of each project: the first
task you haven't finished. Tick it off and the project moves on to its next step.

Open a project's dropdown to see every step and to add, edit, reorder, complete
or delete tasks.

![todo-graph in light mode](docs/screenshot-light.png)

- **No dependencies and no build step.** It's plain ES modules.
- **Drop-in web component.** `<todo-graph>` works on any site, with or without a framework.
- **Style-isolated.** Shadow DOM means your site's CSS can't break it, and it can't break your site.
  It inherits your font and text colour, so it fits light and dark themes.
- **Pluggable storage.** It saves to `localStorage` by default. Swap in your own backend with two functions.

## Try it

```bash
npm start
```

Then open http://localhost:8080. Browsers won't load ES modules from `file://`, so
double-clicking `index.html` won't work; any static server will do.

```bash
npm test
```

## Add it to your website

Copy the `src/` folder into your site (for example to `/js/todo-graph/`), then:

```html
<script type="module" src="/js/todo-graph/todo-graph-element.js"></script>

<todo-graph heading="What's next" storage-key="my-todos"></todo-graph>
```

That's all it needs.

### Attributes

| Attribute     | Default      | Meaning                                                  |
| ------------- | ------------ | -------------------------------------------------------- |
| `storage-key` | `todo-graph` | `localStorage` key. Use different keys for separate lists. |
| `storage`     | `local`      | `none` keeps data in memory only (nothing is saved).     |
| `heading`     | —            | Optional title shown above the list.                     |

### Theming

Set CSS custom properties on the element:

```css
todo-graph {
  --tg-accent: #e4572e;   /* buttons, current-step highlight */
  --tg-done: #2e9e6a;     /* ticks and progress bars */
  --tg-danger: #d64545;
  --tg-radius: 10px;      /* project card corners */
  --tg-gap: 0.75rem;      /* space between cards */
}
```

For deeper changes, the parts `::part(project)`, `::part(current)`, `::part(task)`
and `::part(button)` are styleable from outside.

### Saving to your own backend

Any object with `load()` and `save(data)` works. Either may return a Promise.

```html
<script type="module">
  import { httpAdapter } from '/js/todo-graph/todo-graph.js';

  // GET /api/todos returns the JSON (or 404 for a new board); PUT /api/todos stores it.
  document.querySelector('todo-graph').storage = httpAdapter('/api/todos', {
    headers: { Authorization: 'Bearer …' },
  });
</script>
```

The element fires `change` (with `event.detail.data`) after every edit, plus
`ready` and `error`.

### Scripting it

`element.graph` is the live model:

```js
const el = document.querySelector('todo-graph');
await el.ready;

const p = el.graph.addProject('Taxes', { tasks: ['Gather receipts', 'Fill in forms', 'File'] });
el.graph.completeCurrent(p.id);          // → { text: 'Fill in forms', ... }
el.graph.getCurrentTasks();              // → [{ project, task }, ...] one per project
```

### Using it with React, Vue, Svelte…

Use the web component as-is, since frameworks render custom elements fine. Or import
just the model and build your own UI on it:

```js
import { TodoGraph } from './todo-graph.js';

const graph = TodoGraph.fromJSON(savedData);
graph.subscribe(() => rerender(graph.getProjects()));
```

## How it works

`src/todo-graph.js` holds the model. It is a **linked list of linked lists**:

```
projects:  [Website] ⇄ [Shelves] ⇄ [Learn Rust]
               │           │            │
tasks:     Pick SSG ✓   Measure      Ch. 1–4 ✓
               ⇅           ⇅            ⇅
           Design ←cur  Buy parts    Exercise ✓
               ⇅           ⇅            ⇅
           About page   Mount        Ch. 5–8 ←cur
               ⇅                        ⇅
           Deploy                    CLI tool
```

Both levels are doubly linked lists, so inserting, removing and reordering are
O(1) once you have the node. An id → node index gives O(1) lookup by id. A
project's current task is the first node in its list that isn't done.

Finished tasks are kept (struck through) so you can see your progress and undo a
tick. **Clear finished** deletes them.

| Model method                                   | What it does                                 |
| ---------------------------------------------- | -------------------------------------------- |
| `addProject(name, { tasks, afterId, beforeId })` | Add a project, optionally with its steps      |
| `renameProject(id, name)` / `removeProject(id)` |                                               |
| `moveProject(id, -1 \| 1)`                     | Move up or down                              |
| `addTask(projectId, text, { afterId, beforeId })` | Insert a step (at the end by default)       |
| `editTask(id, text)` / `removeTask(id)`         |                                               |
| `moveTask(id, -1 \| 1)`                        | Reorder within its project                   |
| `setTaskDone(id, bool)` / `toggleTask(id)`      |                                               |
| `getCurrentTask(projectId)`                    | First unfinished task, or `null`             |
| `getCurrentTasks()`                            | `[{ project, task }]` for every project      |
| `completeCurrent(projectId)`                   | Tick the current step; returns the next one  |
| `clearCompleted(projectId?)`                   | Delete finished tasks                        |
| `getProjects()` / `getProject(id)` / `getTask(id)` | Plain snapshot objects                   |
| `toJSON()` / `TodoGraph.fromJSON(data)` / `load(data)` | Serialise and restore                |
| `subscribe(fn)` → `unsubscribe`                | Called after every change                    |
| `batch(fn)`                                    | Several changes, one notification            |

## Files

```
src/todo-graph.js           the model and storage adapters (no DOM)
src/todo-graph-element.js   the <todo-graph> web component
index.html                  demo page (with JSON export/import)
serve.js                    tiny static server for the demo
test/                       model tests (node --test)
```
