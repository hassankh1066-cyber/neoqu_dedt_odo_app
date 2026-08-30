import { FormEvent, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

type Priority = "Focus" | "Standard" | "Low";
type Filter = "all" | "open" | "done";
type SortMode = "created" | "priority" | "due";

type Task = {
  id: string;
  title: string;
  completed: boolean;
  priority: Priority;
  dueDate: string;
  createdAt: number;
};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const storageKey = "neoqu-to-do-tasks";

const priorities: Priority[] = ["Focus", "Standard", "Low"];

const priorityRank: Record<Priority, number> = {
  Focus: 3,
  Standard: 2,
  Low: 1,
};

const makeId = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const loadTasksFromLocalMemory = () => {
  try {
    const saved = localStorage.getItem(storageKey);

    if (!saved) return createStarterTasks();

    const parsed = JSON.parse(saved) as Task[];
    if (!Array.isArray(parsed)) return createStarterTasks();
    return parsed;
  } catch {
    return createStarterTasks();
  }
};

const saveTasksToLocalMemory = (items: Task[]) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items));
  } catch {
    // Some private browser modes can block localStorage writes.
  }
};

const today = () => new Date().toISOString().slice(0, 10);

const addDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const createStarterTasks = (): Task[] => [
  {
    id: makeId(),
    title: "Plan the next NEOQU sprint",
    completed: false,
    priority: "Focus",
    dueDate: today(),
    createdAt: Date.now() - 3000,
  },
  {
    id: makeId(),
    title: "Review client delivery checklist",
    completed: false,
    priority: "Standard",
    dueDate: addDays(1),
    createdAt: Date.now() - 2000,
  },
  {
    id: makeId(),
    title: "Archive finished weekly tasks",
    completed: true,
    priority: "Low",
    dueDate: addDays(2),
    createdAt: Date.now() - 1000,
  },
];

const formatDueDate = (value: string) => {
  if (!value) return "No date";

  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(date);
};

const getDueTone = (task: Task) => {
  if (task.completed || !task.dueDate) return "text-slate-400";

  const due = new Date(`${task.dueDate}T23:59:59`).getTime();
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;

  if (due < now) return "text-rose-300";
  if (due - now < oneDay) return "text-amber-200";
  return "text-cyan-100";
};

const priorityClasses: Record<Priority, string> = {
  Focus: "border-cyan-300/40 bg-cyan-300/15 text-cyan-100",
  Standard: "border-violet-300/40 bg-violet-300/15 text-violet-100",
  Low: "border-slate-300/30 bg-white/10 text-slate-200",
};

const cubePositions = [
  { left: "8%", top: "18%", size: 72, delay: "-1s" },
  { left: "76%", top: "13%", size: 104, delay: "-5s" },
  { left: "63%", top: "72%", size: 86, delay: "-8s" },
  { left: "19%", top: "71%", size: 52, delay: "-11s" },
];

export default function App() {
  const [tasks, setTasks] = useState<Task[]>(loadTasksFromLocalMemory);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("Focus");
  const [dueDate, setDueDate] = useState(today());
  const [filter, setFilter] = useState<Filter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("created");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    saveTasksToLocalMemory(tasks);
  }, [tasks]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const stats = useMemo(() => {
    const completed = tasks.filter((task) => task.completed).length;
    const open = tasks.length - completed;
    const focus = tasks.filter(
      (task) => !task.completed && task.priority === "Focus",
    ).length;
    const progress = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;

    return { completed, focus, open, progress, total: tasks.length };
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLowerCase();

    return tasks
      .filter((task) => {
        if (filter === "open" && task.completed) return false;
        if (filter === "done" && !task.completed) return false;
        if (!query) return true;
        return task.title.toLowerCase().includes(query);
      })
      .sort((a, b) => {
        if (sortMode === "priority") {
          return priorityRank[b.priority] - priorityRank[a.priority];
        }

        if (sortMode === "due") {
          return (a.dueDate || "9999-99-99").localeCompare(
            b.dueDate || "9999-99-99",
          );
        }

        return b.createdAt - a.createdAt;
      });
  }, [filter, search, sortMode, tasks]);

  const addTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();

    if (!trimmed) return;

    setTasks((current) => [
      {
        id: makeId(),
        title: trimmed,
        completed: false,
        priority,
        dueDate,
        createdAt: Date.now(),
      },
      ...current,
    ]);
    setTitle("");
  };

  const updateTask = (id: string, updates: Partial<Task>) => {
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, ...updates } : task)),
    );
  };

  const deleteTask = (id: string) => {
    setTasks((current) => current.filter((task) => task.id !== id));
  };

  const clearCompleted = () => {
    setTasks((current) => current.filter((task) => !task.completed));
  };

  const startEditing = (task: Task) => {
    setEditingId(task.id);
    setEditingTitle(task.title);
  };

  const finishEditing = () => {
    if (!editingId) return;

    const trimmed = editingTitle.trim();
    if (trimmed) updateTask(editingId, { title: trimmed });
    setEditingId(null);
    setEditingTitle("");
  };

  const installApp = async () => {
    if (!installPrompt) return;

    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#050916] text-white">
      <AnimatedBackground />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 py-5 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between gap-4 py-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.42em] text-cyan-200/70">
              by neoqutech
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-[0.18em] text-white sm:text-3xl">
              NEOQU TO DO
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={installApp}
              disabled={!installPrompt}
              className="hidden rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold text-white backdrop-blur transition hover:border-cyan-200/70 hover:bg-cyan-200/15 disabled:cursor-default disabled:text-white/45 disabled:hover:border-white/15 disabled:hover:bg-white/10 sm:inline-flex"
            >
              {isInstalled ? "Installed" : installPrompt ? "Install App" : "PWA Ready"}
            </button>
            <a
              href="https://neoquatech.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 shadow-[0_0_28px_rgba(103,232,249,0.35)] transition hover:-translate-y-0.5 hover:bg-white"
            >
              NeoquaTech
            </a>
          </div>
        </header>

        <section className="grid flex-1 items-center gap-8 py-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-12">
          <div className="max-w-xl">
            <p className="text-sm font-semibold uppercase tracking-[0.32em] text-violet-200/75">
              professional task control
            </p>
            <h2 className="mt-5 text-5xl font-black leading-[0.92] tracking-tight text-white sm:text-6xl lg:text-7xl">
              Organize work in a neon focus space.
            </h2>
            <p className="mt-6 max-w-lg text-base leading-7 text-slate-300 sm:text-lg">
              A fast installable PWA for daily tasks, priorities, due dates,
              search, filters, and offline access.
            </p>

            <div className="mt-8 grid max-w-lg grid-cols-3 gap-3 text-center">
              <Metric label="Open" value={stats.open} />
              <Metric label="Focus" value={stats.focus} />
              <Metric label="Done" value={`${stats.progress}%`} />
            </div>
          </div>

          <div className="rounded-[2rem] border border-white/12 bg-slate-950/58 p-4 shadow-[0_35px_120px_rgba(0,0,0,0.45)] backdrop-blur-2xl sm:p-6">
            <form onSubmit={addTask} className="space-y-4">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-300">
                  New task
                </span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Type the next action..."
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-4 text-base text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-300/70 focus:bg-white/[0.1]"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-300">
                    Priority
                  </span>
                  <select
                    value={priority}
                    onChange={(event) => setPriority(event.target.value as Priority)}
                    className="w-full rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-white outline-none transition focus:border-cyan-300/70"
                  >
                    {priorities.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-300">
                    Due date
                  </span>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-white outline-none transition focus:border-cyan-300/70"
                  />
                </label>

                <button
                  type="submit"
                  className="self-end rounded-2xl bg-white px-5 py-3 font-black text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-200"
                >
                  Add Task
                </button>
              </div>
            </form>

            <div className="my-5 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />

            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex rounded-2xl border border-white/10 bg-white/[0.06] p-1">
                {(["all", "open", "done"] as Filter[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setFilter(item)}
                    className={`rounded-xl px-4 py-2 text-sm font-bold capitalize transition ${
                      filter === item
                        ? "bg-cyan-300 text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search tasks"
                  className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-300/70"
                />
                <select
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value as SortMode)}
                  className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/70"
                >
                  <option value="created">Newest first</option>
                  <option value="priority">Priority first</option>
                  <option value="due">Due date first</option>
                </select>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {visibleTasks.length ? (
                visibleTasks.map((task) => (
                  <article
                    key={task.id}
                    className="group rounded-3xl border border-white/10 bg-white/[0.055] p-4 transition hover:border-cyan-200/40 hover:bg-white/[0.085]"
                  >
                    <div className="flex gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          updateTask(task.id, { completed: !task.completed })
                        }
                        aria-label={task.completed ? "Mark task open" : "Mark task done"}
                        className={`mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border transition ${
                          task.completed
                            ? "border-cyan-200 bg-cyan-300 text-slate-950"
                            : "border-white/25 text-transparent hover:border-cyan-200"
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          className="h-4 w-4"
                        >
                          <path d="m5 12 4 4L19 6" />
                        </svg>
                      </button>

                      <div className="min-w-0 flex-1">
                        {editingId === task.id ? (
                          <input
                            autoFocus
                            value={editingTitle}
                            onChange={(event) => setEditingTitle(event.target.value)}
                            onBlur={finishEditing}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") finishEditing();
                              if (event.key === "Escape") setEditingId(null);
                            }}
                            className="w-full rounded-xl border border-cyan-300/60 bg-slate-950 px-3 py-2 text-white outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditing(task)}
                            className={`block text-left text-base font-bold leading-6 transition ${
                              task.completed
                                ? "text-slate-500 line-through"
                                : "text-white group-hover:text-cyan-100"
                            }`}
                          >
                            {task.title}
                          </button>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                          <span
                            className={`rounded-full border px-3 py-1 ${priorityClasses[task.priority]}`}
                          >
                            {task.priority}
                          </span>
                          <span className={`px-2 py-1 ${getDueTone(task)}`}>
                            Due {formatDueDate(task.dueDate)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        className="self-start rounded-full border border-white/10 px-3 py-1.5 text-xs font-bold text-slate-400 opacity-100 transition hover:border-rose-300/60 hover:text-rose-200 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <div className="rounded-3xl border border-dashed border-white/18 px-6 py-10 text-center">
                  <p className="text-lg font-bold text-white">No tasks in view</p>
                  <p className="mt-2 text-sm text-slate-400">
                    Add a task or change your filter to bring work back into focus.
                  </p>
                </div>
              )}
            </div>

            <footer className="mt-5 flex flex-col gap-3 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {stats.completed} complete of {stats.total} total tasks
              </span>
              <button
                type="button"
                onClick={clearCompleted}
                disabled={!stats.completed}
                className="text-left font-bold text-cyan-200 transition hover:text-white disabled:cursor-default disabled:text-slate-600"
              >
                Clear completed
              </button>
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.06] px-4 py-4 backdrop-blur">
      <div className="text-2xl font-black text-white">{value}</div>
      <div className="mt-1 text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
        {label}
      </div>
    </div>
  );
}

function AnimatedBackground() {
  return (
    <div className="neo-bg" aria-hidden="true">
      <div className="neo-orb neo-orb-one" />
      <div className="neo-orb neo-orb-two" />
      <div className="neo-grid" />
      <div className="neo-scan" />
      {cubePositions.map((cube, index) => (
        <div
          key={index}
          className="neo-cube"
          style={
            {
              "--cube-left": cube.left,
              "--cube-top": cube.top,
              "--cube-size": `${cube.size}px`,
              "--cube-delay": cube.delay,
            } as CSSProperties
          }
        >
          <span className="cube-face cube-front" />
          <span className="cube-face cube-back" />
          <span className="cube-face cube-right" />
          <span className="cube-face cube-left" />
          <span className="cube-face cube-top" />
          <span className="cube-face cube-bottom" />
        </div>
      ))}
    </div>
  );
}