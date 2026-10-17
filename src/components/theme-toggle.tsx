"use client";

import { useEffect, useState } from "react";

const storageKey = "archfolio-theme";

function getPreferredTheme() {
  const savedTheme = window.localStorage.getItem(storageKey);
  if (savedTheme === "light" || savedTheme === "dark") return savedTheme;

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(
    () => typeof window !== "undefined" && getPreferredTheme() === "dark",
  );

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
  }, [isDark]);

  function toggleTheme() {
    const theme = isDark ? "light" : "dark";
    window.localStorage.setItem(storageKey, theme);
    setIsDark(theme === "dark");
  }

  return (
    <label className="theme-toggle" title="Toggle dark mode">
      <input
        type="checkbox"
        checked={isDark}
        onChange={toggleTheme}
        aria-label="Use dark mode"
      />
      <span className="theme-toggle-track" aria-hidden="true">
        <span className="theme-toggle-thumb">{isDark ? "☾" : "☀"}</span>
      </span>
      <span className="theme-toggle-label">Dark mode</span>
    </label>
  );
}
