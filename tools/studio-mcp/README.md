# TNGO Studio MCP

A local stdio MCP server for checking TNGO media processing. Its one tool, `get_processing_health`, returns the recovery heartbeat, last completion time and counts of processing, stalled, failed and uncertain jobs.

Use it on a computer with a graphical desktop. From this directory run `npm ci` and `npx playwright install chromium`. If Chromium is already installed, you can set the MCP process environment variable `TNGO_CHROMIUM_PATH` to its executable in place of the browser install step. Configure your MCP client to launch the following command, replacing the path with your checkout’s absolute path.

```sh
node /absolute/path/to/tngo-tv/tools/studio-mcp/index.mjs
```

Call the tool once to open a dedicated Chromium window. Sign in to Studio there, using the normal owner flow, then call the tool again. The server reads the same protected endpoint as the Studio processing page. Studio checks the Clerk identity and active owner membership on each request. Closing the browser or stopping the server discards its temporary browser session. An open browser from a different app has a separate session.

Run `npm test` in this directory for the MCP discovery and invocation checks.
