"use client";

import { useState } from "react";

export function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this project link:", window.location.href);
    }
  }

  return <button className="button button-quiet" type="button" onClick={() => void copyLink()}>{copied ? "Link copied ✓" : "Copy project link ↗"}</button>;
}
