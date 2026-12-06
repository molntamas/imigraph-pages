// The service worker of Retro Life as an installed app (a Progressive Web App; round 57).
// Not part of the page: `retro_game.webapp` writes it beside the page as retro_life_sw.js, and
// app-browser.js registers it only where the page is served over http(s) (never from a file).
//
// What it does: it answers the requests for the app's own files (the page and the files beside it,
// FILES) from the network first, and keeps a copy of each answer; only when the network does not
// answer (offline) it gives that copy. So the app is always the page as it is published now: a new
// publish is seen at the next start of the app, and nothing stays stale for ever. `cache:
// "no-cache"` asks the server every time (GitHub Pages lets a browser keep a page ten minutes
// without asking; with it the server answers "unchanged" in a few bytes, or the new page).
// Every other request (other pages of the site, the watch mode's question) is left to the browser.
"use strict";

/**
 * The few things of a service worker's global scope used here (the page's type check knows the
 * DOM, not the types of a worker).
 * @typedef {{ waitUntil(promise: Promise<unknown>): void }} WaitingEvent
 * @typedef {WaitingEvent & { request: Request, respondWith(response: Promise<Response>): void }} FetchingEvent
 * @typedef {{
 *   location: Location,
 *   skipWaiting(): Promise<void>,
 *   clients: { claim(): Promise<void> },
 *   addEventListener(type: "install" | "activate", listener: (event: WaitingEvent) => void): void,
 *   addEventListener(type: "fetch", listener: (event: FetchingEvent) => void): void,
 * }} WorkerScope
 */

(function (/** @type {WorkerScope} */ worker) {
  // one cache, by one name for ever: every good answer replaces the copy before it
  const CACHE = "retro-life";
  // the app's files, beside this worker (retro_game.webapp.APP_FILES; tests/test_page.py holds the
  // two lists equal); the first is the page
  const FILES = [
    "retro_life.html",
    "retro_life.webmanifest",
    "retro_life_icon_192.png",
    "retro_life_icon_512.png",
    "retro_life_icon_maskable_512.png",
  ];
  const PAGE = FILES[0];
  // the folder of the app (where this worker lies)
  const here = new URL("./", worker.location.href);

  // The name of the app's file a request asks for, or null for any other: the page also under its
  // address without .html (GitHub Pages serves retro_life.html as retro_life), whatever follows
  // the "?" (?level=2) or the "#".
  /** @param {string} address */
  function fileOf(address) {
    const url = new URL(address);
    if (url.origin !== here.origin || !url.pathname.startsWith(here.pathname)) return null;
    const name = url.pathname.slice(here.pathname.length);
    if (name === PAGE.replace(/\.html$/, "")) return PAGE;
    return FILES.includes(name) ? name : null;
  }

  // The answer of the network, asked anew; a good one is kept (under the file's plain address).
  // It is handed on at once, while its copy is written: `keep` gets the writing, so that the worker
  // lives until it is done (the page does not wait for it).
  /** @param {RequestInfo} request @param {string} name @param {Cache} cache @param {(writing: Promise<void>) => void} keep */
  function fresh(request, name, cache, keep) {
    return fetch(request, { cache: "no-cache" }).then((reply) => {
      if (reply.ok) keep(cache.put(new URL(name, here).href, reply.clone()));
      return reply;
    });
  }

  // installed: a copy of every file at once, so that the app starts offline from now on (a file
  // that cannot be had now is simply not kept yet)
  worker.addEventListener("install", (event) => {
    /** @type {Promise<unknown>[]} */
    const writings = [];
    /** @param {Promise<void>} writing */
    const keep = (writing) => { writings.push(writing.catch(() => null)); };
    event.waitUntil(
      caches.open(CACHE)
        .then((cache) => Promise.all(FILES.map((name) => fresh(new URL(name, here).href, name, cache, keep).catch(() => null))))
        .then(() => Promise.all(writings))
        .then(() => worker.skipWaiting()),
    );
  });

  // a new worker takes over the open app at once (it does the same as the one before)
  worker.addEventListener("activate", (event) => {
    event.waitUntil(worker.clients.claim());
  });

  worker.addEventListener("fetch", (event) => {
    const request = event.request;
    const name = request.method === "GET" ? fileOf(request.url) : null;
    if (!name) return;
    /** @param {Promise<void>} writing */
    const keep = (writing) => event.waitUntil(writing.catch(() => null));
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        fresh(request, name, cache, keep).catch(() =>
          cache.match(new URL(name, here).href).then((kept) => kept || Response.error()),
        ),
      ),
    );
  });
})(/** @type {WorkerScope} */ (/** @type {unknown} */ (self)));
