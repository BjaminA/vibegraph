export async function main(email) {
  let requestCode,
    checkCode,
    Client;
  try {
    ({
      requestCode,
      checkCode,
    } = await import("@acme/util"));
    const { createRequire } = await import("node:module");
    ({ Client } = createRequire(import.meta.url)("@acme/client"));
  } catch (err) {
    if (err?.code !== "ERR_MODULE_NOT_FOUND") throw err;
    return null;
  }
  requestCode(email);
  return [checkCode, new Client()];
}
