/**
 * Public client configuration for RupeeLedger.
 *
 * To enable "Sign in with Google" (Google Drive sync) for all users:
 * 1. Open https://console.cloud.google.com/ and create/select a project.
 * 2. Enable the "Google Drive API" under APIs & Services -> Library.
 * 3. Configure OAuth Consent Screen (External, add drive.appdata scope).
 * 4. Create Credentials -> OAuth client ID -> Web application:
 *    - Authorized JavaScript origins:
 *        https://aniltumma.github.io
 *        http://localhost:3000
 * 5. Paste the generated Client ID below (e.g. "1234567890-abc.apps.googleusercontent.com").
 */
export const GOOGLE_CLIENT_ID = "722165625873-to5d0jme6a54nui1ekvkqdqk32fd1j73.apps.googleusercontent.com";
