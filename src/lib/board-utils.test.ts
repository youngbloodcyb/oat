import { describe, expect, it } from "vitest";
import { detectFromFile, detectFromText, detectGifSource } from "./board-utils";

function transfer(values: Record<string, string | undefined>) {
  return { getData: (type: string) => values[type] ?? "" } as DataTransfer;
}

describe("GIF inputs", () => {
  const url = "https://example.test/loop.gif?size=small";
  const still = new File(["still"], "preview.png", { type: "image/png" });
  // Synthetic 1x1 loop alternating red and blue every 100 ms.
  const bytes = Uint8Array.from(
    atob(
      "R0lGODlhAQABAIAAAExpcf8AACH/C05FVFNDQVBFMi4wAwEAAAAh+QQFCgAAACwAAAAAAQABAAACAkwBACH5BAUKAAAALAAAAAABAAEAgExpcQAA/wICTAEAOw==",
    ),
    (c) => c.charCodeAt(0),
  );

  it("prefers the original file to a still preview and a remote URL", () => {
    const file = new File([bytes], "loop.gif", { type: "image/gif" });
    const draft = detectGifSource(transfer({ "text/plain": url }), [
      still,
      file,
    ]);
    expect(draft && "file" in draft && draft.file).toBe(file);
  });

  it("preserves both frames when the file has no MIME type", async () => {
    const draft = detectFromFile(new File([bytes], "loop.GIF"));
    if (!draft || !("file" in draft)) throw new Error("Expected a file");
    expect(draft.file.type).toBe("image/gif");
    expect(new Uint8Array(await draft.file.arrayBuffer())).toEqual(bytes);
  });

  it.each([
    { "text/html": `<img src="${url}">` },
    { "text/uri-list": url },
    { "text/plain": url },
  ])("uses the GIF source over a flattened preview", (values) => {
    expect(detectGifSource(transfer(values), [still])).toEqual({
      kind: "image",
      url,
      alt: "loop.gif",
    });
  });

  it("leaves ordinary links and rich text alone", () => {
    expect(detectFromText("https://example.test/?file=loop.gif").kind).toBe(
      "link",
    );
    expect(
      detectGifSource(
        transfer({ "text/html": `caption<img src="${url}">` }),
        [],
      ),
    ).toBeNull();
  });
});
