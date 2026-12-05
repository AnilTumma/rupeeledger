# RupeeLedger — Personal Budget Tracker (PWA)

A mobile-first personal budget tracker in **INR (₹)** built to run on your iPhone via Safari and **Add to Home Screen**.

## Run Locally on Mac + iPhone (Same Wi-Fi)

```bash
npm start
```

Open the printed `On your iPhone` URL in iPhone Safari, then tap **Share → Add to Home Screen**.

## Run Tests

```bash
npm test
```

## Deploy Online with GitHub Pages (Free HTTPS)

Hosting on GitHub Pages gives you a permanent `https://` URL you can open from anywhere and enables full offline caching on iPhone.

1. Create a new public repository on [GitHub](https://github.com/new) (for example, `rupeeledger`), leaving it empty (no README or `.gitignore`).
2. Commit and push this folder to your repository.
3. On GitHub, open **Settings → Pages**:
   - Under **Build and deployment → Source**, choose **Deploy from a branch**.
   - Select branch **`main`** and folder **`/ (root)`**, then click **Save**.
4. Wait ~1 minute and open `https://<your-github-username>.github.io/<repo-name>/` in Safari on your iPhone, then tap **Share → Add to Home Screen**.

> **Note about your data:** Browser `localStorage` is saved per website URL. If you already entered data on your local Wi-Fi URL, open **Settings → Download Full Backup (JSON)** there first, then **Restore from Backup (JSON)** on your new GitHub Pages link.
