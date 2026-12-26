export type ThemeId = "dark" | "light" | "sunny" | "ocean" | "forest";

export const THEMES: { id: ThemeId; label: string; hint: string }[] = [
  { id: "dark", label: "深色", hint: "默认 · 绿松石强调" },
  { id: "light", label: "浅色", hint: "白底 · 适合演示" },
  { id: "sunny", label: "海边", hint: "沙滩暖色 · 海蓝 · 珊瑚红" },
  { id: "ocean", label: "海洋", hint: "深蓝底 · 青色强调" },
  { id: "forest", label: "森林", hint: "墨绿底 · 暖绿强调" },
];

const KEY = "ycfs-theme";

function isTheme(v: string | null): v is ThemeId {
  return v === "dark" || v === "light" || v === "sunny" || v === "ocean" || v === "forest";
}

export function readTheme(): ThemeId {
  try {
    // ?theme=sunny wins over the stored preference, so a link can show a theme.
    const fromUrl = new URL(window.location.href).searchParams.get("theme");
    if (isTheme(fromUrl)) {
      localStorage.setItem(KEY, fromUrl);
      return fromUrl;
    }
    const v = localStorage.getItem(KEY);
    if (isTheme(v)) return v;
  } catch {
    /* ignore */
  }
  return "sunny";
}

export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* ignore */
  }
}
