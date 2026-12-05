import { validateImportData } from "./budgetCore.js";

const GIST_FILENAME = "rupeeledger-sync.json";

export const CLOUD_PROVIDERS = {
  "google-drive": {
    id: "google-drive",
    name: "Google Drive",
    badge: "Google Sign-In",
    summary: "Sign in with your Google account to sync inside My Drive -> RupeeLedger -> rupeeledger-sync.json."
  },
  "github-gist": {
    id: "github-gist",
    name: "GitHub Private Gist",
    badge: "Easiest",
    summary: "Sync using a GitHub Personal Access Token with the gist scope. Automatically finds your sync file across devices."
  },
  supabase: {
    id: "supabase",
    name: "Supabase",
    badge: "Postgres",
    summary: "Connect your own Supabase project URL, anon key, and email/password login."
  },
  firebase: {
    id: "firebase",
    name: "Firebase (Firestore)",
    badge: "Google Cloud",
    summary: "Connect your own Firebase project (Email/Password Auth + Firestore)."
  }
};

export const SUPABASE_SETUP_SQL = `create table if not exists rupeeledger_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at bigint not null default 0
);
alter table rupeeledger_sync enable row level security;
create policy "Users manage own sync" on rupeeledger_sync
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);`;

async function requestJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      data?.error_description ||
      data?.error?.message ||
      data?.msg ||
      data?.message ||
      `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

// --- GitHub Private Gist Adapter ---

async function connectGithubGist({ token, gistId = "", label = "" }) {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) throw new Error("Please enter your GitHub token (with gist scope).");

  const headers = {
    Authorization: `Bearer ${cleanToken}`,
    Accept: "application/vnd.github+json"
  };

  const user = await requestJson("https://api.github.com/user", { headers });
  let resolvedGistId = String(gistId || "").trim();

  if (resolvedGistId) {
    await requestJson(`https://api.github.com/gists/${encodeURIComponent(resolvedGistId)}`, { headers });
  } else {
    const gists = await requestJson("https://api.github.com/gists?per_page=30", { headers });
    const match = (gists || []).find((g) => g.files && g.files[GIST_FILENAME]);
    if (match) {
      resolvedGistId = match.id;
    }
  }

  return {
    provider: "github-gist",
    label: label.trim() || `GitHub (@${user.login})`,
    credentials: {
      token: cleanToken,
      gistId: resolvedGistId,
      username: user.login
    }
  };
}

async function pullGithubGist(account) {
  const { token, gistId } = account.credentials || {};
  if (!gistId) return null;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json"
  };
  const gist = await requestJson(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, { headers });
  const file = gist?.files?.[GIST_FILENAME];
  if (!file || !file.content) return null;
  return validateImportData(JSON.parse(file.content));
}

async function pushGithubGist(account, payload) {
  const { token, gistId } = account.credentials || {};
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json"
  };
  const body = JSON.stringify({
    description: "RupeeLedger Cloud Sync (Private)",
    public: false,
    files: {
      [GIST_FILENAME]: {
        content: JSON.stringify(payload, null, 2)
      }
    }
  });

  if (gistId) {
    await requestJson(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "PATCH",
      headers,
      body
    });
    return account;
  }

  const created = await requestJson("https://api.github.com/gists", {
    method: "POST",
    headers,
    body
  });
  return {
    ...account,
    credentials: {
      ...account.credentials,
      gistId: created.id
    }
  };
}

// --- Supabase Adapter ---

async function connectSupabase({ url, anonKey, email, password, isSignUp = false, label = "" }) {
  const baseUrl = String(url || "").trim().replace(/\/+$/, "");
  const key = String(anonKey || "").trim();
  const cleanEmail = String(email || "").trim();
  if (!baseUrl.startsWith("https://")) throw new Error("Supabase Project URL must start with https://");
  if (!key) throw new Error("Please enter your Supabase anon key.");
  if (!cleanEmail || !password) throw new Error("Please enter email and password.");

  const endpoint = isSignUp ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password";
  const auth = await requestJson(`${baseUrl}${endpoint}`, {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email: cleanEmail, password })
  });

  if (!auth?.access_token || !auth?.user?.id) {
    throw new Error("Sign-up created. Check your email to confirm, then sign in.");
  }

  return {
    provider: "supabase",
    label: label.trim() || `Supabase (${cleanEmail})`,
    credentials: {
      url: baseUrl,
      anonKey: key,
      email: cleanEmail,
      userId: auth.user.id,
      accessToken: auth.access_token,
      refreshToken: auth.refresh_token,
      expiresAt: Date.now() + (Number(auth.expires_in) || 3600) * 1000
    }
  };
}

async function ensureSupabaseToken(account) {
  const c = account.credentials || {};
  if (c.accessToken && c.expiresAt && Date.now() < c.expiresAt - 60000) {
    return account;
  }
  if (!c.refreshToken) {
    throw new Error("Supabase session expired. Please reconnect this account.");
  }
  const auth = await requestJson(`${c.url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      apikey: c.anonKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ refresh_token: c.refreshToken })
  });
  return {
    ...account,
    credentials: {
      ...c,
      accessToken: auth.access_token,
      refreshToken: auth.refresh_token || c.refreshToken,
      expiresAt: Date.now() + (Number(auth.expires_in) || 3600) * 1000
    }
  };
}

async function pullSupabase(account) {
  const fresh = await ensureSupabaseToken(account);
  const c = fresh.credentials;
  const rows = await requestJson(
    `${c.url}/rest/v1/rupeeledger_sync?user_id=eq.${encodeURIComponent(c.userId)}&select=payload,updated_at`,
    {
      headers: {
        apikey: c.anonKey,
        Authorization: `Bearer ${c.accessToken}`
      }
    }
  );
  if (!Array.isArray(rows) || rows.length === 0 || !rows[0].payload) {
    return { state: null, account: fresh };
  }
  return { state: validateImportData(rows[0].payload), account: fresh };
}

async function pushSupabase(account, payload) {
  const fresh = await ensureSupabaseToken(account);
  const c = fresh.credentials;
  await requestJson(`${c.url}/rest/v1/rupeeledger_sync?on_conflict=user_id`, {
    method: "POST",
    headers: {
      apikey: c.anonKey,
      Authorization: `Bearer ${c.accessToken}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates"
    },
    body: JSON.stringify({
      user_id: c.userId,
      payload,
      updated_at: Number(payload.updatedAt) || Date.now()
    })
  });
  return fresh;
}

// --- Firebase Adapter ---

async function connectFirebase({ apiKey, projectId, email, password, isSignUp = false, label = "" }) {
  const key = String(apiKey || "").trim();
  const project = String(projectId || "").trim();
  const cleanEmail = String(email || "").trim();
  if (!key || !project) throw new Error("Please enter both Firebase Web API Key and Project ID.");
  if (!cleanEmail || !password) throw new Error("Please enter email and password.");

  const action = isSignUp ? "signUp" : "signInWithPassword";
  const auth = await requestJson(
    `https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: cleanEmail, password, returnSecureToken: true })
    }
  );

  return {
    provider: "firebase",
    label: label.trim() || `Firebase (${cleanEmail})`,
    credentials: {
      apiKey: key,
      projectId: project,
      email: cleanEmail,
      localId: auth.localId,
      idToken: auth.idToken,
      refreshToken: auth.refreshToken,
      expiresAt: Date.now() + (Number(auth.expiresIn) || 3600) * 1000
    }
  };
}

async function ensureFirebaseToken(account) {
  const c = account.credentials || {};
  if (c.idToken && c.expiresAt && Date.now() < c.expiresAt - 60000) {
    return account;
  }
  if (!c.refreshToken) {
    throw new Error("Firebase session expired. Please reconnect this account.");
  }
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: c.refreshToken
  });
  const auth = await requestJson(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(c.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    }
  );
  return {
    ...account,
    credentials: {
      ...c,
      idToken: auth.id_token,
      refreshToken: auth.refresh_token || c.refreshToken,
      expiresAt: Date.now() + (Number(auth.expires_in) || 3600) * 1000
    }
  };
}

async function pullFirebase(account) {
  const fresh = await ensureFirebaseToken(account);
  const c = fresh.credentials;
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents/rupeeledger/${encodeURIComponent(c.localId)}`;
  try {
    const doc = await requestJson(docUrl, {
      headers: { Authorization: `Bearer ${c.idToken}` }
    });
    const rawJson = doc?.fields?.payload?.stringValue;
    if (!rawJson) return { state: null, account: fresh };
    return { state: validateImportData(JSON.parse(rawJson)), account: fresh };
  } catch (err) {
    if (err.status === 404) return { state: null, account: fresh };
    throw err;
  }
}

async function pushFirebase(account, payload) {
  const fresh = await ensureFirebaseToken(account);
  const c = fresh.credentials;
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents/rupeeledger/${encodeURIComponent(c.localId)}`;
  await requestJson(docUrl, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${c.idToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      fields: {
        payload: { stringValue: JSON.stringify(payload) },
        updatedAt: { integerValue: String(Number(payload.updatedAt) || Date.now()) }
      }
    })
  });
  return fresh;
}

// --- Google Drive (Visible My Drive / RupeeLedger Folder) Adapter ---

const DRIVE_FOLDER_NAME = "RupeeLedger";
const DRIVE_STORAGE_MODE = "drive-folder";

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile"
].join(" ");

let gisLoaderPromise = null;

function loadGoogleIdentityScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Sign-In requires a browser."));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoaderPromise) return gisLoaderPromise;

  gisLoaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoaderPromise = null;
      reject(new Error("Could not load Google Sign-In. Check your internet connection."));
    };
    document.head.appendChild(script);
  });
  return gisLoaderPromise;
}

async function requestGoogleDriveToken({ clientId, prompt = "select_account", loginHint = "" }) {
  const cleanId = String(clientId || "").trim();
  if (!cleanId) {
    throw new Error("Google OAuth Client ID is not configured yet.");
  }
  await loadGoogleIdentityScript();
  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: cleanId,
      scope: GOOGLE_SCOPES,
      hint: loginHint || undefined,
      callback: (resp) => {
        if (resp?.error || !resp?.access_token) {
          reject(new Error(resp?.error_description || resp?.error || "Google sign-in was cancelled."));
          return;
        }
        resolve({
          accessToken: resp.access_token,
          expiresAt: Date.now() + (Number(resp.expires_in) || 3600) * 1000
        });
      },
      error_callback: (err) => {
        reject(new Error(err?.message || "Google sign-in popup was blocked or closed."));
      }
    });
    tokenClient.requestAccessToken({ prompt });
  });
}

async function findOrCreateRupeeLedgerFolder(accessToken, createIfMissing = false) {
  const query = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${DRIVE_FOLDER_NAME}' and 'root' in parents and trashed=false`
  );
  const list = await requestJson(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (list?.files?.[0]?.id) {
    return list.files[0].id;
  }
  if (!createIfMissing) return "";

  const created = await requestJson("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
      parents: ["root"]
    })
  });
  return created.id;
}

async function findGoogleDriveSyncFile(accessToken, folderId = "") {
  if (folderId) {
    const query = encodeURIComponent(
      `name='${GIST_FILENAME}' and '${folderId}' in parents and trashed=false`
    );
    const list = await requestJson(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    return list?.files?.[0]?.id || "";
  }
  const resolvedFolderId = await findOrCreateRupeeLedgerFolder(accessToken, false);
  if (!resolvedFolderId) return { folderId: "", fileId: "" };
  const fileId = await findGoogleDriveSyncFile(accessToken, resolvedFolderId);
  return { folderId: resolvedFolderId, fileId };
}

async function connectGoogleDrive({ clientId, prompt = "select_account", label = "" }) {
  const tokenInfo = await requestGoogleDriveToken({ clientId, prompt });
  const profile = await requestJson("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenInfo.accessToken}` }
  });
  const { folderId, fileId } = await findGoogleDriveSyncFile(tokenInfo.accessToken);

  return {
    provider: "google-drive",
    label: label.trim() || `Google (${profile.email})`,
    credentials: {
      clientId: String(clientId).trim(),
      email: profile.email || "",
      name: profile.name || profile.email || "Google User",
      storageMode: DRIVE_STORAGE_MODE,
      folderId,
      fileId,
      accessToken: tokenInfo.accessToken,
      expiresAt: tokenInfo.expiresAt
    }
  };
}

async function ensureGoogleToken(account) {
  const c = account.credentials || {};
  if (
    c.storageMode === DRIVE_STORAGE_MODE &&
    c.accessToken &&
    c.expiresAt &&
    Date.now() < c.expiresAt - 60000
  ) {
    return account;
  }
  try {
    const refreshed = await requestGoogleDriveToken({
      clientId: c.clientId,
      prompt: c.storageMode === DRIVE_STORAGE_MODE ? "" : "consent",
      loginHint: c.email
    });
    return {
      ...account,
      credentials: {
        ...c,
        storageMode: DRIVE_STORAGE_MODE,
        folderId: c.storageMode === DRIVE_STORAGE_MODE ? c.folderId || "" : "",
        fileId: c.storageMode === DRIVE_STORAGE_MODE ? c.fileId || "" : "",
        accessToken: refreshed.accessToken,
        expiresAt: refreshed.expiresAt
      }
    };
  } catch {
    throw new Error("Google permission/session update needed. Tap Reconnect Google Drive in Settings.");
  }
}

async function pullGoogleDrive(account) {
  let fresh = await ensureGoogleToken(account);
  let { folderId, fileId, accessToken } = fresh.credentials;
  if (!fileId) {
    const found = await findGoogleDriveSyncFile(accessToken);
    folderId = found.folderId;
    fileId = found.fileId;
    if (!fileId) {
      if (folderId) {
        fresh = { ...fresh, credentials: { ...fresh.credentials, folderId } };
      }
      return { state: null, account: fresh };
    }
    fresh = { ...fresh, credentials: { ...fresh.credentials, folderId, fileId } };
  }

  try {
    const raw = await requestJson(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    return { state: validateImportData(raw), account: fresh };
  } catch (err) {
    if (err.status === 404) {
      fresh = { ...fresh, credentials: { ...fresh.credentials, fileId: "" } };
      return { state: null, account: fresh };
    }
    throw err;
  }
}

async function pushGoogleDrive(account, payload) {
  let fresh = await ensureGoogleToken(account);
  let { folderId, fileId, accessToken } = fresh.credentials;
  const jsonText = JSON.stringify(payload, null, 2);

  if (fileId) {
    try {
      await requestJson(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
          },
          body: jsonText
        }
      );
      return fresh;
    } catch (err) {
      if (err.status !== 404) throw err;
      fileId = "";
    }
  }

  if (!folderId) {
    folderId = await findOrCreateRupeeLedgerFolder(accessToken, true);
  }

  const boundary = `rupeeledger_${Date.now()}`;
  const metadata = JSON.stringify({ name: GIST_FILENAME, parents: [folderId] });
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${jsonText}\r\n` +
    `--${boundary}--`;

  const created = await requestJson(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body: multipartBody
    }
  );

  return {
    ...fresh,
    credentials: {
      ...fresh.credentials,
      storageMode: DRIVE_STORAGE_MODE,
      folderId,
      fileId: created.id
    }
  };
}

// --- Unified Public API ---

export async function connectCloudAccount(provider, params) {
  if (provider === "google-drive") return connectGoogleDrive(params);
  if (provider === "github-gist") return connectGithubGist(params);
  if (provider === "supabase") return connectSupabase(params);
  if (provider === "firebase") return connectFirebase(params);
  throw new Error(`Unsupported cloud provider: ${provider}`);
}

export async function pullCloudState(account) {
  if (account.provider === "google-drive") {
    return pullGoogleDrive(account);
  }
  if (account.provider === "github-gist") {
    return { state: await pullGithubGist(account), account };
  }
  if (account.provider === "supabase") {
    return pullSupabase(account);
  }
  if (account.provider === "firebase") {
    return pullFirebase(account);
  }
  throw new Error(`Unsupported cloud provider: ${account.provider}`);
}

export async function pushCloudState(account, payload) {
  if (account.provider === "google-drive") return pushGoogleDrive(account, payload);
  if (account.provider === "github-gist") return pushGithubGist(account, payload);
  if (account.provider === "supabase") return pushSupabase(account, payload);
  if (account.provider === "firebase") return pushFirebase(account, payload);
  throw new Error(`Unsupported cloud provider: ${account.provider}`);
}
