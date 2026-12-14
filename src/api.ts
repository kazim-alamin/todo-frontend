export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface AuthSession {
  accessToken: string;
  user: User;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  is_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskInput {
  title: string;
  description: string | null;
  is_completed: boolean;
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(
    message: string,
    status: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const apiUrl = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
  /\/$/,
  "",
);

const request = async <T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<T> => {
  const headers = new Headers(init.headers);

  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload: unknown = await response.json();

  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : "The request failed";

    throw new ApiError(message, response.status);
  }

  return payload as T;
};

export const authApi = {
  register: (input: { name: string; email: string; password: string }) =>
    request<AuthSession>("/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  login: (input: { email: string; password: string }) =>
    request<AuthSession>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  refresh: () =>
    request<AuthSession>("/auth/refresh", {
      method: "POST",
    }),

  logout: () =>
    request<void>("/auth/logout", {
      method: "POST",
    }),
};

export const taskApi = {
  list: async (accessToken: string) => {
    const response = await request<{ tasks: Task[] }>(
      "/tasks",
      { method: "GET" },
      accessToken,
    );
    return response.tasks;
  },

  create: async (
    accessToken: string,
    input: Pick<TaskInput, "title" | "description">,
  ) => {
    const response = await request<{ task: Task }>(
      "/tasks",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
      accessToken,
    );
    return response.task;
  },

  update: async (accessToken: string, taskId: string, input: TaskInput) => {
    const response = await request<{ task: Task }>(
      `/tasks/${encodeURIComponent(taskId)}`,
      {
        method: "PUT",
        body: JSON.stringify(input),
      },
      accessToken,
    );
    return response.task;
  },

  delete: (accessToken: string, taskId: string) =>
    request<void>(
      `/tasks/${encodeURIComponent(taskId)}`,
      { method: "DELETE" },
      accessToken,
    ),
};
