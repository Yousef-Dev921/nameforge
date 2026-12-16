# NameForge Bridge

A browser cannot reliably talk to printers: pages served over HTTPS may not call `http://` devices, printers rarely send CORS
headers, and Bambu printers need raw TLS sockets. The bridge is a small Node program that runs **on your computer**, accepts
requests from the NameForge page, and forwards files to printers on your **local network**.

```bash
npm run build && npm run bridge        # = node bin/nameforge-bridge.mjs --serve-app
# NameForge Bridge 1.0.0 listening on http://127.0.0.1:8765
# Pairing token: ...   App: http://127.0.0.1:8765/#bridge=<token>
```

Open the printed `App:` link: the app is served by the bridge itself (same origin) and pairs automatically. This is the most
reliable way and the one the project tests.

You can also use the hosted app: go to **Printers** and paste the token, and start the bridge with
`node bin/nameforge-bridge.mjs --allow-origin https://yousef-dev921.github.io`. Recent Chromium versions ask permission before a
public web page may reach devices on your own computer or network; allow it. Tested: with Chromium 159 (headless) the hosted
page connected and paired with the bridge once that permission gate was disabled; headless mode cannot show the prompt, so the
prompt itself has not been seen. Safari and Firefox have not been tested (use the bridge-served link there).

## Security

- Listens on `127.0.0.1` only (override with `--host`, which warns you).
- Every API call needs the pairing token (`Authorization: Bearer …`); only `/api/health` is public.
- Cross-origin calls are refused unless the origin is localhost, `file://` or listed with `--allow-origin`.
- Printer hosts must be local-network addresses (RFC 1918, loopback, link-local, `*.local`, bare hostnames). Public IPs and URL
  syntax are rejected, so the bridge cannot be used to reach the internet.
- Config lives in `~/.nameforge/bridge.json` (mode 0600), including printer API keys and access codes in plain text.
  Protect that folder like any credentials file.
- The slicer command is executed without a shell; `{input}` and `{output}` are substituted as separate arguments.

## Printers

| Type                 | How a file is sent                                       | Status                                                               |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------- |
| Klipper (Moonraker)  | `POST /server/files/upload` with `print=true/false`      | tested with a mock server                                            |
| OctoPrint            | `POST /api/files/local` with `X-Api-Key`                 | tested with a mock server                                            |
| PrusaLink            | `PUT /api/v1/files/usb/<name>` with `Print-After-Upload` | tested with a mock server                                            |
| Bambu Lab (LAN mode) | FTPS upload to port 990, MQTT `project_file` to start    | **experimental, untested on hardware**; needs `npm i basic-ftp mqtt` |

None of these has been run against a real printer by the project. Try with **Start printing right away** off first.

Printers print **G-code**, not models. When you send an STL or 3MF the bridge needs a slicer command, e.g.

```
prusa-slicer --export-gcode --load /path/to/config.ini --output {output} {input}
```

Set it in **Printers → Slicing**. Without one the bridge refuses geometry for G-code printers instead of uploading something the
printer cannot use. Starting a print always requires ticking "the build plate is clear" in the dialog.

## API

| Method & path                              | Purpose                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `GET /api/health`                          | public; `{name, version}`                                               |
| `GET/POST /api/printers`                   | list / add (`{name, type, host, port?, apiKey?, accessCode?, serial?}`) |
| `DELETE /api/printers/:id`                 | remove                                                                  |
| `POST /api/printers/:id/test`              | reachability check                                                      |
| `GET /api/discover`                        | listen for Bambu broadcasts for a few seconds                           |
| `GET/PUT /api/slicer`                      | `{enabled, command}`                                                    |
| `POST /api/send?printer=&name=&print=0\|1` | body = file bytes; slices first if needed                               |
