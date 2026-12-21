import { fireEvent, render, screen } from "@testing-library/react";
import { ClubhouseMediaStack, ClubhouseMediaWidget } from "./ClubhouseMediaWidget.jsx";

test.each(["music", "youtube"])("keeps %s above the widget that arrives later without an empty slot", first => {
  function display(music, youtube) {
    return <ClubhouseMediaStack music={music && <span>음악</span>}
      youtubeAvailable={youtube} youtubeRef={node => { if (node) node.textContent = "영상"; }} />;
  }
  const { container, rerender } = render(display(first === "music", first === "youtube"));
  expect(container.querySelector(".clubhouse-media-stack").children).toHaveLength(1);
  rerender(display(true, true));
  expect([...container.querySelector(".clubhouse-media-stack").children].map(node => node.textContent))
    .toEqual(first === "music" ? ["음악", "영상"] : ["영상", "음악"]);
  rerender(display(first !== "music", first !== "youtube"));
  rerender(display(true, true));
  expect([...container.querySelector(".clubhouse-media-stack").children].map(node => node.textContent))
    .toEqual(first === "music" ? ["영상", "음악"] : ["음악", "영상"]);
});

test.each(["음악", "영상"])("%s uses the same thumbnail toggle and escape behavior", title => {
  render(<ClubhouseMediaWidget title={title} artwork={<img src="cover.png" alt="" />}>
    <button type="button">Controls</button>
  </ClubhouseMediaWidget>);
  const expand = screen.getByRole("button", { name: `${title} 위젯 펼치기` });
  expect(expand).toHaveAccessibleDescription(title === "음악" ? "아지트 음악 열기" : "유튜브 같이보기 열기");
  expect(expand.querySelector("img")).toHaveAttribute("src", "cover.png");
  expect(screen.queryByRole("button", { name: "Controls" })).toBeNull();
  fireEvent.click(expand);
  expect(screen.getByRole("button", { name: "Controls" })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(expand).toHaveFocus();
  expect(expand).toHaveAttribute("aria-expanded", "false");
});
