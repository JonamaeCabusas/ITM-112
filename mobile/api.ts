import { File } from "expo-file-system";
import { Platform } from "react-native";
import Constants from "expo-constants";
import type { ImagePickerAsset } from "expo-image-picker";

export type User = {
  id: number;
  name: string;
  username: string | null;
  email: string;
  role: "admin" | "standard";
  has_security_question: boolean;
};

export const securityQuestions = [
  { value: "crush_name", label: "What is the first name of your crush?" },
  { value: "crush_location", label: "Where does your crush live?" },
  { value: "crush_age", label: "What is the age of your crush?" },
] as const;

export type SecurityQuestion = (typeof securityQuestions)[number]["value"];

export type Course = {
  id: number;
  title: string;
};

export type Student = {
  id: number;
  name: string;
  courses: Course[];
  contacts?: Contact[];
  created_at: string;
};

export type Contact = {
  id: number;
  name: string;
  phone: { id: number; phone_number: string } | null;
};

export type AdminAccount = User & {
  is_active: boolean;
  contacts: Contact[];
  student: Student | null;
};

export type PostAuthor = Pick<User, "id" | "name" | "username" | "role">;

export type Comment = {
  id: number;
  body: string;
  created_at: string;
};

export type Post = {
  id: number;
  title: string;
  body: string;
  author: PostAuthor | null;
  comments: Comment[];
  attachment_url: string | null;
  created_at: string;
};

type ResourceCollection<T> = {
  data: T[];
};

export type AuthResponse = {
  data: User;
  token: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const configuredApiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "") || undefined;
const browserUsesExpoDevServer =
  Platform.OS === "web" &&
  typeof window !== "undefined" &&
  ["8081", "19006"].includes(window.location.port);
const expoHost = Constants.expoConfig?.hostUri
  ?.replace(/^[a-z][a-z\d+.-]*:\/\//i, "")
  .split("/")[0]
  .replace(/:\d+$/, "");
const isIPv4Address = (host: string | undefined) =>
  Boolean(host && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host));
// Expo Go shares the computer's LAN host; Laravel uses port 8000 on that same computer.
const detectedNativeApiBaseUrl =
  Platform.OS !== "web" && isIPv4Address(expoHost)
    ? `http://${expoHost}:8000/api/v1`
    : undefined;
const expoWebHost =
  Platform.OS === "web" && typeof window !== "undefined"
    ? window.location.hostname
    : undefined;
const detectedExpoWebApiBaseUrl =
  browserUsesExpoDevServer &&
  (isIPv4Address(expoWebHost) || expoWebHost === "localhost")
    ? `http://${expoWebHost}:8000/api/v1`
    : undefined;
const apiBaseUrl =
  Platform.OS === "web" && typeof window !== "undefined" && !browserUsesExpoDevServer
    ? `${window.location.origin}/api/v1`
    : Platform.OS === "web"
      ? detectedExpoWebApiBaseUrl ?? configuredApiBaseUrl
      : detectedNativeApiBaseUrl ?? configuredApiBaseUrl;
const apiBaseUrlMissingMessage =
  "Could not detect the Laravel API address. Start Expo in LAN mode or set EXPO_PUBLIC_API_URL in mobile/.env.";

export const backgroundImageUrl = apiBaseUrl
  ? apiBaseUrl.replace(/\/api\/v1\/?$/, "/bg.jpg")
  : undefined;

async function request<T>(
  path: string,
  options: { token?: string; method?: string; body?: object } = {},
): Promise<T> {
  if (!apiBaseUrl) {
    throw new Error(apiBaseUrlMissingMessage);
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.body) {
    headers["Content-Type"] = "application/json";
  }
  // Private API routes use this token to check which user is making the request.
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const rawBody = await response.text();
  const payload: unknown = rawBody ? JSON.parse(rawBody) : {};

  if (!response.ok) {
    // Show Laravel's field-level messages instead of a generic "request failed" message.
    let message =
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : `Request failed (${response.status}).`;

    if (
      typeof payload === "object" &&
      payload !== null &&
      "errors" in payload &&
      typeof payload.errors === "object" &&
      payload.errors !== null
    ) {
      const validationMessages = Object.values(payload.errors)
        .flatMap((value) => (Array.isArray(value) ? value : []))
        .filter((value): value is string => typeof value === "string");
      if (validationMessages.length > 0) {
        message = validationMessages.join("\n");
      }
    }

    throw new ApiError(message, response.status);
  }

  return payload as T;
}

async function requestMultipart<T>(
  path: string,
  token: string,
  body: FormData,
): Promise<T> {
  if (!apiBaseUrl) {
    throw new Error(apiBaseUrlMissingMessage);
  }

  // Do not set Content-Type here; fetch adds the boundary needed to send FormData correctly.
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    body,
  });
  const rawBody = await response.text();
  const payload: unknown = rawBody ? JSON.parse(rawBody) : {};

  if (!response.ok) {
    let message =
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : `Request failed (${response.status}).`;

    if (
      typeof payload === "object" &&
      payload !== null &&
      "errors" in payload &&
      typeof payload.errors === "object" &&
      payload.errors !== null
    ) {
      const validationMessages = Object.values(payload.errors)
        .flatMap((value) => (Array.isArray(value) ? value : []))
        .filter((value): value is string => typeof value === "string");
      if (validationMessages.length > 0) {
        message = validationMessages.join("\n");
      }
    }

    throw new ApiError(message, response.status);
  }

  return payload as T;
}

function postFormData(
  title: string,
  body: string,
  attachment?: ImagePickerAsset | null,
): FormData {
  const formData = new FormData();
  formData.append("title", title);
  formData.append("body", body);

  if (attachment) {
    if (Platform.OS === "web") {
      if (!attachment.file) {
        throw new Error("The selected image could not be read. Please choose it again.");
      }

      formData.append("attachment", attachment.file);
    } else {
      // Expo SDK 58's fetch needs a Blob-compatible file, not React Native's legacy URI part.
      formData.append("attachment", new File(attachment.uri));
    }
  }

  return formData;
}

export const api = {
  login: (username: string, password: string) =>
    request<AuthResponse>("/login", {
      method: "POST",
      body: { username, password },
    }),

  register: (details: {
    name: string;
    username: string;
    email: string;
    phone_number: string;
    course_ids: number[];
    security_question: SecurityQuestion;
    security_answer: string;
    password: string;
    password_confirmation: string;
  }) =>
    request<AuthResponse>("/register", {
      method: "POST",
      body: details,
    }),

  resetPassword: (
    username: string,
    security_question: SecurityQuestion,
    security_answer: string,
    password: string,
    password_confirmation: string,
  ) =>
    request<{ message: string }>("/reset-password", {
      method: "POST",
      body: {
        username,
        security_question,
        security_answer,
        password,
        password_confirmation,
      },
    }),

  currentUser: (token: string) => request<{ data: User }>("/user", { token }),

  setRecoveryQuestion: (
    token: string,
    security_question: SecurityQuestion,
    security_answer: string,
  ) =>
    request<{ data: User }>("/user/recovery-question", {
      token,
      method: "PUT",
      body: { security_question, security_answer },
    }),

  logout: (token: string) =>
    request<{ message: string }>("/logout", { token, method: "POST" }),

  students: (token: string) =>
    request<ResourceCollection<Student>>("/students", { token }),

  registrationCourses: () =>
    request<ResourceCollection<Course>>("/courses"),

  courses: (token: string) =>
    request<ResourceCollection<Course>>("/courses", { token }),

  users: (token: string) =>
    request<ResourceCollection<AdminAccount>>("/users", { token }),

  updateUser: (
    token: string,
    userId: number,
    details: {
      name?: string;
      username?: string;
      email?: string;
      contacts?: { id: number; phone_number: string }[];
      contact_phone_number?: string;
      course_ids?: number[];
      is_active?: boolean;
    },
  ) =>
    request<{ data: AdminAccount }>(`/users/${userId}`, {
      token,
      method: "PATCH",
      body: details,
    }),

  deactivateUser: (token: string, userId: number) =>
    request<null>(`/users/${userId}`, { token, method: "DELETE" }),

  posts: (token: string, search = "") =>
    request<ResourceCollection<Post>>(
      `/posts${search ? `?search=${encodeURIComponent(search)}` : ""}`,
      { token },
    ),

  createPost: (
    token: string,
    title: string,
    body: string,
    attachment?: ImagePickerAsset | null,
  ) => requestMultipart<{ data: Post }>("/posts", token, postFormData(title, body, attachment)),

  updatePost: (
    token: string,
    postId: number,
    title: string,
    body: string,
    attachment?: ImagePickerAsset | null,
  ) => {
    const formData = postFormData(title, body, attachment);
    formData.append("_method", "PATCH");

    return requestMultipart<{ data: Post }>(`/posts/${postId}`, token, formData);
  },

  deletePost: (token: string, postId: number) =>
    request<null>(`/posts/${postId}`, { token, method: "DELETE" }),

  createComment: (token: string, postId: number, body: string) =>
    request<{ data: Comment }>(`/posts/${postId}/comments`, {
      token,
      method: "POST",
      body: { body },
    }),
};

