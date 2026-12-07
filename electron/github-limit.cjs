// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// GitHub's REST API allows 60 requests an hour without sign-in. Every call to
// api.github.com goes through one gate per store: once GitHub says the limit is
// used up (or asks for a pause), the gate answers further calls itself until
// then, so the store stops spending requests that cannot succeed, and every
// caller reports the same message.

const API_HOST = "api.github.com";

const clock = (ms) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The reset of an exhausted primary limit as epoch ms, or null. */
function primaryResetMs(headers) {
  if (headers.get("x-ratelimit-remaining") !== "0") return null;
  const reset = Number(headers.get("x-ratelimit-reset"));
  return reset > 0 ? reset * 1000 : null;
}

function retryAfterMs(headers, now) {
  const seconds = Number(headers.get("retry-after"));
  return seconds > 0 ? now + seconds * 1000 : null;
}

const SECONDARY_LIMIT = /rate limit/i;

/** The sentence for a rate-limited answer, or null when it isn't one. A 403 is
 *  a limit only when GitHub says so: no requests remaining, a retry-after, or
 *  a body naming a rate limit; any other 403 (a blocked repo) is the caller's. */
function limitMessage(status, headers, now = Date.now(), body = "") {
  if (status !== 403 && status !== 429) return null;
  if (
    status === 403 &&
    headers.get("x-ratelimit-remaining") !== "0" &&
    !headers.get("retry-after") &&
    !SECONDARY_LIMIT.test(body)
  ) {
    return null;
  }
  if (headers.get("x-ratelimit-remaining") === "0") {
    const reset = primaryResetMs(headers);
    return reset
      ? `GitHub's limit for requests without sign-in is reached; try again after ${clock(reset)}.`
      : "GitHub's limit for requests without sign-in is reached; try again later.";
  }
  const after = retryAfterMs(headers, now);
  return after
    ? `GitHub is limiting requests right now; try again after ${clock(after)}.`
    : "GitHub is limiting requests right now; try again in a few minutes.";
}

/**
 * @param {{ net: { fetch: typeof fetch }, now?: () => number }} deps
 */
function createGitHubGate({ net, now = Date.now }) {
  let blockedUntil = 0;
  let blockedMessage = "";

  const hold = (until, message) => {
    blockedUntil = until;
    blockedMessage = message;
  };

  async function gatedFetch(url, init) {
    if (new URL(url).host !== API_HOST) return net.fetch(url, init);
    if (now() < blockedUntil) throw new Error(blockedMessage);
    const res = await net.fetch(url, init);
    const at = now();
    const primary = primaryResetMs(res.headers);
    const retry = retryAfterMs(res.headers, at);
    if (primary) hold(primary, limitMessage(403, res.headers, at));
    else if (retry) hold(retry, limitMessage(429, res.headers, at));
    const body = res.status === 403 ? await res.clone().text() : "";
    const message = limitMessage(res.status, res.headers, at, body);
    if (message) throw new Error(message);
    return res;
  }

  return { fetch: gatedFetch };
}

module.exports = { createGitHubGate, limitMessage };
