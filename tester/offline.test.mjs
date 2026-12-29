import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workerPath = process.env.SW_SOURCE || path.join(root, "sw.js");

async function text(file) {
  return fs.readFile(file, "utf8");
}

function keyOf(request) {
  const raw = typeof request === "string" ? request : request.url;
  return new URL(raw, "https://example.test/").href;
}

class FakeCache {
  constructor(fetchImpl) {
    this.fetchImpl = fetchImpl;
    this.entries = new Map();
  }

  async match(request, options = {}) {
    const wanted = keyOf(request);
    let response = this.entries.get(wanted);
    if (!response && options.ignoreSearch) {
      const withoutQuery = new URL(wanted).href.split("?")[0];
      for (const [key, value] of this.entries) {
        if (key.split("?")[0] === withoutQuery) {
          response = value;
          break;
        }
      }
    }
    return response?.clone() ?? undefined;
  }

  async put(request, response) {
    this.entries.set(keyOf(request), response.clone());
  }

  async addAll(urls) {
    for (const url of urls) {
      const response = await this.fetchImpl(url);
      if (!response.ok) throw new Error("addAll failed for " + url);
      await this.put(url, response);
    }
  }
}

class FakeCaches {
  constructor(fetchImpl = async () => new Response("ok")) {
    this.fetchImpl = fetchImpl;
    this.stores = new Map();
  }

  async open(name) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache(this.fetchImpl));
    return this.stores.get(name);
  }

  async keys() {
    return [...this.stores.keys()];
  }

  async delete(name) {
    return this.stores.delete(name);
  }

  async match(request) {
    for (const cache of this.stores.values()) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    return undefined;
  }
}

async function loadWorker({ caches, fetchImpl = async () => new Response("network") } = {}) {
  const listeners = new Map();
  const worker = await text(workerPath);
  const context = {
    self: {
      addEventListener(type, listener) {
        listeners.set(type, listener);
      },
      registration: { scope: "https://example.test/" },
      clients: { claim: async () => {} },
      skipWaiting: async () => {}
    },
    caches: caches || new FakeCaches(fetchImpl),
    fetch: fetchImpl,
    URL,
    Response,
    Headers,
    setTimeout,
    clearTimeout,
    location: { origin: "https://example.test" },
    console
  };
  vm.runInNewContext(worker, context, { filename: workerPath });
  return listeners;
}

async function loadAppName() {
  const sw = await text(workerPath);
  const match = sw.match(/const APP = ["']([^"']+)["']/);
  assert.ok(match, "sw.js must declare APP");
  return match[1];
}

async function dispatch(listeners, type, event) {
  let pending;
  let responsePromise;
  listeners.get(type)({
    ...event,
    waitUntil(promise) {
      pending = promise;
    },
    respondWith(promise) {
      responsePromise = promise;
    }
  });
  return {
    response: responsePromise ? await responsePromise : undefined,
    complete: pending ? await pending : undefined
  };
}

function request(url, { range, navigate = false } = {}) {
  return {
    method: "GET",
    url,
    mode: navigate ? "navigate" : "same-origin",
    headers: new Headers(range ? { range } : {})
  };
}

async function body(response) {
  return Buffer.from(await response.arrayBuffer());
}

test("SKALL contains every app file and every local script loaded by index.html", async () => {
  const sw = await text(path.join(root, "sw.js"));
  const index = await text(path.join(root, "index.html"));
  const match = sw.match(/const SKALL = (\[[^;]+\]);/);
  assert.ok(match, "sw.js must declare SKALL");
  const skall = JSON.parse(match[1]);
  for (const file of skall) {
    await fs.access(path.join(root, file === "./" ? "." : file));
  }

  const fag = (await fs.readdir(path.join(root, "fag")))
    .filter(file => file.endsWith(".js"))
    .map(file => "fag/" + file);
  for (const file of fag) assert.ok(skall.includes(file), "SKALL manglar " + file);

  const staticScripts = [...index.matchAll(/<script[^>]+src=["']([^"']+)["']/g)]
    .map(match => match[1]);
  const dynamicScripts = [...index.matchAll(/\blast\((["'])([^"']+)\1/g)]
    .map(match => match[2]);
  const fagScripts = [...index.matchAll(/var FAG=\{([^}]+)\}/g)]
    .flatMap(match => [...match[1].matchAll(/:\s*["']([^"']+)["']/g)].map(item => item[1]));
  for (const file of [...new Set([...staticScripts, ...dynamicScripts, ...fagScripts])]) {
    assert.ok(!/^(?:https?:)?\/\//.test(file), "ekstern skriptfil i index.html: " + file);
    await fs.access(path.join(root, file));
    assert.ok(skall.includes(file), "SKALL manglar skriptet " + file);
  }
});

test("manifest icons exist", async () => {
  const manifest = JSON.parse(await text(path.join(root, "manifest.webmanifest")));
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) await fs.access(path.join(root, icon.src));
});

test("audio ranges return exact bytes and Content-Range", async () => {
  const caches = new FakeCaches();
  const audio = await caches.open("lyd-betong");
  const bytes = Buffer.from("0123456789");
  await audio.put("https://example.test/lyd/betong/test.mp3", new Response(bytes));
  const listeners = await loadWorker({ caches });
  const cases = [
    ["bytes=0-3", "0123", "bytes 0-3/10", 206],
    ["bytes=3-5", "345", "bytes 3-5/10", 206],
    ["bytes=-3", "789", "bytes 7-9/10", 206],
    ["bytes=7-", "789", "bytes 7-9/10", 206],
    ["bytes=8-99", "89", "bytes 8-9/10", 206],
    ["bytes=-99", "0123456789", "bytes 0-9/10", 206],
    ["bytes=10-", "", "bytes */10", 416],
    ["bytes=11-12", "", "bytes */10", 416]
  ];
  for (const [range, expected, contentRange, status] of cases) {
    const { response } = await dispatch(listeners, "fetch", {
      request: request("https://example.test/lyd/betong/test.mp3", { range })
    });
    assert.equal(response.status, status, range);
    assert.equal(response.headers.get("Content-Range"), contentRange, range);
    assert.deepEqual((await body(response)).toString(), expected, range);
    if (status === 206) {
      assert.equal(response.headers.get("Content-Length"), String(expected.length), range);
      assert.equal(response.headers.get("Accept-Ranges"), "bytes", range);
    }
  }
});

test("activate removes old app caches but keeps the current app and audio caches", async () => {
  const appName = await loadAppName();
  const caches = new FakeCaches();
  await caches.open("rs-app-v9");
  await caches.open(appName);
  await caches.open("lyd-betong");
  const listeners = await loadWorker({ caches });
  await dispatch(listeners, "activate", {});
  assert.deepEqual(await caches.keys(), [appName, "lyd-betong"]);
});

test("install caches the whole app and serves every cached file offline", async () => {
  const appName = await loadAppName();
  let online = true;
  const fetchImpl = async url => {
    if (!online) throw new Error("offline");
    const absolute = new URL(url, "https://example.test/").href;
    return new Response("cached:" + absolute, { status: 200 });
  };
  const caches = new FakeCaches(fetchImpl);
  const listeners = await loadWorker({ caches, fetchImpl });
  await dispatch(listeners, "install", {});
  assert.ok((await caches.keys()).includes(appName));
  online = false;

  const sw = await text(workerPath);
  const skall = JSON.parse(sw.match(/const SKALL = (\[[^;]+\]);/)[1]);
  for (const file of skall) {
    const url = file === "./" ? "https://example.test/" : "https://example.test/" + file;
    const { response } = await dispatch(listeners, "fetch", {
      request: request(url, { navigate: file === "./" })
    });
    assert.equal(response.status, 200, file);
    const expectedFile = file === "./" ? "index.html" : file;
    assert.equal(
      (await body(response)).toString(),
      "cached:https://example.test/" + expectedFile,
      file
    );
  }
});

test("a cached app navigation is served when the network is offline", async () => {
  const appName = await loadAppName();
  const fetchImpl = async () => {
    throw new Error("offline");
  };
  const caches = new FakeCaches(fetchImpl);
  const app = await caches.open(appName);
  await app.put("index.html", new Response("cached app"));
  const listeners = await loadWorker({ caches, fetchImpl });
  const { response } = await dispatch(listeners, "fetch", {
    request: request("https://example.test/", { navigate: true })
  });
  assert.equal(response.status, 200);
  assert.equal((await body(response)).toString(), "cached app");
});
