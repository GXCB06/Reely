import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { canvasPrompt } from "./ai/tasks";
import { assistantPack, cleanVideo, shotPrompt, type VideoContent, videoSeconds, videoText } from "./video-prompts";

const video: VideoContent = {
  format: "video",
  style: "drawn",
  title: "ลูกค้ารอบิล",
  look: "simple hand-drawn stickmen on warm paper",
  cast: "A shop owner in a green apron",
  shots: [
    { source: "ai", seconds: 5, scene: "เจ้าของร้านหาบิลไม่เจอ", prompt: "The shop owner digs through a pile of paper", voiceover: "หาบิลไม่เจออีกแล้ว", onScreen: "" },
    { source: "real", seconds: 6, scene: "อัดหน้าจอออกบิล", prompt: "a phone app", voiceover: "ออกบิลในมือถือ", onScreen: "ออกบิลได้เลย" },
    { source: "ai", seconds: 4, scene: "ว่าง", prompt: "  ", voiceover: "", onScreen: "" },
  ],
  caption: "บิลไม่หายอีก",
};
const labels = { shot: (n: number, s: number) => `ช็อต ${n} (${s} วิ)`, real: "ถ่ายจริง", voice: "เสียง", onScreen: "ตัวหนังสือ", prompt: "พรอมป์" };

describe("video prompts", () => {
  it("drops AI shots with no prompt and never keeps a prompt on a real shot", () => {
    const c = cleanVideo(video);
    expect(c.shots.map((s) => [s.source, s.prompt])).toEqual([
      ["ai", "The shop owner digs through a pile of paper"],
      ["real", ""],
    ]);
    expect(videoSeconds(c)).toBe(11);
  });

  it("repeats the look and the recurring character in every prompt", () => {
    const p = shotPrompt(video, video.shots[0]);
    expect(p).toContain("digs through a pile of paper.");
    expect(p).toContain("green apron");
    expect(p).toContain("hand-drawn stickmen");
    expect(p).toContain("9:16, about 5 seconds");
    expect(shotPrompt(video, video.shots[1])).toBe("");
  });

  it("copies every shot, and the assistant pack adds the product", () => {
    const text = videoText(cleanVideo(video), labels);
    expect(text).toContain("ช็อต 2 (6 วิ) [ถ่ายจริง]\nอัดหน้าจอออกบิล\nเสียง: ออกบิลในมือถือ\nตัวหนังสือ: ออกบิลได้เลย");
    expect(text.match(/พรอมป์:/g)).toHaveLength(1);
    const pack = assistantPack(video, { name: "บัญชีออนไลน์", description: null, audience: "ร้านเล็ก" }, { ...labels, intro: "ช่วยทำวิดีโอ", product: "สินค้า", plan: "แผน" });
    expect(pack).toContain("## สินค้า\nบัญชีออนไลน์\nร้านเล็ก");
  });

  it("asks for the chosen look, and keeps the script it starts from", () => {
    const base = { refs: [], product: { name: "X", url: null, description: null, audience: null }, goal: null, note: "", page: null, instructions: "", locale: "th" };
    const p = canvasPrompt({ ...base, format: "video", video: { look: "drawn", from: { format: "script", title: "สคริปต์เดิม" } } });
    expect(p).toContain("stickmen");
    expect(p).toContain("สคริปต์เดิม");
    expect(p).not.toContain("filmable by the");
    expect(canvasPrompt({ ...base, format: "script" })).toContain("filmable by the");
  });
});
