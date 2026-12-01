# Project rules

- When `HonoRequest` rebuilds a body from a cached representation, a body cached as `FormData` must not be given the request's `Content-Type`: the `Response` has to generate its own, with a fresh multipart boundary. `FormData` is serialised again with a new boundary, so the original header would describe a boundary the bytes do not use, and the rebuilt body could not be read as a form.
