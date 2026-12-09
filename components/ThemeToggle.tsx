'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

// shortcut: the saved theme is applied after hydration, so a dark user sees one light frame; move to an inline head script if it bothers anyone.
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem('theme');
    setDark(saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  return (
    <button
      type="button"
      className="btn sm ghost"
      style={{ color: 'rgba(255,255,255,.8)' }}
      aria-label="تبديل الثيم"
      onClick={() => { localStorage.setItem('theme', dark ? 'light' : 'dark'); setDark(!dark); }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
