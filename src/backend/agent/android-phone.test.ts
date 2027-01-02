import { describe, expect, it } from "vitest";
import { type AndroidPhoneQuestion, createAndroidPhone, parseDevices, parseScreenElements } from "./android-phone";
import type { ImageFitter } from "./image-reader";

const LIST = "List of devices attached\nPHONE1 device usb:1 product:x model:Pixel_7 device:y transport_id:1\n";
const node = (text: string, bounds: string, extra = "") =>
  `<node index="0" text="${text}" resource-id="" content-desc="" clickable="true" password="false"${extra} bounds="${bounds}" />`;
const XML = `<?xml version='1.0'?><hierarchy rotation="0">${node("", "[0,0][1000,2000]")}${node("Tom &amp; Ann", "[100,100][300,200]")}${node("Pay now", "[100,1000][900,1200]")}</hierarchy>UI hierchary dumped to: /dev/tty`;
const fitImage: ImageFitter = () => ({
  dataUrl: "data:image/jpeg;base64,AA==",
  width: 500,
  height: 1000,
  sourceWidth: 1000,
  sourceHeight: 2000,
});

function phone(options: { devices?: string; answer?: (question: AndroidPhoneQuestion) => boolean } = {}) {
  const calls: string[] = [];
  const asked: Array<string | null> = [];
  const android = createAndroidPhone(fitImage, async (args) => {
    if (args[0] === "devices") return Buffer.from(options.devices ?? LIST);
    calls.push(args.slice(2).join(" "));
    return Buffer.from(args.includes("uiautomator") ? XML : "ok");
  });
  const run = async (args: unknown) => {
    const result = await android.run(args, async (question) => {
      asked.push(question.button);
      return options.answer?.(question) ?? true;
    });
    const first = result.contentItems[0];
    return { ok: result.success, text: first?.type === "inputText" ? first.text : "" };
  };
  return { run, calls, asked };
}

describe("android phone", () => {
  it("reads the devices and the screen elements, and hides a password", () => {
    expect(parseDevices(LIST)).toEqual([{ id: "PHONE1", state: "device", name: "Pixel 7" }]);
    const secret = node("hunter2", "[0,0][10,10]").replace('password="false"', 'password="true"');
    expect(parseScreenElements(XML + secret).map(({ label }) => label)).toEqual([
      "(button)",
      "Tom & Ann",
      "Pay now",
      "(password field)",
    ]);
  });

  it("gives element positions in image pixels and taps in phone pixels", async () => {
    const { run, calls } = phone();
    expect((await run({ action: "tap", x: 1, y: 1 })).text).toBe("Use screen first.");
    expect((await run({ action: "screen" })).text).toContain("100,75 Tom & Ann");
    await run({ action: "tap", x: 100, y: 75 });
    expect(calls.at(-1)).toBe("shell input tap 200 150");
    expect((await run({ action: "tap", x: 100, y: 1000 })).ok).toBe(false);
  });

  it("does nothing on the phone when the person says no", async () => {
    const { run, calls } = phone({ answer: () => false });
    for (const action of ["screen", "list_apps"]) expect((await run({ action })).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("asks again before it taps a button that pays, and does not tap after a no", async () => {
    const { run, calls, asked } = phone({ answer: ({ button }) => button === null });
    await run({ action: "screen" });
    const before = calls.length;
    expect((await run({ action: "tap", x: 250, y: 550 })).ok).toBe(false);
    expect(asked.at(-1)).toBe("Pay now");
    expect(calls).toHaveLength(before);
  });

  it("keeps typed text and app names out of the phone's shell", async () => {
    const { run, calls } = phone();
    await run({ action: "type", text: "it's $(reboot); ok" });
    expect(calls).toEqual(["shell input text 'it'\\''s%s$(reboot);%sok'"]);
    for (const input of [
      { action: "type", text: "a\nreboot" },
      { action: "open_app", app: "com.a; reboot" },
      { action: "shell", text: "reboot" },
    ])
      expect((await run(input)).ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("names the devices when there are several, and explains a phone that is not trusted", async () => {
    expect((await phone({ devices: `${LIST}PHONE2 device model:B\n` }).run({ action: "screen" })).text).toContain(
      "PHONE2 (B)",
    );
    expect((await phone({ devices: "List\nPHONE1 unauthorized\n" }).run({ action: "screen" })).text).toContain(
      "accept on the phone",
    );
    expect((await phone({ devices: "List\n" }).run({ action: "screen" })).ok).toBe(false);
  });
});
