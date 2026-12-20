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
