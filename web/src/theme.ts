export type ThemeId = "dark" | "light" | "sunny" | "ocean" | "forest";

export const THEMES: { id: ThemeId; label: string; hint: string }[] = [
  { id: "dark", label: "深色", hint: "默认 · 绿松石强调" },
  { id: "light", label: "浅色", hint: "白底 · 适合演示" },
  { id: "sunny", label: "海边", hint: "沙滩暖色 · 海蓝 · 珊瑚红" },
  { id: "ocean", label: "海洋", hint: "深蓝底 · 青色强调" },
  { id: "forest", label: "森林", hint: "墨绿底 · 暖绿强调" },
];

const KEY = "ycfs-theme";

export function readTheme(): ThemeId {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "dark" || v === "light" || v === "sunny" || v === "ocean" || v === "forest") return v;
  } catch {
    /* ignore */
  }
  return "dark";
}

export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* ignore */
  }
}
