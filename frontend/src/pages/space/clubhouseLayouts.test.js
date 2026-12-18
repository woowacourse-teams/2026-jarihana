import { clubhouseLayout, readClubhouseLayout, saveClubhouseLayout } from "./clubhouseLayouts.js";

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

test.each(["a", "b", "c", "d"])("keeps a previously selected layout %s", layout => {
  localStorage.setItem("clubhouse-hud-layout", layout);
  expect(readClubhouseLayout()).toBe(layout);
});

test("starts with Christmas controls and keeps the same interaction layout as A", () => {
  expect(readClubhouseLayout()).toBe("e");
  expect(clubhouseLayout()).toEqual({ ...clubhouseLayout("a"), label: "E · 크리스마스" });
  saveClubhouseLayout("d");
  expect(readClubhouseLayout()).toBe("d");
  saveClubhouseLayout("e");
  expect(readClubhouseLayout()).toBe("e");
});

test("falls back to Christmas controls when the saved value is invalid or unavailable", () => {
  localStorage.setItem("clubhouse-hud-layout", "constructor");
  expect(readClubhouseLayout()).toBe("e");
  expect(clubhouseLayout("constructor")).toBe(clubhouseLayout("e"));
  jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  expect(readClubhouseLayout()).toBe("e");
});
