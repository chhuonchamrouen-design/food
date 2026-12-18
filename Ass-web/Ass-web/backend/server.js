require("dotenv").config({ path: require("path").join(__dirname, ".env") });

const crypto = require("crypto");
const fs = require("fs");
const express = require("express");
const net = require("net");
const path = require("path");
const { promisify } = require("util");
const { OAuth2Client } = require("google-auth-library");

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientConfigured = typeof googleClientId === "string" &&
  /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(googleClientId);
const configuredSessionSecret = process.env.SESSION_SECRET;
const sessionSecret = configuredSessionSecret && Buffer.byteLength(configuredSessionSecret) >= 32
  ? configuredSessionSecret
  : crypto.randomBytes(32).toString("hex");
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://127.0.0.1:5500";
const port = Number(process.env.PORT) || 5501;
const usersFile = process.env.USER_STORE_PATH || path.join(__dirname, "users.json");
const profileNamesFile = process.env.PROFILE_STORE_PATH || path.join(__dirname, "profile-names.json");
const sessionCookie = "tastehub_session";
const sessionLifetimeSeconds = 60 * 60 * 24 * 30;
const scrypt = promisify(crypto.scrypt);
const dummySalt = crypto.randomBytes(16);

function normalizeRole(role) {
  return role === "admin" ? "admin" : "customer";
}

if (!configuredSessionSecret || Buffer.byteLength(configuredSessionSecret) < 32) {
  console.warn("SESSION_SECRET is not configured. Using a temporary development secret; set it in backend/.env for persistent sessions.");
}

const googleClient = googleClientConfigured ? new OAuth2Client(googleClientId) : null;
const app = express();

function isAllowedDevelopmentOrigin(origin) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" || url.port !== "5500") return false;
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return true;
  if (net.isIP(url.hostname) !== 4) return false;

  const octets = url.hostname.split(".").map(Number);
  return octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168);
}

app.disable("x-powered-by");
app.use((request, response, next) => {
  const origin = request.get("origin");
  const allowedOrigin = origin === frontendOrigin || (origin && isAllowedDevelopmentOrigin(origin))
    ? origin
    : frontendOrigin;
  if (origin && allowedOrigin !== origin) {
    response.status(403).json({ error: "Origin is not allowed." });
    return;
  }

  response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  response.setHeader("Access-Control-Allow-Credentials", "true");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Vary", "Origin");
  if (request.method === "OPTIONS") {
    response.sendStatus(204);
    return;
  }
  next();
});
app.use(express.json({ limit: "10kb" }));

function createSessionToken(user) {
  const payload = Buffer.from(JSON.stringify({
    user: { ...user, role: normalizeRole(user.role) },
    expiresAt: Math.floor(Date.now() / 1000) + sessionLifetimeSeconds
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", sessionSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function readSessionToken(request) {
  const prefix = `${sessionCookie}=`;
  const cookie = (request.headers.cookie || "").split(";").map(value => value.trim())
    .find(value => value.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : null;
}

function verifySessionToken(token) {
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  const expected = crypto.createHmac("sha256", sessionSecret).update(payload).digest();
  const received = Buffer.from(signature, "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!session.user || session.expiresAt <= Math.floor(Date.now() / 1000)) return null;
    return session.user;
  } catch {
    return null;
  }
}

function setSessionCookie(response, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${sessionCookie}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetimeSeconds}${secure}`
  );
}

function readUsers() {
  try {
    const users = JSON.parse(fs.readFileSync(usersFile, "utf8"));
    if (!Array.isArray(users)) throw new Error("User store must contain a JSON array.");
    return users;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

function saveUsers(users) {
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), { mode: 0o600 });
}

function readProfileNames() {
  try {
    const profiles = JSON.parse(fs.readFileSync(profileNamesFile, "utf8"));
    if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) {
      throw new Error("Profile store must contain a JSON object.");
    }
    return profiles;
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function saveProfileNames(profiles) {
  fs.writeFileSync(profileNamesFile, JSON.stringify(profiles, null, 2), { mode: 0o600 });
}

function getStoredProfileName(userId, fallback) {
  const savedName = readProfileNames()[userId];
  return typeof savedName === "string" && savedName.trim() ? savedName : fallback;
}

async function hashPassword(password, salt) {
  return scrypt(password, salt, 64);
}

app.get("/api/config", (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json({
    clientId: googleClientConfigured ? googleClientId : null,
    providers: {
      google: googleClientConfigured,
      facebook: false,
      github: false
    }
  });
});

app.post("/api/auth/register", async (request, response, next) => {
  try {
    const { name, email, password } = request.body || {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        typeof password !== "string" || password.length < 8 || password.length > 128 ||
        typeof name !== "string" || name.trim().length < 2) {
      response.status(400).json({ error: "Enter a valid name, email, and password with at least 8 characters." });
      return;
    }

    if (readUsers().some(user => user.email === normalizedEmail)) {
      response.status(409).json({ error: "An account with this email already exists. Please log in." });
      return;
    }

    const salt = crypto.randomBytes(16);
    const passwordHash = await hashPassword(password, salt);
    const users = readUsers();
    if (users.some(user => user.email === normalizedEmail)) {
      response.status(409).json({ error: "An account with this email already exists. Please log in." });
      return;
    }
    const user = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      name: name.trim(),
      passwordSalt: salt.toString("base64"),
      passwordHash: passwordHash.toString("base64"),
      role: "customer"
    };
    users.push(user);
    saveUsers(users);

    const profile = {
      id: user.id,
      email: user.email,
      name: user.name,
      picture: "",
      role: "customer"
    };
    setSessionCookie(response, createSessionToken(profile));
    response.status(201).json({ user: profile });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  try {
    const { email, password } = request.body || {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalizedEmail || typeof password !== "string" || password.length > 128) {
      response.status(400).json({ error: "Enter your email and password." });
      return;
    }

    const user = readUsers().find(item => item.email === normalizedEmail);
    if (!user) {
      await hashPassword(password, dummySalt);
      response.status(401).json({ error: "Email or password is incorrect." });
      return;
    }

    const passwordHash = await hashPassword(password, Buffer.from(user.passwordSalt, "base64"));
    const savedHash = Buffer.from(user.passwordHash, "base64");
    if (passwordHash.length !== savedHash.length || !crypto.timingSafeEqual(passwordHash, savedHash)) {
      response.status(401).json({ error: "Email or password is incorrect." });
      return;
    }

    const profile = {
      id: user.id,
      email: user.email,
      name: getStoredProfileName(user.id, user.name),
      picture: "",
      role: normalizeRole(user.role)
    };
    setSessionCookie(response, createSessionToken(profile));
    response.json({ user: profile });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/google", async (request, response) => {
  if (!googleClient) {
    response.status(503).json({ error: "Google sign-in is not configured. Set GOOGLE_CLIENT_ID in backend/.env." });
    return;
  }
  const credential = request.body && request.body.credential;
  if (typeof credential !== "string" || !credential) {
    response.status(400).json({ error: "A Google credential is required." });
    return;
  }

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: googleClientId
    });
    const claims = ticket.getPayload();
    const verifiedEmail = claims && (
      claims.email_verified === true || claims.email_verified === "true"
    );
    if (!claims || !claims.sub || !claims.email || !verifiedEmail) {
      response.status(401).json({ error: "Google did not verify this email address." });
      return;
    }

    const user = {
      id: claims.sub,
      email: claims.email,
      name: getStoredProfileName(claims.sub, claims.name || claims.email),
      picture: claims.picture || "",
      role: "customer"
    };
    setSessionCookie(response, createSessionToken(user));
    response.setHeader("Cache-Control", "no-store");
    response.json({ user });
  } catch (error) {
    console.warn("Google credential verification failed:", error.message);
    response.status(401).json({ error: "Google sign-in could not be verified. Please try again." });
  }
});

app.get("/api/auth/session", (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  const sessionUser = verifySessionToken(readSessionToken(request));
  if (!sessionUser) {
    response.json({ user: null });
    return;
  }
  const user = {
    ...sessionUser,
    name: getStoredProfileName(sessionUser.id, sessionUser.name)
  };
  if (user.name !== sessionUser.name) {
    setSessionCookie(response, createSessionToken(user));
  }
  response.json({ user });
});

app.post("/api/auth/profile", (request, response, next) => {
  try {
    const sessionUser = verifySessionToken(readSessionToken(request));
    if (!sessionUser || typeof sessionUser.id !== "string") {
      response.status(401).json({ error: "Please sign in again to edit your profile." });
      return;
    }

    const name = request.body && typeof request.body.name === "string"
      ? request.body.name.trim()
      : "";
    if (name.length < 2 || name.length > 80) {
      response.status(400).json({ error: "Your name must be between 2 and 80 characters." });
      return;
    }

    const profileNames = readProfileNames();
    profileNames[sessionUser.id] = name;
    saveProfileNames(profileNames);

    const user = { ...sessionUser, name };
    setSessionCookie(response, createSessionToken(user));
    response.setHeader("Cache-Control", "no-store");
    response.json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (request, response) => {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${sessionCookie}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  response.sendStatus(204);
});

app.use((error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  console.error("Authentication API error:", error.message);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : 500;
  response.status(status).json({
    error: status === 413
      ? "Request is too large."
      : status < 500
        ? "Invalid authentication request."
        : "Authentication service encountered an error."
  });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Yummy KH auth API listening on port ${port}`);
});
