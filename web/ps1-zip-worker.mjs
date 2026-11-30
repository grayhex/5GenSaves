import { zipSync, strToU8 } from "fflate";
self.onmessage = ({ data }) => {
  try {
    const files = Object.fromEntries(
      data.files.map(({ path, bytes }) => [path, new Uint8Array(bytes)]),
    );
    if (data.notes)
      files["READ ME - installation and source notes.txt"] = strToU8(
        data.notes,
      );
    const bytes = zipSync(files, {
      level: 6,
      mtime: new Date("1980-01-01T00:00:00Z"),
    });
    self.postMessage({ bytes }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
