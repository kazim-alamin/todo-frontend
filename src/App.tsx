import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSession, Task } from "./api";
import { ApiError, authApi, taskApi } from "./api";
import "./App.css";

type AuthMode = "login" | "register";
type TaskFilter = "all" | "active" | "completed";

const todayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "short",
  day: "numeric",
}).format(new Date());

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";

function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadedForAccessToken, setLoadedForAccessToken] = useState<
    string | null
  >(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const tasksBusy = Boolean(
    session && loadedForAccessToken !== session.accessToken,
  );

  useEffect(() => {
    let active = true;

    authApi
      .refresh()
      .then((refreshedSession) => {
        if (active) setSession(refreshedSession);
      })
      .catch((refreshError: unknown) => {
        if (
          active &&
          !(refreshError instanceof ApiError && refreshError.status === 401)
        ) {
          setError(errorMessage(refreshError));
        }
      })
      .finally(() => {
        if (active) setIsCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const withAccessToken = useCallback(
    async <T,>(operation: (accessToken: string) => Promise<T>): Promise<T> => {
      if (!session) throw new Error("Please sign in again.");

      try {
        return await operation(session.accessToken);
      } catch (requestError) {
        if (
          !(requestError instanceof ApiError) ||
          requestError.status !== 401
        ) {
          throw requestError;
        }

        try {
          const refreshedSession = await authApi.refresh();
          setSession(refreshedSession);
          return operation(refreshedSession.accessToken);
        } catch (refreshError) {
          if (refreshError instanceof ApiError && refreshError.status === 401) {
            setSession(null);
            setAuthMode("login");
            setTasks([]);
            setLoadedForAccessToken(null);
          }
          throw refreshError;
        }
      }
    },
    [session],
  );

  useEffect(() => {
    if (!session) return;

    let active = true;

    const loadTasks = async () => {
      try {
        const loadedTasks = await withAccessToken(taskApi.list);
        if (active) {
          setTasks(loadedTasks);
          setLoadedForAccessToken(session.accessToken);
        }
      } catch (loadError: unknown) {
        if (active) {
          setLoadedForAccessToken(session.accessToken);
          setError(errorMessage(loadError));
        }
      }
    };

    void loadTasks();

    return () => {
      active = false;
    };
  }, [session, withAccessToken]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) => {
        if (filter === "active") return !task.is_completed;
        if (filter === "completed") return task.is_completed;
        return true;
      }),
    [filter, tasks],
  );

  const completedCount = tasks.filter((task) => task.is_completed).length;
  const activeCount = tasks.length - completedCount;

  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setError(null);
    setNotice(null);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    try {
      const nextSession =
        authMode === "register"
          ? await authApi.register({
              name: String(formData.get("name") ?? "").trim(),
              email,
              password,
            })
          : await authApi.login({ email, password });

      setSession(nextSession);
      setTasks([]);
      setLoadedForAccessToken(null);
      setNotice(
        authMode === "register"
          ? "Your account is ready. Welcome!"
          : `Welcome back, ${nextSession.user.name}.`,
      );
    } catch (authError: unknown) {
      setError(errorMessage(authError));
    } finally {
      setAuthBusy(false);
    }
  };

  const submitTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    try {
      const task = await withAccessToken((accessToken) =>
        taskApi.create(accessToken, {
          title: newTitle.trim(),
          description: newDescription.trim() || null,
        }),
      );

      setTasks((currentTasks) => [task, ...currentTasks]);
      setNewTitle("");
      setNewDescription("");
      setNotice("Task added.");
    } catch (taskError: unknown) {
      setError(errorMessage(taskError));
    }
  };

  const toggleTask = async (task: Task) => {
    setBusyTaskId(task.id);
    setError(null);

    try {
      const updatedTask = await withAccessToken((accessToken) =>
        taskApi.update(accessToken, task.id, {
          title: task.title,
          description: task.description,
          is_completed: !task.is_completed,
        }),
      );

      setTasks((currentTasks) =>
        currentTasks.map((current) =>
          current.id === task.id ? updatedTask : current,
        ),
      );
    } catch (taskError: unknown) {
      setError(errorMessage(taskError));
    } finally {
      setBusyTaskId(null);
    }
  };

  const saveEdit = async (task: Task) => {
    setBusyTaskId(task.id);
    setError(null);

    try {
      const updatedTask = await withAccessToken((accessToken) =>
        taskApi.update(accessToken, task.id, {
          title: editTitle.trim(),
          description: editDescription.trim() || null,
          is_completed: task.is_completed,
        }),
      );

      setTasks((currentTasks) =>
        currentTasks.map((current) =>
          current.id === task.id ? updatedTask : current,
        ),
      );
      setEditingTaskId(null);
      setNotice("Task updated.");
    } catch (taskError: unknown) {
      setError(errorMessage(taskError));
    } finally {
      setBusyTaskId(null);
    }
  };

  const deleteTask = async (task: Task) => {
    setBusyTaskId(task.id);
    setError(null);

    try {
      await withAccessToken((accessToken) =>
        taskApi.delete(accessToken, task.id),
      );
      setTasks((currentTasks) =>
        currentTasks.filter((current) => current.id !== task.id),
      );
      setNotice("Task deleted.");
    } catch (taskError: unknown) {
      setError(errorMessage(taskError));
    } finally {
      setBusyTaskId(null);
    }
  };

  const logout = async () => {
    setError(null);

    try {
      await authApi.logout();
      setSession(null);
      setAuthMode("login");
      setTasks([]);
      setLoadedForAccessToken(null);
      setNotice("You have been signed out.");
    } catch (logoutError: unknown) {
      setError(errorMessage(logoutError));
    }
  };

  if (isCheckingSession) {
    return (
      <main className="page-shell centered">
        <div className="loading-card" role="status">
          <span className="brand-mark">✓</span>
          <p>Getting your workspace ready…</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="page-shell auth-layout">
        <section className="welcome-panel">
          <div className="brand">
            <span className="brand-mark">✓</span>
            <span>myDayMark</span>
          </div>
          <div className="welcome-copy">
            <p className="eyebrow">A little more focus, every day</p>
            <h1>Make room for what matters.</h1>
            <p>
              Keep your tasks clear, your progress visible, and your day moving
              forward.
            </p>
          </div>
          <div className="welcome-note">
            <span aria-hidden="true">✦</span>
            <span>Small steps add up.</span>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-card">
            <div className="mobile-brand brand">
              <span className="brand-mark">✓</span>
              <span>myDayMark</span>
            </div>
            <p className="eyebrow">
              {authMode === "register" ? "A fresh start" : "Welcome back"}
            </p>
            <h2>
              {authMode === "register" ? "Create your account" : "Sign in"}
            </h2>
            <p className="muted">
              {authMode === "register"
                ? "Your next clear day starts here."
                : "Pick up right where you left off."}
            </p>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            {notice && (
              <div className="alert alert-success" role="status">
                {notice}
              </div>
            )}

            <form className="form-stack" onSubmit={submitAuth}>
              {authMode === "register" && (
                <label className="field">
                  <span>Your name</span>
                  <input
                    autoComplete="name"
                    maxLength={100}
                    name="name"
                    placeholder="Alex Morgan"
                    required
                  />
                </label>
              )}
              <label className="field">
                <span>Email address</span>
                <input
                  autoComplete="email"
                  name="email"
                  placeholder="you@example.com"
                  required
                  type="email"
                />
              </label>
              <label className="field">
                <span>Password</span>
                <input
                  autoComplete={
                    authMode === "register"
                      ? "new-password"
                      : "current-password"
                  }
                  minLength={authMode === "register" ? 12 : 1}
                  name="password"
                  placeholder={
                    authMode === "register"
                      ? "At least 12 characters"
                      : "Your password"
                  }
                  required
                  type="password"
                />
                {authMode === "register" && (
                  <span className="field-hint">
                    Use a unique passphrase of at least 12 characters.
                  </span>
                )}
              </label>
              <button
                className="button button-primary full-width"
                disabled={authBusy}
              >
                {authBusy
                  ? "Please wait…"
                  : authMode === "register"
                    ? "Create account"
                    : "Sign in"}
              </button>
            </form>

            <p className="auth-switch">
              {authMode === "register"
                ? "Already have an account?"
                : "New to myDayMark?"}{" "}
              <button
                className="text-button"
                onClick={() => {
                  setAuthMode(authMode === "register" ? "login" : "register");
                  setError(null);
                  setNotice(null);
                }}
                type="button"
              >
                {authMode === "register" ? "Sign in" : "Create an account"}
              </button>
            </p>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a aria-label="myDayMark home" className="brand" href="/">
          <span className="brand-mark">✓</span>
          <span>myDayMark</span>
        </a>
        <div className="user-menu">
          <div className="user-avatar" aria-hidden="true">
            {session.user.name.charAt(0).toUpperCase()}
          </div>
          <div className="user-details">
            <strong>{session.user.name}</strong>
            <span>{session.user.email}</span>
          </div>
          <button className="button button-quiet" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <section className="dashboard">
        <div className="dashboard-heading">
          <div>
            <p className="eyebrow">YOUR SPACE</p>
            <h1>Today, made simpler.</h1>
            <p className="muted">One thing at a time. You’ve got this.</p>
          </div>
          <div className="date-chip">
            <span className="date-dot" />
            {todayLabel}
          </div>
        </div>

        <div className="summary-grid">
          <article className="summary-card summary-main">
            <span className="summary-label">Still to do</span>
            <strong>{activeCount.toString().padStart(2, "0")}</strong>
            <span className="summary-foot">tasks on your list</span>
            <span aria-hidden="true" className="summary-decoration">
              ✳
            </span>
          </article>
          <article className="summary-card">
            <span className="summary-label">Completed</span>
            <strong>{completedCount.toString().padStart(2, "0")}</strong>
            <span className="summary-foot">small wins today</span>
          </article>
          <article className="summary-card summary-message">
            <span className="summary-label">A gentle reminder</span>
            <p>Progress is a collection of little things done well.</p>
            <span className="summary-foot">Keep going at your pace.</span>
          </article>
        </div>

        {error && (
          <div className="alert alert-error dashboard-alert" role="alert">
            {error}
            <button aria-label="Dismiss error" onClick={() => setError(null)}>
              ×
            </button>
          </div>
        )}
        {notice && (
          <div className="alert alert-success dashboard-alert" role="status">
            {notice}
            <button
              aria-label="Dismiss message"
              onClick={() => setNotice(null)}
            >
              ×
            </button>
          </div>
        )}

        <section aria-labelledby="tasks-heading" className="tasks-panel">
          <div className="tasks-header">
            <div>
              <p className="eyebrow">YOUR LIST</p>
              <h2 id="tasks-heading">Tasks</h2>
            </div>
            <div aria-label="Filter tasks" className="filter-tabs">
              {(["all", "active", "completed"] as const).map((option) => (
                <button
                  aria-pressed={filter === option}
                  className={
                    filter === option ? "filter-tab selected" : "filter-tab"
                  }
                  key={option}
                  onClick={() => setFilter(option)}
                >
                  {option === "all"
                    ? "Everything"
                    : option === "active"
                      ? "To do"
                      : "Done"}
                </button>
              ))}
            </div>
          </div>

          <form className="task-composer" onSubmit={submitTask}>
            <div className="composer-fields">
              <input
                aria-label="Task title"
                maxLength={255}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder="What would you like to get done?"
                required
                value={newTitle}
              />
              <input
                aria-label="Task description (optional)"
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder="Add a note (optional)"
                value={newDescription}
              />
            </div>
            <button
              className="button button-primary add-button"
              disabled={!newTitle.trim()}
              type="submit"
            >
              <span aria-hidden="true">+</span> Add task
            </button>
          </form>

          {tasksBusy ? (
            <div className="list-state" role="status">
              Loading your tasks…
            </div>
          ) : visibleTasks.length === 0 ? (
            <div className="empty-state">
              <span aria-hidden="true" className="empty-icon">
                ✦
              </span>
              <h3>
                {filter === "completed"
                  ? "Nothing completed yet"
                  : filter === "active"
                    ? "You’re all caught up"
                    : "A clear page"}
              </h3>
              <p>
                {filter === "active"
                  ? "Enjoy the breathing room, or add another task."
                  : "Add a task above and make your next step count."}
              </p>
            </div>
          ) : (
            <ul className="task-list">
              {visibleTasks.map((task) => (
                <li
                  className={
                    task.is_completed ? "task-row is-complete" : "task-row"
                  }
                  key={task.id}
                >
                  <button
                    aria-label={
                      task.is_completed
                        ? `Mark ${task.title} as not done`
                        : `Complete ${task.title}`
                    }
                    className="task-check"
                    disabled={busyTaskId === task.id}
                    onClick={() => void toggleTask(task)}
                    type="button"
                  >
                    {task.is_completed ? "✓" : ""}
                  </button>

                  {editingTaskId === task.id ? (
                    <div className="task-edit-form">
                      <input
                        aria-label="Edit task title"
                        autoFocus
                        maxLength={255}
                        onChange={(event) => setEditTitle(event.target.value)}
                        value={editTitle}
                      />
                      <input
                        aria-label="Edit task description"
                        onChange={(event) =>
                          setEditDescription(event.target.value)
                        }
                        placeholder="Optional note"
                        value={editDescription}
                      />
                      <div className="task-actions">
                        <button
                          className="text-button"
                          disabled={!editTitle.trim() || busyTaskId === task.id}
                          onClick={() => void saveEdit(task)}
                          type="button"
                        >
                          Save
                        </button>
                        <button
                          className="text-button muted-button"
                          onClick={() => setEditingTaskId(null)}
                          type="button"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="task-copy">
                      <span className="task-title">{task.title}</span>
                      {task.description && (
                        <span className="task-description">
                          {task.description}
                        </span>
                      )}
                    </div>
                  )}

                  {editingTaskId !== task.id && (
                    <div className="task-actions">
                      <button
                        aria-label={`Edit ${task.title}`}
                        className="icon-button"
                        disabled={busyTaskId === task.id}
                        onClick={() => {
                          setEditingTaskId(task.id);
                          setEditTitle(task.title);
                          setEditDescription(task.description ?? "");
                        }}
                        type="button"
                      >
                        Edit
                      </button>
                      <button
                        aria-label={`Delete ${task.title}`}
                        className="icon-button danger-action"
                        disabled={busyTaskId === task.id}
                        onClick={() => void deleteTask(task)}
                        type="button"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <footer className="tasks-footer">
            <span>
              {tasks.length} {tasks.length === 1 ? "task" : "tasks"} total
            </span>
            <span>
              {completedCount} of {tasks.length} completed
            </span>
          </footer>
        </section>
      </section>
      <footer className="app-footer">
        Made for your day, one small step at a time.
      </footer>
    </main>
  );
}

export default App;
