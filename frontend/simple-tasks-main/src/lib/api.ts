import type { Task } from "@/types/task";

import { getAccessToken } from "@/lib/auth";

type TaskDto = {
  id: string;
  title: string;
  description: string | null;
  created_at?: string;
};

type ApiErrorDto = {
  detail?: string;
};

type OtpVerifyResponseDto = {
  session: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    expires_at?: number | null;
    token_type: string;
  };
  user: {
    id: string;
    email?: string | null;
  };
};

// Frontend should ONLY call the backend API.
// In development, Vite proxies /tasks and /health to FastAPI (see vite.config.ts).
// In production, serve the frontend and backend under the same origin, or set VITE_API_BASE_URL.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";

function authHeader(): Record<string, string> {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as ApiErrorDto;
    return data.detail ?? `${res.status} ${res.statusText}`;
  } catch {
    return `${res.status} ${res.statusText}`;
  }
}

function toTask(dto: TaskDto): Task {
  return {
    id: dto.id,
    title: dto.title,
    description: dto.description ?? "",
  };
}

export async function getTasks(): Promise<Task[]> {
  const res = await fetch(`${API_BASE_URL}/tasks`, {
    method: "GET",
    headers: { Accept: "application/json", ...authHeader() },
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }

  const data = (await res.json()) as TaskDto[];
  return data.map(toTask);
}

export async function createTask(input: { title: string; description: string }): Promise<Task> {
  const res = await fetch(`${API_BASE_URL}/tasks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...authHeader(),
    },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }

  const data = (await res.json()) as TaskDto;
  return toTask(data);
}

export async function updateTask(
  id: string,
  input: { title: string; description: string }
): Promise<Task> {
  const res = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...authHeader(),
    },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }

  const data = (await res.json()) as TaskDto;
  return toTask(data);
}

export async function deleteTask(id: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Accept: "application/json", ...authHeader() },
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }
}

export async function sendEmailOtp(email: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/auth/otp/send`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email }),
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }
}

export async function verifyEmailOtp(email: string, token: string): Promise<OtpVerifyResponseDto> {
  const res = await fetch(`${API_BASE_URL}/auth/otp/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email, token, type: "email" }),
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }

  return (await res.json()) as OtpVerifyResponseDto;
}

export async function exchangeAuthCode(code: string): Promise<OtpVerifyResponseDto> {
  const res = await fetch(`${API_BASE_URL}/auth/exchange`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ code }),
  });

  if (!res.ok) {
    throw new Error(await readErrorDetail(res));
  }

  return (await res.json()) as OtpVerifyResponseDto;
}
