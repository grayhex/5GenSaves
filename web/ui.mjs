export const $ = (selector, root = document) => root.querySelector(selector);
export const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[ch],
  );
export function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  return node;
}
export function getPreference(key) {
  try {
    return localStorage.getItem(`5gensaves-${key}`);
  } catch {
    return null;
  }
}
export function setPreference(key, value) {
  try {
    localStorage.setItem(`5gensaves-${key}`, value);
  } catch {}
}
