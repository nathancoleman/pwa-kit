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
export function guideHTML(ios, embedded) {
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
  return `<style>
 #guide ol{list-style:none;counter-reset:step;padding:0;margin:0}
 #guide li{counter-increment:step;position:relative;padding:1.1em 0 0 2.3em}
 #guide li:before{content:counter(step);border-radius:50%;background:var(--accent);color:var(--pwa-button-text,white);position:absolute;left:0;top:1.2em;font-weight:700;font-size:.85em;width:1.9em;line-height:1.9em;text-align:center}
 #guide .sample{display:flex;align-items:center;gap:.55em;margin-top:.65em;background:#89999518;border:1px solid #89999540;border-radius:12px;padding:.8em;font-size:.86em;font-weight:500}
 #guide svg{flex:none}
 #guide .choice,#guide b{display:flex;align-items:center;gap:.45em;margin-left:auto;color:var(--accent);font-weight:650}
 #guide i{margin-left:auto;border-radius:20px;background:#1d9852;min-width:32px;padding:2px}
 #guide i:after{content:"";display:block;background:white;border-radius:50%;width:16px;height:16px;margin-left:auto}
 </style><ol>${(embedded ? [open, ...steps] : steps).map(([label, detail, art]) => `<li><strong>${label}</strong><p>${detail}</p>${art}</li>`).join("")}</ol>`;
}
