import { io } from "socket.io-client";

// Same origin; the Vite dev server proxies /socket.io to the API.
export const socket = io({ path: "/socket.io", withCredentials: true, autoConnect: true });
