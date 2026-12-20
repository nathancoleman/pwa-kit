// Read the host's existing manifest so the Apple and Android launches agree.
let branding;
async function loadBranding() {
  const link = document.querySelector('link[rel~="manifest"]');
  if (!link) throw Error("Missing web app manifest");
  const response = await fetch(link.href);
  if (!response.ok) throw Error("Manifest unavailable");
  const manifest = await response.json();
  const candidates = (manifest.icons || []).filter(
    (icon) => !icon.purpose || icon.purpose.split(/\s+/).includes("any"),
  );
  const size = (icon) => parseInt(icon.sizes, 10) || 0;
  for (const icon of candidates.sort((a, b) => size(b) - size(a))) {
    const url = new URL(icon.src, response.url);
    if (url.origin !== location.origin) continue;
    const image = new Image();
    image.src = url.href;
    try {
      await image.decode();
    } catch {
      continue;
    }
    return {
      image,
      background: manifest.background_color || manifest.theme_color || "#fff",
    };
  }
  throw Error("Add a same-origin app icon to the manifest");
}

export async function splash(landscape = false) {
  const { image, background } = await (branding ??= loadBranding());
  const short = Math.round(
    Math.min(screen.width, screen.height) * devicePixelRatio,
  );
  const long = Math.round(
    Math.max(screen.width, screen.height) * devicePixelRatio,
  );
  const canvas = document.createElement("canvas");
  canvas.width = landscape ? long : short;
  canvas.height = landscape ? short : long;
  try {
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#fff";
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale =
      Math.min(short * 0.3, 144 * devicePixelRatio) /
      Math.max(image.naturalWidth, image.naturalHeight);
    const w = Math.round(image.naturalWidth * scale),
      h = Math.round(image.naturalHeight * scale);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      image,
      Math.round((canvas.width - w) / 2),
      Math.round((canvas.height - h) / 2),
      w,
      h,
    );
    const data = canvas.toDataURL("image/png");
    if (data === "data:,") throw Error("Startup image too large");
    return data;
  } finally {
    canvas.width = canvas.height = 1;
  }
}

export async function appleLaunch() {
  if (
    !document.querySelector('link[rel~="manifest"]') ||
    document.querySelector('link[rel="apple-touch-startup-image"]')
  )
    return;
  const { image } = await (branding ??= loadBranding());
  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    const icon = document.createElement("link");
    icon.rel = "apple-touch-icon";
    icon.href = image.src;
    document.head.append(icon);
  }
  const fragment = document.createDocumentFragment();
  for (const orientation of ["portrait", "landscape"]) {
    const link = document.createElement("link");
    link.rel = "apple-touch-startup-image";
    link.media = "(orientation: " + orientation + ")";
    link.href = await splash(orientation === "landscape");
    fragment.append(link);
  }
  document.head.append(fragment);
}

// The illustrations are examples of browser controls. Keep them non-interactive.
const shapes = {
  share: '<path d="M8 9H4v13h16V9h-4M12 15V2m-5 5 5-5 5 5"/>',
  plus: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 12h10M12 7v10"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  dots: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  phone:
    '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4M9 10h6M12 7v6"/>',
  install: '<path d="M7 4H2v13h20V4h-5M8 21h8M12 2v11m-4-4 4 4 4-4"/>',
  arrow: '<path d="M5 19 19 5M7 5h12v12"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
const row = (name, label, end = "") =>
  `<div class="sample" aria-hidden="true">${icon(name)}${label}${end}</div>`;
const iosSteps = [
  [
    "Find Share",
    "In Safari, tap Share in the toolbar. If it’s hidden, open More (…) or the page menu first.",
    row("more", "", '<span class="choice">' + icon("share") + " Share</span>"),
  ],
  [
    "Tap Add to Home Screen",
    "Scroll down the share sheet. If the action is missing, look under Edit Actions.",
    row("plus", "Add to Home Screen"),
  ],
  [
    "Confirm with Add",
    "Turn on Open as Web App if shown, then tap Add. Open the new icon on your Home Screen.",
    '<div class="sample" aria-hidden="true">Open as Web App <i></i><b>Add</b></div>',
  ],
];
const androidSteps = [
  [
    "Open the Chrome menu",
    "Tap the three dots at the top right of the browser.",
    row("dots", "More"),
  ],
  [
    "Choose Add to Home screen",
    "Scroll down the menu. Some versions show Install app here instead.",
    row("phone", "Add to Home screen"),
  ],
  [
    "Confirm the installation",
    "Tap Install, then open the new app icon. If only Create shortcut appears, you can save a link instead.",
    row("plus", "Install app", "<b>Install</b>"),
  ],
];
const desktopSteps = [
  [
    "Open Chrome’s menu",
    "Click the three dots in the top right corner.",
    row("dots", "More"),
  ],
  [
    "Find the install option",
    "Open Cast, save, and share, then select Install page as app. You may also see an install icon in the address bar.",
    row("install", "Install page as app"),
  ],
  [
    "Confirm",
    "Choose Install in the confirmation window and open the app from your launcher.",
    row("plus", "Install app", "<b>Install</b>"),
  ],
];
const macSteps = [
  [
    "Open Safari’s File menu",
    "Look in the menu bar at the top of the screen.",
    row("right", "File"),
  ],
  [
    "Choose Add to Dock",
    "Confirm the app name, click Add and launch it from the Dock.",
    row("plus", "Add to Dock", "<b>Add</b>"),
  ],
];
const guideCSS = `
 #guide ol{list-style:none;counter-reset:step;padding:0;margin:0}
 #guide li{counter-increment:step;position:relative;padding:1.1em 0 0 2.3em}
 #guide li:before{content:counter(step);border-radius:50%;background:var(--accent);color:var(--pwa-button-text,white);position:absolute;left:0;top:1.2em;font-weight:700;font-size:.85em;width:1.9em;line-height:1.9em;text-align:center}
 #guide .sample{display:flex;align-items:center;gap:.55em;margin-top:.65em;background:#89999518;border:1px solid #89999540;border-radius:12px;padding:.8em;font-size:.86em;font-weight:500}
 #guide svg{flex:none}
 #guide .choice,#guide b{display:flex;align-items:center;gap:.45em;margin-left:auto;color:var(--accent);font-weight:650}
 #guide i{margin-left:auto;border-radius:20px;background:#1d9852;min-width:32px;padding:2px}
 #guide i:after{content:"";display:block;background:white;border-radius:50%;width:16px;height:16px;margin-left:auto}
 `;
function guideHTML(ios, embedded) {
  const android = /Android/.test(navigator.userAgent);
  const mac =
    /Macintosh/.test(navigator.userAgent) &&
    /Safari/.test(navigator.userAgent) &&
    !/Chrome/.test(navigator.userAgent);
  const steps = ios
    ? iosSteps
    : android
      ? androidSteps
      : mac
        ? macSteps
        : desktopSteps;
  const browser = ios || (!android && mac) ? "Safari" : "Chrome";
  const open = [
    "Open in " + browser,
    "Use the in-app browser menu to open this page in " +
      browser +
      ". If needed, copy the link and paste it there.",
    row("arrow", "Open in " + browser),
  ];
  return `<ol>${(embedded ? [open, ...steps] : steps).map(([label, detail, art]) => `<li><strong>${label}</strong><p>${detail}</p>${art}</li>`).join("")}</ol>`;
}

let promptEvent,
  installed =
    navigator.standalone || matchMedia("(display-mode: standalone)").matches;
const changes = new EventTarget();
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptEvent = e;
  changes.dispatchEvent(new Event("change"));
});
window.addEventListener("appinstalled", () => {
  installed = true;
  changes.dispatchEvent(new Event("change"));
});
const ios =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const embedded = /FBAN|FBAV|Instagram|; wv\)|TikTok/i.test(navigator.userAgent);

if (ios && !installed)
  appleLaunch().catch((e) => console.warn("PWA launch image", e));

// There is no feature query for native pull-to-refresh. Leave browser tabs
// and Android Chrome's standalone gesture alone unless the host opts in.
const refreshMode = document.documentElement.dataset.pwaRefresh;
const appWindow =
  installed ||
  matchMedia("(display-mode: fullscreen), (display-mode: minimal-ui)").matches;
const androidChrome =
  /Android.*Chrome\//.test(navigator.userAgent) && !embedded;
if (
  refreshMode === "on" ||
  (refreshMode !== "off" &&
    appWindow &&
    !androidChrome &&
    navigator.maxTouchPoints)
)
  enablePullToRefresh();

function enablePullToRefresh() {
  const threshold = 84;
  let start, badge;

  function reset() {
    start = null;
    badge?.remove();
  }

  function move(event) {
    if (!start) return;
    const touch = event.touches[0];
    if (
      event.touches.length !== 1 ||
      !event.cancelable ||
      event.defaultPrevented ||
      window.scrollY > 0
    )
      return reset();
    const dy = touch.clientY - start.y;
    const dx = Math.abs(touch.clientX - start.x);
    if (dy <= dx) return reset();
    event.preventDefault();
    if (!badge) {
      badge = document.createElement("div");
      badge.setAttribute("role", "status");
      badge.style.cssText = `
        position:fixed;z-index:2147483647;pointer-events:none;
        top:calc(env(safe-area-inset-top, 0px) + 10px);left:50%;
        padding:9px 16px;border-radius:24px;background:Canvas;color:CanvasText;
        box-shadow:0 2px 12px #0003;font:600 14px system-ui;white-space:nowrap`;
    }
    start.ready = dy >= threshold;
    const label = start.ready ? "Release to refresh" : "↓ Pull to refresh";
    if (badge.textContent !== label) badge.textContent = label;
    badge.style.transform = `translate(-50%, ${Math.min(0, dy / threshold - 1) * 56}px)`;
    if (!badge.isConnected) document.body.append(badge);
  }

  document.addEventListener(
    "touchstart",
    (event) => {
      reset();
      if (
        event.touches.length !== 1 ||
        event.defaultPrevented ||
        window.scrollY > 0 ||
        (window.visualViewport?.scale ?? 1) > 1
      )
        return;
      // Let controls, drag surfaces and independent scroll areas own their gestures.
      for (const el of event.composedPath()) {
        if (el === document.scrollingElement) break;
        if (!(el instanceof Element)) continue;
        if (
          el.isContentEditable ||
          el.matches("input, textarea, select, dialog, [data-pwa-no-refresh]")
        )
          return;
        const style = getComputedStyle(el);
        if (
          style.touchAction === "none" ||
          style.touchAction === "pan-x" ||
          (/(auto|scroll)/.test(style.overflowY) &&
            el.scrollHeight > el.clientHeight)
        )
          return;
      }
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, ready: false };
    },
    { passive: true },
  );
  document.addEventListener("touchmove", move, { passive: false });
  document.addEventListener("touchcancel", reset);
  document.addEventListener("touchend", (event) => {
    const reload =
      start?.ready && !event.touches.length && !event.defaultPrevented;
    reset();
    if (reload) location.reload();
  });
  window.addEventListener("pagehide", reset);
}

async function request(path, body) {
  const response = await fetch(
    "/pwa/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-PWA-Kit": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!response.ok)
    throw Error(
      response.status === 401
        ? "Sign in to manage alerts."
        : response.status === 400
          ? "This subscription isn’t supported. Try another browser."
          : "Couldn’t reach notification settings. Please try again.",
    );
  return response.json();
}
class PwaSettings extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const css = `
 :host{display:block;color:var(--pwa-text,#201936);font:var(--pwa-font,16px/1.45 system-ui);--accent:var(--pwa-accent,#5135b4)}
 section{background:var(--pwa-surface,white);padding:1.4rem;border:var(--pwa-outline,1px solid #858b8938);border-radius:22px;box-shadow:var(--pwa-shadow,none);overflow:hidden;overflow-wrap:anywhere}
 h2,p{margin:0}h2{font-size:1.23em;letter-spacing:-.03em}
 button{cursor:pointer;font:inherit;font-weight:600;border:0;padding:.8em 1em;border-radius:12px;width:100%;background:var(--accent);color:var(--pwa-button-text,white);margin-top:1em}
 button:disabled{opacity:.6;cursor:default}
#name{font:var(--pwa-heading,750 1.55em/1.2 system-ui);letter-spacing:-.045em}
 #setup{text-align:center;margin:-1.4rem -1.4rem 0;padding:1.3rem 1.4rem;background:var(--pwa-hero,transparent)}
 #install{width:auto;padding:.75em 1.5em;border-radius:32px;display:inline-flex;align-items:center;gap:.5em;margin-top:.85em}
 #install:before{content:"↓";font-size:1.3em;line-height:.8}
 #install[aria-expanded=true]:before{content:"↑"}
 #guide{text-align:left;background:var(--pwa-surface,white);margin:1.25rem -1.4rem -1.25rem;padding:0 1.25rem 1.25rem}
 :host([install-only]) :is(#title,#title+p,form){display:none}
 :host([install-only]) #setup{margin-bottom:-1.4rem;border-bottom:0}
 #title{font-size:1.4em}
 #save{border-radius:30px}
 button:active{transform:translateY(1px)}
 @media(max-width:360px){#name{font-size:1.95em}}

 #setup:not([hidden]){padding-bottom:1.25em;border-bottom:var(--pwa-outline,1px solid #8884);margin-bottom:1.25em}
 [hidden]{display:none!important}p,small{display:block;opacity:.78;font-size:.9em;margin-top:.3em}
 fieldset{border:none;margin:0;padding:0;min-width:0}
 label{display:flex;align-items:center;gap:1em;padding:1em 0;border-bottom:1px solid #8883;cursor:pointer}
 label>span:first-child{flex:1;min-width:0}
 .switch{position:relative;flex:0 0 50px;height:44px;display:grid;align-items:center}
 .switch input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer}
 .track{display:flex;align-items:center;box-sizing:border-box;width:50px;height:30px;padding:3px;border-radius:24px;
   border:var(--pwa-switch-border,1px solid #8889);background:var(--pwa-switch-off,#8884);pointer-events:none}
 .thumb{display:grid;place-items:center;box-sizing:border-box;height:100%;aspect-ratio:1;border-radius:50%;
   background:var(--pwa-thumb,white);border:var(--pwa-switch-border,none);box-shadow:0 1px 3px #1113}
 .thumb:before{content:"";width:9px;height:5px;border:solid #201936;border-width:0 0 2px 2px;transform:translateY(-1px) rotate(-45deg);opacity:0}
 input:checked+.track{background:var(--pwa-switch,var(--accent));border:var(--pwa-switch-border,1px solid transparent)}
 input:checked+.track .thumb{transform:translateX(20px)}
 input:checked+.track .thumb:before{opacity:1}
 input:focus-visible+.track{outline:3px solid var(--accent);outline-offset:3px}
 input:disabled+.track{opacity:.6}
 @media(prefers-reduced-motion:no-preference){
   .track{transition:background-color .16s}
   .thumb{transition:transform .16s ease-out}
 }
 @media(forced-colors:active){.track{display:none}.switch input{opacity:1;width:24px;margin:auto}}

 [role=status]:not(:empty){margin-top:1em}
`;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css + guideCSS);
    root.adoptedStyleSheets = [sheet];
    root.innerHTML = `<section><div id="setup"><slot name="art"></slot><h2 id="name">Install app</h2><button id="install" aria-controls="guide" aria-expanded="false">Install app</button><div id="guide" hidden></div></div>
 <h2 id="title">Notifications</h2><p>Choose what you want to hear about on this device.</p>
 <form><fieldset aria-labelledby="title" disabled></fieldset><button disabled id="save">Loading…</button></form>
 <p role="status"></p></section>`;
    const get = (s) => root.querySelector(s);
    this.field = get("fieldset");
    this.status = get("[role=status]");
    this.save = get("#save");
    this.install = get("#install");
    this.update = () => {
      get("#setup").hidden = !!installed;
      this.install.textContent = promptEvent ? "Install app" : "How to install";
      get("#guide").hidden = true;
      this.install.setAttribute("aria-expanded", "false");
    };
    this.install.onclick = async () => {
      if (promptEvent) {
        const event = promptEvent;
        promptEvent = null;
        this.update();
        await event.prompt();
        return;
      }
      const guide = get("#guide");
      if (!guide.childElementCount) guide.innerHTML = guideHTML(ios, embedded);
      guide.hidden = !guide.hidden;
      this.install.setAttribute("aria-expanded", String(!guide.hidden));
      this.install.textContent = guide.hidden
        ? "How to install"
        : "Hide install steps";
    };
    get("form").onsubmit = (e) => {
      e.preventDefault();
      this.submit();
    };
    this.field.onchange = () => {
      this.refresh();
      if (this.preview)
        this.dispatchEvent(
          new CustomEvent("pwa-preview", {
            detail: { topics: [] },
            bubbles: true,
          }),
        );
    };
  }
  connectedCallback() {
    changes.addEventListener("change", this.update);
    this.update();
    this.ready ??= this.load();
  }
  disconnectedCallback() {
    changes.removeEventListener("change", this.update);
  }
  get selected() {
    return Array.from(this.field.querySelectorAll(":checked"), (i) => i.value);
  }
  refresh() {
    this.status.textContent = "";
    if (this.preview) {
      this.save.textContent = "Save preview choices";
      this.save.disabled = false;
      return;
    }
    const any = this.selected.length > 0;
    this.save.textContent = any
      ? this.sub
        ? "Save preferences"
        : "Enable notifications"
      : this.sub
        ? "Turn off notifications"
        : "Select a topic";
    this.save.disabled = !any && !this.sub;
  }
  async load() {
    try {
      const config = await request("config");
      this.shadowRoot.querySelector("#name").textContent = config.name;
      if (this.hasAttribute("install-only")) {
        if (installed) this.hidden = true;
        return;
      }
      this.key = config.publicKey;
      this.preview =
        !window.isSecureContext && this.hasAttribute("preview-on-http");
      let saved = [];
      if (this.preview) {
        this.shadowRoot.querySelector("#title + p").textContent =
          "Choose alerts to preview. Your choices stay on this device.";
        this.storageKey = "pwa-preview:" + config.name;
        const value = JSON.parse(localStorage.getItem(this.storageKey) || "[]");
        if (Array.isArray(value)) saved = value;
      } else {
        if (!window.isSecureContext)
          return this.unavailable(
            "Open this app over HTTPS to enable notifications.",
          );
        const worker = this.getAttribute("worker");
        if (worker && navigator.serviceWorker)
          await navigator.serviceWorker.register(worker);
        if ((ios && !installed) || embedded)
          return this.unavailable(
            "Install the app and open it from your home screen to enable alerts.",
          );
        if (
          !window.isSecureContext ||
          !navigator.serviceWorker ||
          !window.PushManager ||
          !window.Notification
        )
          return this.unavailable(
            "Web Push needs HTTPS and a supported browser.",
          );
        if (window.Notification?.permission === "denied") return this.blocked();
        this.reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, reject) =>
            setTimeout(
              () =>
                reject(Error("No active service worker. Reload to try again.")),
              10000,
            ),
          ),
        ]);
        this.sub = await this.reg.pushManager.getSubscription();
        saved = this.sub
          ? await request("device", { subscription: this.sub })
          : [];
      }
      for (const topic of config.topics) {
        const label = document.createElement("label"),
          span = document.createElement("span"),
          title = document.createElement("strong"),
          desc = document.createElement("small"),
          box = document.createElement("input");
        title.textContent = topic.label;
        desc.textContent = topic.description || "";
        box.type = "checkbox";
        box.value = topic.id;
        box.checked = saved.includes(topic.id);
        span.append(title, desc);
        const toggle = document.createElement("span");
        toggle.className = "switch";
        toggle.innerHTML =
          '<span aria-hidden="true" class="track"><span class="thumb"></span></span>';
        toggle.prepend(box);
        label.append(span, toggle);
        this.field.append(label);
      }
      this.field.disabled = false;
      this.refresh();
    } catch (e) {
      this.unavailable(e.message);
    }
  }
  blocked() {
    this.unavailable(
      "Notifications are blocked. Allow them in site or device settings, then reload.",
    );
  }
  unavailable(reason) {
    this.status.textContent = reason;
    this.save.hidden = true;
    this.field.disabled = true;
  }
  async submit() {
    if (this.save.disabled || this.field.disabled) return;
    const topics = this.selected;
    this.save.disabled = this.field.disabled = true;
    this.status.textContent = "Saving…";
    try {
      if (this.preview) {
        localStorage.setItem(this.storageKey, JSON.stringify(topics));
        this.refresh();
        this.status.textContent = "Preview saved. Live alerts require HTTPS.";
        this.dispatchEvent(
          new CustomEvent("pwa-preview", { detail: { topics }, bubbles: true }),
        );
        return;
      }
      if (topics.length && !this.sub) {
        this.sub = await this.reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.key,
        });
      }
      await request("device", { subscription: this.sub, topics });
      if (!topics.length) {
        await this.sub.unsubscribe();
        this.sub = null;
      }
      this.refresh();
      this.status.textContent = topics.length
        ? "Preferences saved."
        : "Notifications turned off.";
      this.dispatchEvent(
        new CustomEvent("pwa-saved", { detail: { topics }, bubbles: true }),
      );
    } catch (e) {
      if (window.Notification?.permission === "denied") return this.blocked();
      this.refresh();
      this.status.textContent =
        e.name === "NotAllowedError"
          ? "Permission wasn’t granted. Try again when ready."
          : e.message;
    } finally {
      this.field.disabled = this.save.hidden;
    }
  }
}
customElements.define("pwa-settings", PwaSettings);

// Call before ending the app session on shared devices.
export async function disconnectDevice() {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  try {
    await request("device", { subscription, topics: [] });
  } finally {
    await subscription.unsubscribe();
  }
}
