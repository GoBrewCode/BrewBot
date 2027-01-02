import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { DynamicToolResult } from "../protocol";
import type { ImageFitter } from "./image-reader";

export const ANDROID_PHONE_TOOL = "android_phone";

const KEYS = {
  back: "KEYCODE_BACK",
  home: "KEYCODE_HOME",
  recent_apps: "KEYCODE_APP_SWITCH",
  enter: "KEYCODE_ENTER",
  delete: "KEYCODE_DEL",
  wake: "KEYCODE_WAKEUP",
} as const;
const KEY_NAMES = ["back", "home", "recent_apps", "enter", "delete", "wake"] as const;

export const androidPhoneToolShape = {
  action: z.enum(["devices", "screen", "tap", "long_press", "swipe", "type", "key", "list_apps", "open_app"]),
  device: z.string().max(200).optional().describe("A device id from devices, if several."),
  x: z.number().min(0).max(20_000).optional().describe("Pixels in the last screen image."),
  y: z.number().min(0).max(20_000).optional(),
  toX: z.number().min(0).max(20_000).optional().describe("swipe: the end."),
  toY: z.number().min(0).max(20_000).optional(),
  text: z.string().min(1).max(1_000).optional().describe("type: plain ASCII, one line."),
  key: z.enum(KEY_NAMES).optional(),
  app: z.string().max(200).optional().describe("open_app: a package name from list_apps."),
};

export const androidPhoneToolSchema = z.strictObject(androidPhoneToolShape);

export type AdbRunner = (args: readonly string[], signal: AbortSignal | undefined) => Promise<Buffer>;

export type AndroidPhoneQuestion = { phone: string; button: string | null };

export interface AndroidPhone {
  run(
    args: unknown,
    allow: (question: AndroidPhoneQuestion & { device: string }) => Promise<boolean>,
    signal?: AbortSignal,
  ): Promise<DynamicToolResult>;
}

interface ScreenElement {
  label: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Screen {
  scale: number;
  width: number;
  height: number;
  elements: ScreenElement[];
}

const TIMEOUT_MS = 20_000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_ELEMENTS = 150;
const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/u;
const PRINTABLE_ASCII = /^[\x20-\x7e]+$/u;
const RISKY_LABEL =
  /\b(?:pay|buy|purchase|order|checkout|subscribe|transfer|send|post|publish|share|delete|remove|erase|reset|uninstall|install|confirm|call)\b|thanh toán|mua|đặt hàng|chuyển tiền|gửi|đăng|xóa|xoá|gỡ|cài đặt|xác nhận|gọi/iu;

const ADB_MISSING =
  "This computer has no adb. Ask the person to install Android platform-tools, turn on USB debugging on the phone and connect it. Do not install it without their consent.";
const NO_PHONE =
  "No Android phone is connected. Ask the person to turn on USB debugging (Settings > Developer options), connect the phone with a cable and accept the question on the phone.";
const NOT_ALLOWED = "The person did not allow this on the phone. Do not try it in another way; tell the person.";

class AndroidPhoneError extends Error {}

function adbPath(): string {
  const name = process.platform === "win32" ? "adb.exe" : "adb";
  const sdks = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    join(homedir(), "Library", "Android", "sdk"),
    join(homedir(), "Android", "Sdk"),
    process.env.LOCALAPPDATA === undefined ? undefined : join(process.env.LOCALAPPDATA, "Android", "Sdk"),
  ].flatMap((sdk) => (sdk ? [join(sdk, "platform-tools", name)] : []));
  return (
    [...sdks, "/opt/homebrew/bin/adb", "/usr/local/bin/adb", "/usr/bin/adb"].find((path) => existsSync(path)) ?? name
  );
}

const runAdb: AdbRunner = (args, signal) =>
  new Promise((resolve, reject) => {
    execFile(
      adbPath(),
      [...args],
      { encoding: "buffer", maxBuffer: MAX_OUTPUT_BYTES, timeout: TIMEOUT_MS, windowsHide: true, signal },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout);
        else if (error.code === "ENOENT") reject(new AndroidPhoneError(ADB_MISSING));
        else {
          const detail = stderr.toString("utf8").trim().slice(0, 300);
          reject(new AndroidPhoneError(`The phone did not do this. ${detail || "It gave no answer in time."}`));
        }
      },
    );
  });

export function parseDevices(output: string): Array<{ id: string; state: string; name: string }> {
  return output
    .split(/\r?\n/u)
    .slice(1)
    .flatMap((line) => {
      const [id, state] = line.trim().split(/\s+/u);
      if (!id || !state || id.startsWith("*")) return [];
      const model = /\bmodel:(\S+)/u.exec(line)?.[1]?.replaceAll("_", " ");
      return [{ id, state, name: model ?? id }];
    });
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function attribute(node: string, name: string): string {
  const value = new RegExp(` ${name}="([^"]*)"`, "u").exec(node)?.[1] ?? "";
  return value
    .replace(/&(?:#(\d+)|(\w+));/gu, (whole, code: string | undefined, entity: string | undefined) => {
      if (code !== undefined) return Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : "";
      return ENTITIES[entity ?? ""] ?? whole;
    })
    .replace(/\s+/gu, " ")
    .trim();
}

export function parseScreenElements(xml: string): ScreenElement[] {
  const found: ScreenElement[] = [];
  for (const [node] of xml.matchAll(/<node [^>]*>/gu)) {
    const bounds = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/u.exec(attribute(node, "bounds"));
    if (bounds === null) continue;
    const secret = attribute(node, "password") === "true";
    const clickable = attribute(node, "clickable") === "true";
    const words = secret ? "(password field)" : attribute(node, "text") || attribute(node, "content-desc");
    const label = words || (clickable ? `(${attribute(node, "resource-id").split("/").at(-1) || "button"})` : "");
    if (label === "") continue;
    const [left = 0, top = 0, right = 0, bottom = 0] = bounds.slice(1).map(Number);
    if (right <= left || bottom <= top) continue;
    found.push({ label: label.slice(0, 120), left, top, right, bottom });
  }
  return found;
}

function labelsAt(screen: Screen, x: number, y: number): string[] {
  const area = (element: ScreenElement) => (element.right - element.left) * (element.bottom - element.top);
  return screen.elements
    .filter((element) => x >= element.left && x <= element.right && y >= element.top && y <= element.bottom)
    .filter((element) => area(element) < (screen.width * screen.height) / 4)
    .sort((a, b) => area(a) - area(b))
    .map((element) => element.label);
}

const reply = (text: string): DynamicToolResult => ({ success: true, contentItems: [{ type: "inputText", text }] });
const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

function needed<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new AndroidPhoneError(`This action needs ${name}.`);
  return value;
}

export function createAndroidPhone(fitImage: ImageFitter, adb: AdbRunner = runAdb): AndroidPhone {
  const screens = new Map<string, Screen>();

  async function run(
    input: z.infer<typeof androidPhoneToolSchema>,
    allow: Parameters<AndroidPhone["run"]>[1],
    signal: AbortSignal | undefined,
  ): Promise<DynamicToolResult> {
    const devices = parseDevices((await adb(["devices", "-l"], signal)).toString("utf8"));
    if (input.action === "devices") return reply(devices.length === 0 ? NO_PHONE : JSON.stringify(devices));
    const ready = devices.filter((device) => device.state === "device");
    const wanted = input.device === undefined ? devices : devices.filter((device) => device.id === input.device);
    if (wanted.some((device) => device.state === "unauthorized") && !wanted.some((device) => device.state === "device"))
      throw new AndroidPhoneError("The phone does not trust this computer yet. Ask the person to accept on the phone.");
    if (ready.length === 0) throw new AndroidPhoneError(NO_PHONE);
    if (input.device === undefined && ready.length > 1)
      throw new AndroidPhoneError(`Choose a device: ${ready.map(({ id, name }) => `${id} (${name})`).join(", ")}.`);
    const device = ready.find(({ id }) => input.device === undefined || id === input.device);
    if (!device) throw new AndroidPhoneError("That device is not connected.");
    if (!(await allow({ device: device.id, phone: device.name, button: null })))
      throw new AndroidPhoneError(NOT_ALLOWED);

    const shell = (command: string) => adb(["-s", device.id, "shell", command], signal);
    const point = (x: number | undefined, y: number | undefined): { x: number; y: number; screen: Screen } => {
      const screen = screens.get(device.id);
      if (!screen) throw new AndroidPhoneError("Use screen first.");
      const at = { x: Math.round(needed(x, "x") * screen.scale), y: Math.round(needed(y, "y") * screen.scale) };
      if (at.x >= screen.width || at.y >= screen.height)
        throw new AndroidPhoneError("The point is outside the screen image.");
      return { ...at, screen };
    };

    switch (input.action) {
      case "screen": {
        const image = fitImage(await adb(["-s", device.id, "exec-out", "screencap", "-p"], signal));
        if (typeof image === "string") throw new AndroidPhoneError("The phone gave no screen image. Is it unlocked?");
        const dump = await adb(["-s", device.id, "exec-out", "uiautomator", "dump", "/dev/tty"], signal).catch(
          () => null,
        );
        const elements = dump === null ? [] : parseScreenElements(dump.toString("utf8"));
        const scale = image.sourceWidth / image.width;
        screens.set(device.id, { scale, width: image.sourceWidth, height: image.sourceHeight, elements });
        const lines = elements.slice(0, MAX_ELEMENTS).map((element) => {
          const x = Math.round((element.left + element.right) / 2 / scale);
          const y = Math.round((element.top + element.bottom) / 2 / scale);
          return `${x},${y} ${element.label}`;
        });
        const list =
          lines.length === 0
            ? "The phone gave no element list; use the image."
            : `Elements (x,y label):\n${lines.join("\n")}`;
        return {
          success: true,
          contentItems: [
            { type: "inputText", text: `${device.name}, image ${image.width}x${image.height}. ${list}` },
            { type: "inputImage", imageUrl: image.dataUrl },
          ],
        };
      }
      case "tap":
      case "long_press": {
        const { x, y, screen } = point(input.x, input.y);
        const button = labelsAt(screen, x, y).find((label) => RISKY_LABEL.test(label));
        if (button !== undefined && !(await allow({ device: device.id, phone: device.name, button })))
          throw new AndroidPhoneError(NOT_ALLOWED);
        await shell(input.action === "tap" ? `input tap ${x} ${y}` : `input swipe ${x} ${y} ${x} ${y} 800`);
        return reply("Done. Use screen to see the result.");
      }
      case "swipe": {
        const from = point(input.x, input.y);
        const to = point(input.toX, input.toY);
        await shell(`input swipe ${from.x} ${from.y} ${to.x} ${to.y} 300`);
        return reply("Done. Use screen to see the result.");
      }
      case "type": {
        const text = needed(input.text, "text");
        if (!PRINTABLE_ASCII.test(text))
          throw new AndroidPhoneError("Android can type only plain ASCII text on one line this way.");
        await shell(`input text ${quoted(text.replaceAll(" ", "%s"))}`);
        return reply("Typed into the selected field. Use screen to check it.");
      }
      case "key":
        await shell(`input keyevent ${KEYS[needed(input.key, "key")]}`);
        return reply("Done. Use screen to see the result.");
      case "list_apps": {
        const packages = (await shell("pm list packages -3")).toString("utf8");
        return reply(packages.replace(/^package:/gmu, "").trim() || "No installed apps.");
      }
      case "open_app": {
        const app = needed(input.app, "app");
        if (!PACKAGE_NAME.test(app))
          throw new AndroidPhoneError("app must be a package name, such as com.example.app.");
        const output = (await shell(`monkey -p ${app} -c android.intent.category.LAUNCHER 1`)).toString("utf8");
        if (output.includes("No activities found")) throw new AndroidPhoneError("The phone has no such app.");
        return reply("Opened. Use screen to see it.");
      }
    }
  }

  return {
    async run(args, allow, signal) {
      try {
        return await run(androidPhoneToolSchema.parse(args), allow, signal);
      } catch (error) {
        if (!(error instanceof AndroidPhoneError) && !(error instanceof z.ZodError)) throw error;
        const text = error instanceof z.ZodError ? z.prettifyError(error) : error.message;
        return { success: false, contentItems: [{ type: "inputText", text }] };
      }
    },
  };
}
