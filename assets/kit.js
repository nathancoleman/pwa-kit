import { guideHTML } from "./guide.js";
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
  import("./launch.js")
    .then((m) => m.appleLaunch())
    .catch((e) => console.warn("PWA launch image", e));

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
    root.innerHTML = `<style>
 :host{display:block;color:var(--pwa-text,#192c28);font:16px/1.45 system-ui;--accent:var(--pwa-accent,#136752)}
 section{background:var(--pwa-surface,white);padding:1.4rem;border:1px solid #858b8938;border-radius:22px}
 h2,p{margin:0}h2{font-size:1.23em;letter-spacing:-.03em}
 button{cursor:pointer;font:inherit;font-weight:600;border:0;padding:.8em 1em;border-radius:12px;width:100%;background:var(--accent);color:var(--pwa-button-text,white);margin-top:1em}
 button:disabled{opacity:.6;cursor:default}
 #install{border:1px solid currentColor;color:var(--accent);background:transparent}
 #setup:not([hidden]){padding-bottom:1.25em;border-bottom:1px solid #8884;margin-bottom:1.25em}
 [hidden]{display:none!important}p,small{display:block;opacity:.78;font-size:.9em;margin-top:.3em}
 fieldset{border:none;margin:0;padding:0;min-width:0}
 label{display:flex;align-items:center;gap:1em;padding:1em 0;border-bottom:1px solid #8883;cursor:pointer}
 label span{flex:1}input{accent-color:var(--accent);width:1.3rem;height:1.3rem}
 [role=status]:not(:empty){margin-top:1em}
 </style>
 <section><div id="setup"><h2 id="name">Install app</h2><button id="install" aria-controls="guide" aria-expanded="false">Install app</button><div id="guide" hidden></div></div>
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
    this.field.onchange = () => this.refresh();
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
      this.key = config.publicKey;
      this.preview =
        !window.isSecureContext && this.hasAttribute("preview-on-http");
      let saved = [];
      if (this.preview) {
        this.shadowRoot.querySelector("#title + p").textContent =
          "Preview only. Choices stay in this browser. Real push notifications require HTTPS.";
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
        label.append(span, box);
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
        this.status.textContent =
          "Preview saved in this browser. No alerts will be sent.";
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
