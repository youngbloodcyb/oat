// A pending node detected from paste/drop input, before it's persisted.
// File-backed drafts carry the raw File so the action layer can upload its
// bytes to object storage; URL-backed drafts are stored as-is.
export type NodeDraft =
  | { kind: "link"; url: string }
  | { kind: "text"; text: string }
  | { kind: "image"; url: string; alt: string }
  | { kind: "image"; file: File; alt: string }
  | { kind: "pdf"; file: File; name: string }
  | { kind: "pdf"; url: string; name: string };

// Text always produces a draft: an http(s) URL becomes a link, image or PDF, anything
// else becomes a plain text node.
export function detectFromText(
  text: string,
): Exclude<NodeDraft, { file: File }> {
  let parsed: URL | null = null;
  try {
    parsed = new URL(text.trim());
  } catch {}

  if (parsed && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
    if (/\.gif$/i.test(parsed.pathname)) {
      return {
        kind: "image",
        url: parsed.href,
        alt: parsed.pathname.split("/").pop() ?? "",
      };
    }
    if (parsed.pathname.toLowerCase().endsWith(".pdf")) {
      const name = decodeURIComponent(
        parsed.pathname.split("/").pop() || parsed.href,
      );
      return { kind: "pdf", url: parsed.href, name };
    }
    return { kind: "link", url: parsed.href };
  }

  return { kind: "text", text };
}

function isUntypedGif(file: File) {
  return (
    (!file.type || file.type === "application/octet-stream") &&
    /\.gif$/i.test(file.name)
  );
}

export function detectFromFile(file: File): NodeDraft | null {
  if (isUntypedGif(file)) {
    file = new File([file], file.name, {
      type: "image/gif",
      lastModified: file.lastModified,
    });
  }
  if (file.type.startsWith("image/")) {
    return { kind: "image", file, alt: file.name };
  }
  if (file.type === "application/pdf") {
    return { kind: "pdf", file, name: file.name };
  }
  return null;
}

export function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return true;
  return el.isContentEditable;
}

// Browsers may supply a still PNG alongside the original GIF or its source URL.
export function detectGifSource(data: DataTransfer, files: File[]) {
  const original = files.find(
    (file) => file.type === "image/gif" || isUntypedGif(file),
  );
  if (original) return detectFromFile(original);

  const sources = [data.getData("text/uri-list"), data.getData("text/plain")];
  const html = data.getData("text/html");
  if (html) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const images = template.content.querySelectorAll("img");
    if (images.length === 1 && !template.content.textContent?.trim()) {
      const src = images[0].getAttribute("src");
      if (src) sources.unshift(src);
    }
  }
  for (const source of sources) {
    const value = source.trim();
    if (!/\.gif(?:[?#]|$)/i.test(value) || /[\r\n]/.test(value)) continue;
    const draft = detectFromText(value);
    if (draft.kind === "image") return draft;
  }
  return null;
}
