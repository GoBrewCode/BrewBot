import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createComponent } from "solid-js";
import { expect, it, vi } from "vitest";
import { WorkThreadReply } from "./WorkThread";

it("sends the reply once, keeps the text when it fails, and clears it when it is sent", async () => {
  const onSend = vi.fn<(text: string) => Promise<string | null>>().mockResolvedValue("Offline");
  render(() => createComponent(WorkThreadReply, { onSend }));
  const box = screen.getByRole("textbox", { name: "Reply in this thread" });
  fireEvent.input(box, { target: { value: " Three dishes " } });
  fireEvent.keyDown(box, { key: "Enter", isComposing: true });
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.keyDown(box, { key: "Enter" });

  expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
  expect(onSend.mock.calls).toEqual([["Three dishes"]]);
  expect(box).toHaveValue(" Three dishes ");

  onSend.mockResolvedValue(null);
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(box).toHaveValue(""));
  expect(screen.queryByRole("alert")).toBeNull();
});
