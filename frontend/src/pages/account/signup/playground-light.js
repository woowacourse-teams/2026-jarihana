import { useEffect, useState } from "react";

const night = {
  skyTop: "#193446",
  skyMiddle: "#416073",
  horizon: "#89a5a7",
  hillFar: "#637f88",
  hillNear: "#476571",
  trees: "#2f5059",
  grass: "#43635f",
  ground: "#525e60",
  path: "#6a7675",
  shadow: "#273e46",
  starOpacity: 0.95,
  lampGlow: 0.95,
  sunOpacity: 0,
  moonOpacity: 1,
  celestialX: 0.77,
  celestialY: 0.18
};

const dawn = {
  skyTop: "#587e91",
  skyMiddle: "#a8b7b3",
  horizon: "#ffcfaa",
  hillFar: "#96a7a6",
  hillNear: "#788f94",
  trees: "#5a7979",
  grass: "#829381",
  ground: "#a79887",
  path: "#c1ad96",
  shadow: "#526c72",
  starOpacity: 0.13,
  lampGlow: 0.48,
  sunOpacity: 0.75,
  moonOpacity: 0,
  celestialX: 0.88,
  celestialY: 0.38
};

const day = {
  skyTop: "#527f9f",
  skyMiddle: "#97c0ca",
  horizon: "#eee1bf",
  hillFar: "#a4bbc0",
  hillNear: "#83a4a5",
  trees: "#54827f",
  grass: "#90aa85",
  ground: "#c9b495",
  path: "#e2caab",
  shadow: "#637b80",
  starOpacity: 0,
  lampGlow: 0,
  sunOpacity: 1,
  moonOpacity: 0,
  celestialX: 0.73,
  celestialY: 0.16
};

const goldenHour = {
  skyTop: "#627f8c",
  skyMiddle: "#d99c87",
  horizon: "#ffce90",
  hillFar: "#b3a494",
  hillNear: "#8f9189",
  trees: "#687c76",
  grass: "#968f70",
  ground: "#c09879",
  path: "#dcad83",
  shadow: "#696d66",
  starOpacity: 0,
  lampGlow: 0.22,
  sunOpacity: 0.95,
  moonOpacity: 0,
  celestialX: 0.84,
  celestialY: 0.38
};

const twilight = {
  skyTop: "#314e63",
  skyMiddle: "#758c93",
  horizon: "#f2b39a",
  hillFar: "#879999",
  hillNear: "#677d82",
  trees: "#496768",
  grass: "#667b73",
  ground: "#7e7b70",
  path: "#a19484",
  shadow: "#40575c",
  starOpacity: 0.45,
  lampGlow: 0.78,
  sunOpacity: 0,
  moonOpacity: 0.35,
  celestialX: 0.86,
  celestialY: 0.3
};

const stops = [
  [0, night],
  [4.75, night],
  [5.75, { ...dawn, sunOpacity: 0 }],
  [6.5, dawn],
  [9, day],
  [15.5, day],
  [17.75, goldenHour],
  [18.75, { ...twilight, moonOpacity: 0 }],
  [19, twilight],
  [20.5, night],
  [24, night]
];

function mixColor(from, to, fraction) {
  const channels = [1, 3, 5].map((offset) => {
    const start = Number.parseInt(from.slice(offset, offset + 2), 16);
    const end = Number.parseInt(to.slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * fraction)
      .toString(16)
      .padStart(2, "0");
  });
  return "#" + channels.join("");
}

function localMinute(date) {
  return date.getHours() * 60 + date.getMinutes();
}

function lightAtMinute(minute) {
  const hour = minute / 60;
  const next = stops.findIndex(([time]) => time > hour);
  const [start, from] = stops[next - 1];
  const [end, to] = stops[next];
  const t = (hour - start) / (end - start);
  const blend = t * t * (3 - 2 * t);
  const period = hour < 5 || hour >= 20 ? "night" : hour < 8 ? "dawn" : hour < 17 ? "day" : "dusk";
  const light = { period };
  for (const [key, value] of Object.entries(from)) {
    light[key] =
      typeof value === "string"
        ? mixColor(value, to[key], blend)
        : value + (to[key] - value) * blend;
  }
  return light;
}

export function playgroundLightAt(date) {
  return lightAtMinute(localMinute(date));
}

export function usePlaygroundLight() {
  const [light, setLight] = useState(() => playgroundLightAt(new Date()));
  useEffect(() => {
    let timer;
    let previousMinute;
    function sync() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const now = new Date();
      const minute = localMinute(now);
      if (minute !== previousMinute) {
        previousMinute = minute;
        setLight(playgroundLightAt(now));
      }
      timer = window.setTimeout(sync, (60 - now.getSeconds()) * 1000 - now.getMilliseconds());
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);
  return light;
}
