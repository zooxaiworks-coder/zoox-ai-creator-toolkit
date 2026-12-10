# Security reporting

Please report suspected security issues privately to the repository maintainer through the contact on the repository owner profile. Do not post credentials, private files or identifying data. Include the version, operating system, expected behavior and a minimal synthetic case. Public feature requests and ordinary bugs can use issues.

The toolkit is an offline document compiler, not a sandbox. Run it in a directory you control, not one another user or process can modify concurrently. Do not point it to production or private asset trees. It rejects existing outputs and symlinks/reparse points during checks; it does not try to defend against a concurrent filesystem replacement after a check. JSON is data, never executable code. Exports do not copy media. Review prompt text before pasting it into an external service.
