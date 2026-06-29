import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = parseArgs(process.argv.slice(2));
const commandText = args.command ?? process.env.ERLANG_OTP_LS_COMMAND;
const timeoutMs = Number(args["timeout-ms"] ?? 90000);

if (!commandText) {
  throw new Error(
    'Missing language server command. Pass --command "erlang_ls --transport stdio" or set ERLANG_OTP_LS_COMMAND.',
  );
}

const commandParts = splitCommand(commandText);
if (commandParts.length === 0) {
  throw new Error("Language server command is empty.");
}

const tempRoot = await mkdtemp(path.join(os.tmpdir(), "zed-erlang-otp-ls-"));
const projectRoot = path.join(tempRoot, "sample_app");
const srcDir = path.join(projectRoot, "src");
const sourcePath = path.join(srcDir, "foo.erl");
const targetPath = path.join(srcDir, "bar.erl");
const expectedTarget = "/src/bar.erl";

await mkdir(srcDir, { recursive: true });
await writeFile(
  path.join(projectRoot, "erlang_ls.config"),
  [
    "apps_dirs:",
    '  - "."',
    "deps_dirs:",
    '  - "deps/*"',
    "include_dirs:",
    '  - "include"',
    "",
  ].join("\n"),
  "utf8",
);
await writeFile(
  sourcePath,
  [
    "-module(foo).",
    "-export([run/0]).",
    "",
    "run() ->",
    "    bar:answer().",
    "",
  ].join("\n"),
  "utf8",
);
await writeFile(
  targetPath,
  [
    "-module(bar).",
    "-export([answer/0]).",
    "",
    "answer() ->",
    "    42.",
    "",
  ].join("\n"),
  "utf8",
);

const [command, ...commandArgs] = commandParts;
const child = spawn(command, commandArgs, {
  cwd: projectRoot,
  stdio: ["pipe", "pipe", "pipe"],
  windowsHide: true,
});

let nextId = 1;
let stdout = Buffer.alloc(0);
const pending = new Map();
const stderrChunks = [];
let timeout;
let childExited = false;
const childExit = new Promise((resolve) => {
  child.on("exit", () => {
    childExited = true;
    resolve();
  });
});

child.stderr.on("data", (chunk) => {
  stderrChunks.push(chunk);
});

child.stdout.on("data", (chunk) => {
  stdout = Buffer.concat([stdout, chunk]);
  drainMessages();
});

child.on("error", (error) => {
  rejectAll(new Error(`Failed to start language server: ${error.message}`));
});

child.on("exit", (code, signal) => {
  if (pending.size === 0) {
    return;
  }

  rejectAll(
    new Error(
      `erlang_ls exited before replying (code=${code}, signal=${signal}). ${stderrText()}`,
    ),
  );
});

timeout = setTimeout(() => {
  child.kill();
  rejectAll(
    new Error(`Timed out after ${timeoutMs} ms waiting for erlang_ls. ${stderrText()}`),
  );
}, timeoutMs);

try {
  const rootUri = pathToFileURL(projectRoot).href;
  const sourceUri = pathToFileURL(sourcePath).href;

  await request("initialize", {
    processId: null,
    rootUri,
    capabilities: {},
    initializationOptions: {},
    workspaceFolders: [{ uri: rootUri, name: "sample_app" }],
  });
  notify("initialized", {});

  const text = await readFile(sourcePath, "utf8");
  notify("textDocument/didOpen", {
    textDocument: {
      uri: sourceUri,
      languageId: "erlang",
      version: 1,
      text,
    },
  });

  await sleep(3000);

  const callLine = text.split("\n").findIndex((line) => line.includes("bar:answer"));
  const callCharacter = text.split("\n")[callLine].indexOf("answer");
  const definition = await request("textDocument/definition", {
    textDocument: { uri: sourceUri },
    position: { line: callLine, character: callCharacter },
  });

  const locations = Array.isArray(definition) ? definition : definition ? [definition] : [];
  const hit = locations.find((location) =>
    normalizeUriPath(location.uri ?? "").endsWith(normalizeUriPath(expectedTarget)),
  );

  if (!hit) {
    throw new Error(`Expected definition target ${expectedTarget}, got ${JSON.stringify(definition)}`);
  }

  console.log(`definition target: ${hit.uri}`);
  console.log("erlang_ls definition smoke passed.");

  await request("shutdown", null).catch(() => undefined);
  notify("exit", {});
} finally {
  clearTimeout(timeout);
  if (!childExited) {
    child.kill();
    await Promise.race([childExit, sleep(5000)]);
  }
  await removeTempRoot(tempRoot);
}

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument: ${arg}`);
    }

    const key = arg.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for ${arg}`);
    }

    result[key] = value;
    i += 1;
  }
  return result;
}

function splitCommand(value) {
  const parts = [];
  let current = "";
  let quote = null;

  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    const next = value[i + 1];

    if (quote) {
      if (char === quote) {
        quote = null;
      } else if (char === "\\" && (next === quote || next === "\\")) {
        current += next;
        i += 1;
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
    } else if (/\s/.test(char)) {
      if (current.length > 0) {
        parts.push(current);
        current = "";
      }
    } else if (char === "\\" && (next === '"' || next === "'" || next === "\\")) {
      current += next;
      i += 1;
    } else {
      current += char;
    }
  }

  if (quote) {
    throw new Error("Unterminated quote in language server command.");
  }
  if (current.length > 0) {
    parts.push(current);
  }

  return parts;
}

function send(message) {
  const json = JSON.stringify(message);
  child.stdin.write(`Content-Length: ${Buffer.byteLength(json)}\n\n${json}`);
}

function request(method, params) {
  const id = nextId;
  nextId += 1;

  const promise = new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
  });
  send({ jsonrpc: "2.0", id, method, params });
  return promise;
}

function notify(method, params) {
  send({ jsonrpc: "2.0", method, params });
}

function drainMessages() {
  while (true) {
    const lfHeaderEnd = stdout.indexOf("\n\n");
    const crlfHeaderEnd = stdout.indexOf("\r\n\r\n");
    const headerEnd =
      crlfHeaderEnd !== -1 && (lfHeaderEnd === -1 || crlfHeaderEnd < lfHeaderEnd)
        ? crlfHeaderEnd
        : lfHeaderEnd;

    if (headerEnd === -1) {
      return;
    }

    const separatorLength = stdout[headerEnd] === 13 ? 4 : 2;
    const header = stdout.subarray(0, headerEnd).toString("latin1");
    const match = /^content-length:\s*(\d+)$/im.exec(header);
    if (!match) {
      throw new Error(`Missing Content-Length header from erlang_ls: ${header}`);
    }

    const contentLength = Number(match[1]);
    const messageStart = headerEnd + separatorLength;
    const messageEnd = messageStart + contentLength;
    if (stdout.length < messageEnd) {
      return;
    }

    const json = stdout.subarray(messageStart, messageEnd).toString("utf8");
    stdout = stdout.subarray(messageEnd);
    const message = JSON.parse(json);

    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        reject(new Error(JSON.stringify(message.error)));
      } else {
        resolve(message.result);
      }
    }
  }
}

function rejectAll(error) {
  for (const { reject } of pending.values()) {
    reject(error);
  }
  pending.clear();
}

function stderrText() {
  const text = Buffer.concat(stderrChunks).toString("utf8").trim();
  return text ? `stderr: ${text}` : "";
}

function normalizeUriPath(uri) {
  try {
    uri = decodeURI(uri);
  } catch {
    // Keep the original URI if a server returns partially escaped text.
  }
  return uri.replace(/\\/g, "/").toLowerCase();
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function removeTempRoot(root) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await rm(root, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 5 || !["EBUSY", "EPERM"].includes(error?.code)) {
        console.warn(`warning: could not remove temporary project ${root}: ${error.message}`);
        return;
      }
      await sleep(500);
    }
  }
}
