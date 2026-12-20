# PWA Kit

Add an illustrated install walkthrough and opt-in Web Push to a progressive web app. Users choose which topics reach each device. Your app decides when to send a notification.

PWA Kit ships as a **Go SDK** with a framework-free **JavaScript component**. Other stacks can run the included server alongside their app. Each deployment owns its SQLite database and VAPID keys.

<p>
  <img src="docs/preferences.png" width="46%" align="top" alt="PWA Kit’s yellow paper plane above the Listening Club notification settings. Deadline reminders and results are enabled.">
  <img src="docs/install.png" width="46%" align="top" alt="Three illustrated Safari steps showing Share, Add to Home Screen, and Open as Web App.">
</p>

The Listening Club demo uses a custom illustration and theme. Bring your own icon and colors, or keep your existing manifest and service worker.

[New app](#start-a-new-app) · [Existing PWA](#add-to-an-existing-pwa) · [Standalone server](#standalone-server-for-any-stack) · [Account-specific alerts](#embedded-go-backend-with-per-account-sends)

## Try it locally

With Go 1.26.4 or newer, run the demo from a fresh clone.

```sh
git clone https://github.com/nathancoleman/pwa-kit.git
cd pwa-kit
go run ./cmd/pwa-kit -demo
```

Open [localhost:8080](http://localhost:8080). Try **How to install** or the browser’s native **Install app** prompt. **Preview launch screen** shows the artwork generated from the manifest. Nothing is selected by default. The browser asks for permission when you press **Enable notifications**.

To test live delivery, set `Contact` in [app.json](app.json) to your email address, restart the demo, and opt in to **Results**. From a second terminal in the same directory, run

```sh
go run ./cmd/pwa-kit -send results -title 'The votes are in' -body 'See the final rankings' -url /
```

Only devices that chose results should receive it. Clear all topics and press **Turn off notifications** to remove this device. On iPhone or iPad, test over HTTPS from the installed Home Screen app. Use a separate origin for each PWA.

### Preview on a phone over Wi-Fi

Run `go run ./cmd/pwa-kit -demo -listen <LAN-IP>:8080` after replacing `<LAN-IP>` with your computer’s Wi-Fi address. Open that address over HTTP from a phone on the same trusted network. Anyone on the network who can reach the port can access the demo. Stop it when finished.

On insecure HTTP the demo uses the optional preview-on-http attribute. Selections stay in browser storage without requesting permission or registering a subscription. Use HTTPS to test installation and real push.

## Start a new app

Install the module in your Go project.

```sh
go get github.com/nathancoleman/pwa-kit@latest
```

Import it as `pwakit "github.com/nathancoleman/pwa-kit"`. Supply a square PNG (512–4096 pixels), app name, contact, and topics. Keep the data directory on a private persistent disk. OpenLocal creates the keys on first startup. Mount serves the manifest, icons, browser assets, subscription API and a push-only root worker. App-specific offline caching is still up to your app.

In your server setup, use your existing `*http.ServeMux` and a function that returns the signed-in user’s stable ID. Omit `UserID` for anonymous broadcasts.

```go
iconBytes, err := os.ReadFile("icon.png")
if err != nil { log.Fatal(err) }

kit, err := pwakit.OpenLocal("data/pwa", pwakit.Config{
    Name: "Listening Club", Contact: "owner@example.org",
    Install: &pwakit.Install{IconPNG: iconBytes, Background: "#c7bcff", StartURL: "/"},
    Topics: []pwakit.Topic{{ID:"results", Label:"Results"}},
    UserID: sessionUserID,
})
if err != nil { log.Fatal(err) }
defer kit.Close()
kit.Mount(mux)
```

Add the links and script to the page head. Place the settings element where users manage notifications.

```html
<link rel="manifest" href="/pwa/manifest.webmanifest">
<link rel="apple-touch-icon" href="/pwa/icon-180.png">
<script type="module" src="/pwa/assets/kit.js"></script>
<pwa-settings worker="/sw.js"></pwa-settings>
```

For the standalone server, add an Icon field in app.json with the PNG path relative to that file, and forward /sw.js as well as /pwa/. Use install-only on the component for a pre-sign-in walkthrough. Supply your own illustration with slot="art" and style the header with --pwa-hero, --pwa-heading and --pwa-font. Demo artwork stays in the demo. To deliver actual alerts, call SendTo or Broadcast when an event occurs.

## Add to an existing PWA

Keep your app's manifest, icons and start URL. Mount the Go handler below or proxy /pwa/ to the standalone server on the same origin. Serve the app over HTTPS.

1. Add the push listener to your existing classic service worker, or create /sw.js containing this line. For a module worker, use a side-effect import instead. Use one handler for push and notification clicks. Retire any previous push integration first.

   ```js
   importScripts("/pwa/assets/push.js")
   ```

2. Load the component early on pages that show settings. If your app already registers its worker, omit the worker attribute. Otherwise give the path to your own root worker.

   ```html
   <script type="module" src="/pwa/assets/kit.js"></script>
   <pwa-settings worker="/sw.js"></pwa-settings>
   ```

3. Customize the component with CSS and listen for successful changes with the bubbling pwa-saved event. Its detail.topics contains the selected IDs.

   ```css
   pwa-settings {
     --pwa-accent: #4338ca;
     --pwa-button-text: white;
     --pwa-surface: white;
     --pwa-text: #17172b;
   }
   ```

### Pull to refresh

Load `/pwa/assets/kit.js` as a module on each page that should support refresh. No settings element is required. In a Home Screen app on iPhone or iPad, pull down from the top of the page until “Release to refresh” appears. Releasing reloads the current URL. Pulling back cancels.

Browsers do not expose a native refresh capability check. The kit defaults to touch devices in standalone, fullscreen and minimal-ui modes, leaving Android Chromium and regular browser tabs to handle their own gestures. Set `data-pwa-refresh="on"` or `data-pwa-refresh="off"` on `<html>` to override this choice. Add `data-pwa-no-refresh` to a custom gesture area to exclude it. Nested scrolling panes, text inputs, dialogs and drag surfaces with `touch-action: none` are already excluded.

### Install walkthrough and launch images

Load kit.js on the page where visitors install the app. The component uses the native install prompt when available. Otherwise **How to install** expands a numbered walkthrough with illustrated toolbar buttons, menu items and confirmation controls. The illustrations are examples. Use the browser’s own controls to install.

Put the manifest link in the document head before kit.js. Keep your existing manifest and set its name, start URL, standalone display mode, background color and icons. For example, include these fields.

```json
{
  "name": "Listening Club",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#c7bcff",
  "theme_color": "#c7bcff",
  "icons": [
    {"src": "/192.png", "sizes": "192x192", "type": "image/png"},
    {"src": "/512.png", "sizes": "512x512", "type": "image/png"}
  ]
}
```

Android uses the manifest directly. On iPhone and iPad, kit.js reads the manifest and centers the largest usable same-origin general-purpose icon on the background color. It generates portrait and landscape PNGs at the screen’s pixel dimensions and adds apple-touch-startup-image links to the head. Existing startup links take precedence. Existing apple-touch-icon links are preserved. Allow the manifest fetch and data images in your content security policy if you use one.

In the demo, press **Preview launch screen** to see the generated artwork. For a device test, open the HTTPS site in Safari, add it to the Home Screen, close it completely and launch from its icon. Test both orientations. A cached installation may need to be removed and added again after branding changes. Split-screen iPad sizes are not generated separately.

### Standalone server for any stack

Build once with `go build ./cmd/pwa-kit`. Run one instance per app. Set `Contact` in your copy of app.json to a real email address and choose permanent IDs for your topics. Use lowercase letters, numbers, underscores and hyphens, starting with a letter or number. Keep IDs stable when editing labels. Reusing a retired ID could reactivate old choices.

```sh
./pwa-kit -config app.json -data data -listen 127.0.0.1:8080
```

Forward /pwa/ including its prefix. The server creates data/keys.json and data/push.db on first start. Keep these files private, persistent and backed up. Use the same flags with -send in your app's scheduled jobs or backend. The standalone server supports anonymous topic broadcasts. There is no public HTTP send endpoint.

### Embedded Go backend with per-account sends

Use `OpenLocal` for automatic key management. To reuse existing VAPID keys, pass them to `Open` and supply the same pair on every restart. This example uses the app’s existing manifest and service worker.

```go
kit, err := pwakit.Open("data/push.db", pwakit.Config{
    Name: "Listening Club",
    Contact: "owner@example.org",
    PublicKey: os.Getenv("VAPID_PUBLIC_KEY"),
    PrivateKey: os.Getenv("VAPID_PRIVATE_KEY"),
    Topics: []pwakit.Topic{
        {ID: "deadlines", Label: "Deadlines", Description: "Before voting closes."},
        {ID: "results", Label: "Results", Description: "When rankings are ready."},
    },
    UserID: sessionUserID,
})
if err != nil { log.Fatal(err) }
defer kit.Close()
mux.Handle("/pwa/", kit)
```

Implement sessionUserID as `func(*http.Request) string` using the authenticated session. Return an empty string to deny access. Omit the callback for anonymous use. On shared devices, call and await disconnectDevice exported by /pwa/assets/kit.js before ending the session or switching users. A device belongs to one account at a time. Signing out alone does not revoke a subscription.

```go
result, err := kit.SendTo(ctx, userID, "deadlines", pwakit.Message{
    Title: "Voting closes soon", Body: "Two hours left", URL: "/vote",
})
```

Call kit.Broadcast(ctx, topic, message) for public updates. Use SendTo for private events after checking app-level access. Each call filters by the saved topic choices. Topic selection alone grants no authorization. Keep sensitive information off lock screens.

## Operations and limits

- Keep /pwa/ same-origin with no cross-origin access. Apply your app's request limits and session middleware. Avoid logging subscription bodies. Use a private data directory outside the web root.
- Delivery supports fcm.googleapis.com, updates.push.services.mozilla.com and web.push.apple.com. Other push providers are rejected. Existing subscriptions tied to another provider's VAPID key need to be unsubscribed before enrolling again.
- Sends run sequentially. Run them in a background job for small audiences. Check the error and the Accepted, Expired and Failed counts. Accepted means the push service took the message. A 404 or 410 removes the stale subscription. There is no retry queue. Links must be local paths.
- Browser support varies. See [native install prompts](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event) and [Web Push subscription](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe).

## Contributing

Small, focused pull requests are welcome. Run `go test -race ./...` and `go vet ./...` before submitting. For changes to the browser flow, include the browser, device, and a screenshot. Tests use a fake push transport. Confirm real delivery and click navigation with a test device before rollout.

Keep subscription URLs, device keys, session cookies, and database files out of bug reports.

## License

PWA Kit is available under the [MIT License](LICENSE).
