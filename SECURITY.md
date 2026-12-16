# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private advisory form:
<https://github.com/Yousef-Dev921/nameforge/security/advisories/new>. Include steps to reproduce and the version (shown in
`package.json`). You will get an answer within a few days.

## Scope

- The web app (XSS, storage leaks, CSP bypass, malicious backup files, malicious font files).
- The bridge (`bridge/`): authentication, origin checks, the LAN-only host guard, path/command injection through printer names,
  file names or the slicer command.
- The CLI parsing of untrusted input.

## Design notes

- The app makes no network requests; CSP allows `connect-src` only to `127.0.0.1`/`localhost` for the optional bridge.
- The bridge listens on localhost, requires a token, refuses unknown web origins and public IP printer hosts, and runs the slicer
  without a shell. Printer API keys and access codes are stored in `~/.nameforge/bridge.json` (mode 0600), unencrypted.
- The customer-mode PIN is a convenience for a shared screen, not a security boundary.

Supported: the latest release only.
