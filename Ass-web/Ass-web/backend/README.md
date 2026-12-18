# Yummy KH Google authentication

1. Copy `.env.example` to `.env`.
2. Generate a session secret with:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

3. Set the generated value as `SESSION_SECRET` in `.env`. Email/password registration and login use separate Yummy KH accounts; those passwords are not Google passwords, and their email addresses are not verified.
4. To enable Google sign-in, create a Google OAuth client of type **Web application**, add `http://127.0.0.1:5500` as an authorized JavaScript origin, and set its public client ID as `GOOGLE_CLIENT_ID`.
5. Run `npm install` and `npm start` from this directory. The frontend is served separately on port 5500.

To sign in to the same account on a phone while both devices use the same Wi-Fi, start the frontend with `node fonend/serve.js` from the repository root and start this backend. On the phone, open `http://<computer-local-IP>:5500/fonend/HTML/Home/Mainpage.html` and create or log in to the account there. Find the computer's local IP with `ipconfig` on Windows. The account data is stored by the backend on the computer in `users.json`; do not delete that file. Keep a fixed `SESSION_SECRET` in `.env` so sessions remain valid after backend restarts.

The Google client ID is public configuration. Google sign-in validates the ID token on this server and keeps the profile in a signed HttpOnly session cookie. Facebook and GitHub buttons are displayed but disabled; those providers need their own OAuth integrations and app credentials.
Do not put provider client secrets in the frontend or commit `.env` or `users.json`.
