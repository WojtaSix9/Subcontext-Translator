import { describe, expect, it } from "vitest";
import { detectEpisode, orderEpisodes } from "../lib/episodes";

describe("detectEpisode", () => {
  it.each([
    ["Show.S01E03.1080p.srt", 1, 3, "SxxExx"],
    ["show s1e3.srt", 1, 3, "SxxExx"],
    ["Show - S02E10 - Title.en.srt", 2, 10, "SxxExx"],
    ["Show 1x03.srt", 1, 3, "NxNN"],
    ["Show E03.srt", null, 3, "E"],
    ["Show Episode 7.srt", null, 7, "E"],
    ["Show - 03 - Title.srt", null, 3, "dash"],
  ])("%s", (name, season, episode, method) => {
    expect(detectEpisode(name)).toMatchObject({ season, episode, method });
  });

  it("nie myli rozdzielczości z odcinkiem", () => {
    expect(detectEpisode("movie.1920x1080.srt").episode).toBeNull();
  });
  it("brak dopasowania = natural", () => {
    expect(detectEpisode("random.srt")).toMatchObject({ episode: null, method: "natural" });
  });
});

describe("orderEpisodes", () => {
  it("sortuje po sezonie i odcinku, nie leksykograficznie", () => {
    const names = ["S01E10.srt", "S01E02.srt", "S02E01.srt", "S01E01.srt"];
    expect(orderEpisodes(names).map((d) => d.name)).toEqual([
      "S01E01.srt", "S01E02.srt", "S01E10.srt", "S02E01.srt",
    ]);
  });
  it("bez dopasowań: naturalne sortowanie nazw", () => {
    expect(orderEpisodes(["b10.srt", "b2.srt", "a.srt"]).map((d) => d.name)).toEqual([
      "a.srt", "b2.srt", "b10.srt",
    ]);
  });
  it("niewykryte lądują na końcu", () => {
    expect(orderEpisodes(["extra.srt", "S01E01.srt"]).map((d) => d.name)).toEqual([
      "S01E01.srt", "extra.srt",
    ]);
  });
});
