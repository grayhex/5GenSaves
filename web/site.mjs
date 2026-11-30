// GitHub Actions supplies the real repository after an owner-initiated rename.
export const REPOSITORY =
  typeof __FIVEGEN_REPOSITORY__ === "string"
    ? __FIVEGEN_REPOSITORY__
    : "grayhex/Analogue3DSaves";
export const repositoryUrl = `https://github.com/${REPOSITORY}`;
