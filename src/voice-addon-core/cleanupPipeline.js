function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

// Pass A: deterministic filler/stutter strip, repeated fragment collapse, spacing/punctuation
export function cleanupPassA(raw) {
  if (!raw) return "";
  let t = raw
    .replace(/\b(uh+|um+|er+|ah+|hmm+|like,?\s+){1,2}/gi, " ")
    .replace(/\b(\w+)(\s+\1\b)+/gi, "$1") // collapse immediate repeated words
    .replace(/\s+([,?.!:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (t.length > 0) {
    t = t.charAt(0).toUpperCase() + t.slice(1);
    if (!/[.!?]$/.test(t)) t += ".";
  }
  return t;
}

// Pass B: context-biased vocabulary matching for close mumblings
export function cleanupPassB(text, vocabList = []) {
  if (!text || !vocabList.length) return text;
  const terms = vocabList.map((s) => s.trim()).filter(Boolean);
  if (!terms.length) return text;

  return text.replace(/\b[a-zA-Z0-9.-]{3,}\b/g, (token) => {
    const low = token.toLowerCase();
    let best = token;
    let bestDist = Infinity;
    for (const term of terms) {
      const tLow = term.toLowerCase();
      if (low === tLow) return term;
      const dist = levenshtein(low, tLow);
      const maxDist = Math.max(1, Math.floor(tLow.length * 0.34));
      if (dist <= maxDist && dist < bestDist) {
        bestDist = dist;
        best = term;
      }
    }
    return best;
  });
}

// Pass C: optional local/pluggable rewrite hook constrained to cleanup only
export async function cleanupPassC(text, hookConfig = {}) {
  if (!hookConfig?.enabled || !hookConfig?.url || !text) return text;
  try {
    const res = await fetch(hookConfig.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: `Clean grammar, stutters, and punctuation only. Do NOT add facts or invent content:\n${text}`,
        stream: false
      })
    });
    if (!res.ok) return text;
    const data = await res.json();
    return (data?.response || data?.text || text).trim();
  } catch {
    return text;
  }
}

export async function runCleanupPipeline(rawText, options = {}) {
  const afterA = cleanupPassA(rawText);
  const afterB = cleanupPassB(afterA, options.vocab || []);
  const afterC = await cleanupPassC(afterB, options.hook || {});
  return {
    rawText,
    cleanedText: afterC,
    changed: afterC !== rawText
  };
}