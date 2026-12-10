// A stored file (lib/data/files.ts) as the answer to its route, for the person who may see it: never kept by a shared
// cache, never read as another type than it is (it was checked when it was stored). name: shown when it is saved;
// download: saved under that name instead of opened.
export function fileResponse(file: { content: Buffer; mime_type: string }, options: { name?: string; download?: boolean } = {}): Response {
  const name = options.name ? `; filename*=UTF-8''${encodeURIComponent(options.name)}` : "";
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": file.mime_type,
      "Content-Length": String(file.content.length),
      "Content-Disposition": `${options.download ? "attachment" : "inline"}${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
