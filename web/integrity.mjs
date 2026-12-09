export async function digest(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}

export class ExternalSourceError extends Error {
  constructor(url) {
    super("The external save server is unavailable.");
    this.url = url;
  }
}

export async function sourceBytes(
  url,
  { fetcher = fetch, signal, file, size, external, cache },
) {
  if (file) {
    if (!external || file.size !== size)
      throw new Error("This file does not match the catalog size.");
    return new Uint8Array(await file.arrayBuffer());
  }
  try {
    const response = await fetcher(url, { credentials: "omit", signal, cache });
    if (!response.ok) throw new Error("Download failed.");
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    if (signal?.aborted || error.name === "AbortError") throw error;
    if (external) throw new ExternalSourceError(url);
    throw new Error("The save could not be downloaded. Please retry.");
  }
}
