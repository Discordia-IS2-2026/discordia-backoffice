import axios from "axios";

const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL ?? "http://localhost:3000";

export const apiClient = axios.create({ baseURL: GATEWAY_URL });
let refreshingSession: Promise<string> | null = null;

async function refreshAccessToken(
  failedToken: string | undefined,
): Promise<string> {
  const refresh = async () => {
    const currentToken = localStorage.getItem("access_token");
    if (currentToken && failedToken !== `Bearer ${currentToken}`)
      return currentToken;
    const { data } = await axios.post(`${GATEWAY_URL}/auth/refresh`, {
      refresh_token: localStorage.getItem("refresh_token"),
    });
    localStorage.setItem("access_token", data.access_token);
    localStorage.setItem("refresh_token", data.refresh_token);
    return data.access_token as string;
  };
  // Las pestañas comparten un refresh token de un solo uso.
  return navigator.locks
    ? navigator.locks.request("discordia.staff.session", refresh)
    : refresh();
}

apiClient.interceptors.request.use((request) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    request.headers.Authorization = `Bearer ${token}`;
  }
  return request;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.startsWith("/auth/")
    ) {
      original._retry = true;
      try {
        refreshingSession ??= refreshAccessToken(
          original.headers?.Authorization,
        ).finally(() => {
          refreshingSession = null;
        });
        const token = await refreshingSession;
        original.headers.Authorization = `Bearer ${token}`;
        return apiClient(original);
      } catch {
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
        localStorage.removeItem("user");
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  },
);
