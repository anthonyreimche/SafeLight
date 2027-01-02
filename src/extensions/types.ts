// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Public extension API types. Everything a plugin can see lives here.
// Plugins are prebuilt ESM bundles whose default/named `activate(api)` export
// receives a SafelightAPI scoped to their extension id. The shapes live in
// ./api/*; this barrel keeps `@/extensions/types` the one import path.

export * from "./api/contributions";
export * from "./api/scoped-api";
export * from "./api/store-types";
export * from "./api/native-bridge";
export * from "./api/variables";
export * from "./api/network";
export * from "./api/sockets";
export * from "./api/programs";
export * from "./api/secrets";
export * from "./api/sources";
export * from "./api/commands";
export * from "./api/git";
export * from "./api/image-models";
export * from "./api/layers";
export * from "./api/welcome";
// What a decoder throws when it has no image (api.library.registerDecoder).
export type { DecodeError, TransientDecodeError } from "./api/library";
