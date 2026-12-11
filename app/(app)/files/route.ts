import { getActor } from "@/lib/auth";
import { NoAccess, Refused } from "@/lib/data/access";
import { fileForBackup, MAX_FILE_BYTES, storeUpload } from "@/lib/data/files";
import { fileResponse } from "@/lib/file-response";

// A file for the backup: GET /files?path=<its path>, administrators only (lib/data/files.ts fileForBackup).
export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return new Response("Not signed in", { status: 401 });
  try {
    const file = await fileForBackup(actor, new URL(request.url).searchParams.get("path") ?? "");
    return file ? fileResponse(file, { download: true }) : new Response("Not found", { status: 404 });
  } catch (error) {
    if (error instanceof NoAccess) return new Response("Not found", { status: 404 });
    throw error;
  }
}

// An upload (lib/upload.ts sendFile): PUT /files?path=<the path its prepare step gave>, the file as the body. Signed
// in, and allowed to write what the path is for (lib/data/files.ts); at most 5 MB, read no further than that. A
// browser sends a PUT to another site only after asking it (CORS), which kunfin never allows, so no other site can.
export async function PUT(request: Request) {
  const actor = await getActor();
  if (!actor) return new Response("Not signed in", { status: 401 });
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) return new Response("tooBig", { status: 413 });
  const bytes = await readAtMost(request, MAX_FILE_BYTES);
  if (!bytes) return new Response("tooBig", { status: 413 });
  try {
    await storeUpload(actor, path, bytes);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof Refused) return new Response(error.code, { status: 422 });
    if (error instanceof NoAccess) return new Response("Not found", { status: 404 });
    throw error;
  }
}

// The body, or null once it is longer than max.
async function readAtMost(request: Request, max: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}
