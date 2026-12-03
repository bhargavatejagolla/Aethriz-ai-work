"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/language";

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "CODE",
  "PRE",
  "TEXTAREA",
  "SELECT",
  "OPTION",
  "SVG",
]);

const CACHE_PREFIX = "aethriz_tr_cache_";
const memCache = new Map<string, Record<string, string>>();
const inflightRequests = new Map<string, Promise<Record<string, string>>>();

function loadCache(lang: string): Record<string, string> {
  const existing = memCache.get(lang);
  if (existing) return existing;
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${lang}`);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    memCache.set(lang, parsed);
    return parsed;
  } catch {
    return {};
  }
}

function saveCache(lang: string, cache: Record<string, string>): void {
  memCache.set(lang, cache);
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${CACHE_PREFIX}${lang}`, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

async function translateBatch(texts: string[], targetLang: string): Promise<Record<string, string>> {
  const key = `${targetLang}:${texts.join("|")}`;
  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const task = (async () => {
    const result: Record<string, string> = {};
    const chunkSize = 60;
    const chunks: string[][] = [];
    for (let i = 0; i < texts.length; i += chunkSize) {
      chunks.push(texts.slice(i, i + chunkSize));
    }

    const processChunk = async (chunk: string[]) => {
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetLang, texts: chunk }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { translations?: Record<string, string> };
        if (data?.translations) {
          Object.assign(result, data.translations);
        }
      } catch {
        // ignore network errors
      }
    };

    const concurrency = 2;
    for (let i = 0; i < chunks.length; i += concurrency) {
      await Promise.all(chunks.slice(i, i + concurrency).map(processChunk));
    }
    return result;
  })();

  inflightRequests.set(key, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(key);
  }
}

const PUBLIC_ENGLISH_ROUTES = new Set([
  "/",
  "/login",
  "/register",
  "/register/doctor",
  "/signup",
  "/signup/doctor",
  "/contact",
  "/join-team",
]);

export default function LanguageTranslator() {
  const [language] = useLanguage();
  const pathname = usePathname();
  const originalsRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeLangRef = useRef<string>("en");

  useEffect(() => {
    const isPublicRoute = PUBLIC_ENGLISH_ROUTES.has(pathname || "/");
    const effectiveLang = isPublicRoute ? "en" : language;
    activeLangRef.current = effectiveLang;
    document.documentElement.lang = effectiveLang || "en";

    const collectTextNodes = (): Text[] => {
      const nodes: Text[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
          if (parent.closest("[data-no-translate]")) return NodeFilter.FILTER_REJECT;
          const val = node.nodeValue || "";
          if (!val.trim() || /^[\d\s.,:%/+\-–—·•₹$€£°()[\]]+$/.test(val.trim())) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let current = walker.nextNode();
      while (current) {
        nodes.push(current as Text);
        current = walker.nextNode();
      }
      return nodes;
    };

    const runTranslation = async () => {
      const targetLang = activeLangRef.current;
      const textNodes = collectTextNodes();

      if (targetLang === "en") {
        for (const node of textNodes) {
          const orig = originalsRef.current.get(node);
          if (orig !== undefined && node.nodeValue !== orig) {
            node.nodeValue = orig;
          }
        }
        return;
      }

      const cache = loadCache(targetLang);
      const missingSet = new Set<string>();

      for (const node of textNodes) {
        let orig = originalsRef.current.get(node);
        if (orig === undefined) {
          orig = node.nodeValue || "";
          originalsRef.current.set(node, orig);
        }
        const trimmed = orig.trim();
        if (!trimmed) continue;
        if (cache[trimmed]) {
          const leading = orig.match(/^\s*/)?.[0] || "";
          const trailing = orig.match(/\s*$/)?.[0] || "";
          const nextVal = `${leading}${cache[trimmed]}${trailing}`;
          if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
        } else {
          missingSet.add(trimmed);
        }
      }

      if (missingSet.size > 0) {
        const fetched = await translateBatch(Array.from(missingSet), targetLang);
        if (activeLangRef.current !== targetLang) return;
        const merged = { ...cache, ...fetched };
        saveCache(targetLang, merged);

        for (const node of collectTextNodes()) {
          const orig = originalsRef.current.get(node) ?? node.nodeValue ?? "";
          if (!originalsRef.current.has(node)) originalsRef.current.set(node, orig);
          const trimmed = orig.trim();
          if (merged[trimmed]) {
            const leading = orig.match(/^\s*/)?.[0] || "";
            const trailing = orig.match(/\s*$/)?.[0] || "";
            const nextVal = `${leading}${merged[trimmed]}${trailing}`;
            if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
          }
        }
      }
    };

    const scheduleTranslation = (delay = 60) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void runTranslation();
      }, delay);
    };

    // Apply cached translations immediately on language or route change
    void runTranslation();
    scheduleTranslation(40);

    const observer = new MutationObserver(() => {
      if (activeLangRef.current !== "en") {
        scheduleTranslation(80);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [language, pathname]);

  return null;
}
