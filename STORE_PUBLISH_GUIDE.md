# Publishing RupeeLedger to Google Play Store & Apple App Store

---

## Part 1: Google Play Store (Android) via PWABuilder (Recommended)

Because RupeeLedger is hosted over HTTPS on GitHub Pages (`https://aniltumma.github.io/rupeeledger/`), you can package it as a **Trusted Web Activity (TWA)** `.aab` Android App Bundle directly in your browser using **PWABuilder** — no Android Studio or Java install needed, and **Sign in with Google** keeps working out of the box.

### Step 1: Create a Google Play Developer Account
1. Go to [play.google.com/console](https://play.google.com/console).
2. Register a developer account (**$25 USD one-time fee**) and complete identity verification.

### Step 2: Generate Your Android App Bundle (`.aab`) with PWABuilder
1. Open [pwabuilder.com](https://www.pwabuilder.com/).
2. Enter your live URL:
   `https://aniltumma.github.io/rupeeledger/`
3. Click **Start** → **Package for stores** → **Android** → **Generate Package**.
4. Recommended package settings:
   - **Package ID:** `io.github.aniltumma.rupeeledger`
   - **App name:** `RupeeLedger`
   - **Short name:** `RupeeLedger`
   - **Version / Version code:** `1.0.0` / `1`
   - **Signing key:** Select **New** (PWABuilder generates a keystore for you — **save the downloaded `.keystore` file and passwords safely!**).
5. Download the generated `.zip` — inside it you will find:
   - `RupeeLedger.aab` (upload this to Google Play Console)
   - `assetlinks.json` (used in Step 3)
   - `signing-key-info.txt` (keep private and backed up!)

### Step 3: Remove the Chrome Address Bar (Digital Asset Links)
For your Play Store app to open **full-screen without Chrome's URL bar**, Android checks `https://aniltumma.github.io/.well-known/assetlinks.json` at the **root** of your `aniltumma.github.io` domain:

1. Create a public GitHub repository named **`AnilTumma.github.io`** (exact spelling).
2. Enable **Settings → Pages → Deploy from `main` / `(root)`** on that repo.
3. Add two files to `AnilTumma.github.io`:
   - Empty file `.nojekyll` (important — otherwise GitHub Pages hides folders starting with `.` like `.well-known`!)
   - `.well-known/assetlinks.json` containing the JSON from PWABuilder (and once Google Play App Signing is enabled in Play Console → **Setup → App signing**, copy the **App signing key certificate SHA-256 fingerprint** into that `sha256_cert_fingerprints` array!).

Example `.well-known/assetlinks.json`:
```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "io.github.aniltumma.rupeeledger",
      "sha256_cert_fingerprints": [
        "PASTE_YOUR_PLAY_CONSOLE_SHA256_FINGERPRINT_HERE"
      ]
    }
  }
]
```

*(Remove any extra sample keys — only `namespace`, `package_name`, and `sha256_cert_fingerprints` belong in `target`.)*

### Step 4: Submit on Google Play Console
1. Create a new app in Google Play Console (`RupeeLedger`, App, Free).
2. Complete **App content** questionnaires:
   - **Privacy Policy URL:** `https://aniltumma.github.io/rupeeledger/privacy.html`
   - **Data safety:** Declare Google account email/name (authentication) and user financial entries stored in the user's own Google Drive (`drive.file`).
3. Upload **Store listing** graphics (512×512 icon from `icons/icon-512-maskable.png`, 1024×500 feature graphic, and 2+ phone screenshots).
4. Upload `RupeeLedger.aab` under **Testing → Closed testing** (note: new personal Play Console accounts require a 14-day closed test with opted-in testers before **Apply for production** unlocks).

---

## Part 2: Apple App Store (iPhone) — When Ready

Publishing to the iPhone App Store requires:
1. **Apple Developer Program** membership (**$99 USD/year**) at [developer.apple.com](https://developer.apple.com).
2. **Xcode** installed on your Mac (from the Mac App Store).
3. **Capacitor iOS wrapper + Native OAuth**:
   - Apple blocks simple web-wrapper shortcuts (`Guideline 4.2`), and Google blocks standard OAuth popups inside iOS `WKWebView`.
   - When you're ready for iOS, install Xcode and we will wrap this exact codebase using **Capacitor** (`@capacitor/core` + `@capacitor/ios` + native `ASWebAuthenticationSession` / Google Sign-In) and archive it from Xcode to App Store Connect.
