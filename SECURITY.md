# Security reporting

Please report suspected security issues privately to the repository maintainer through the contact on the repository owner profile. Do not post credentials, private files or identifying data. Include the version, operating system, expected behavior and a minimal synthetic case. Public feature requests and ordinary bugs can use issues.

The toolkit is an offline document compiler, not a sandbox. Run it in a directory you control, not one another user or process can modify concurrently. Do not point it to production or private asset trees. It rejects existing outputs and symlinks/reparse points during checks; it does not try to defend against a concurrent filesystem replacement after a check. JSON is data, never executable code. Exports do not copy media. Review prompt text before pasting it into an external service.

## Studio trust boundaries

- Local, user-selected JSON/asset files only. The editor does not open arbitrary files, write over an existing source file, auto-save, or fetch remote text or media. It does not import archives.
- Content Security Policy denies network connections and remote sources. The build hashes its three bundled scripts; arbitrary inline scripts are not allowed. Presentation styles are inline; the embedded font is the only bundled external-origin asset and is delivered as bytes inside the HTML. Project text is handled as data and placed in text nodes.
- A production ZIP contains nine fixed names, never input filenames, symlinks or asset bytes. The manifest records filename, role, size and SHA-256 only. Share a pack only after checking its authored text and filenames for confidential details.
- Aggregate browser caps bound large imports, prompt expansion, asset fingerprinting and ZIP construction. Simultaneous exports are suppressed and stale output is canceled when source state changes.
- Scope is a static/offline creator tool, not a malicious-file sandbox, third-party service audit, filesystem race defense, or certification. Keep Chrome/Firefox and Python up to date.
