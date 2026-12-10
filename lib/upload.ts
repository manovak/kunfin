// Sends a file to kunfin (app/(app)/files/route.ts) at the path its prepare step gave. true: it was stored.
export async function sendFile(path: string, file: Blob): Promise<boolean> {
  try {
    const sent = await fetch(`/files?path=${encodeURIComponent(path)}`, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
    return sent.ok;
  } catch {
    return false;
  }
}
