import { createServer } from "vite";

// Owning the server in this process avoids leaving an npm/cmd/Vite process
// tree behind on Windows. Never reuse a live developer or production session.
export default async function startDemo() {
  const server = await createServer({
    mode: "demo",
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
  });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") throw new Error("Demo server is unavailable");
    process.env.VAULTRA_TEST_ORIGIN = "http://127.0.0.1:" + address.port;
    return async () => {
      delete process.env.VAULTRA_TEST_ORIGIN;
      await server.close();
    };
  } catch (error) {
    await server.close();
    throw error;
  }
}
