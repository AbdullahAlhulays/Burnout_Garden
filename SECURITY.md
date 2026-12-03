# Security

Keep all Gemini and Redis credentials in server-side hosting configuration. Never use `VITE_` variables for credentials or commit a populated `.env` file. `.env.example` contains names and empty values only.

The app has no account system or server-side journal. Browser storage is not encrypted or an access-control boundary; anyone with access to that browser profile may be able to read it. JSON exports contain personal journal data and should be handled accordingly.

Optional AI must remain disabled until its shared rate/budget limiter is configured. Review `docs/ARCHITECTURE.md` for request limits, IP trust assumptions, provider timeouts and failure behavior. A passed secret/dependency scan is not a guarantee that every security issue has been found.

Use GitHub private vulnerability reporting when available. Do not put credentials, journal exports or personal responses in public issues. If a private reporting channel is unavailable, request a private contact route without posting exploit details or personal data.
