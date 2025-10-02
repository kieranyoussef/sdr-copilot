// server.cjs — SDR Copilot API (email-format, grounded, resilient)

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');

// OpenAI import shim (CJS/ESM friendly)
let OpenAIImport = null;
try { OpenAIImport = require('openai'); } catch { OpenAIImport = require('openai').default; }
const OpenAI = OpenAIImport.default || OpenAIImport;
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// App config
const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '2mb' }));

const PORT = process.env.PORT || 8787;
const MOCK = process.env.MOCK_LLM === 'true';
const MAX_SCRAPE_CHARS = Number(process.env.MAX_SCRAPE_CHARS || 1500);
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 800); // longer emails
const CACHE_TTL_HOURS = Number(process.env.CACHE_TTL_HOURS || 24);

// Email length (soft bounds)
const EMAIL_MIN_LINES = Number(process.env.EMAIL_MIN_LINES || 4);
const EMAIL_MAX_LINES = Number(process.env.EMAIL_MAX_LINES || 7);

// Banned buzzwords
const BANNED = [
  /innovative/i, /cutting[- ]edge/i, /state[- ]of[- ]the[- ]art/i,
  /synergy/i, /revolutionary/i, /paradigm/i, /disruptive/i,
  /industry[- ]leading/i, /best[- ]in[- ]class/i
];

console.log(`[START] PORT=${PORT} MOCK_LLM=${MOCK} API_KEY_SET=${!!process.env.OPENAI_API_KEY}`);

// Cache
const CACHE_DIR = path.join(__dirname, 'cache');
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR);

// Output schema
const Out = z.object({
  summary_bullets: z.array(z.string()).length(3),
  signals: z.array(z.object({ title: z.string(), reason: z.string() })).length(3),
  emails: z.array(z.object({ subject: z.string(), body: z.string() })).length(3),
  quality_score: z.number().min(1).max(5)
});

// Helpers
function parseJsonLoose(s = '') {
  try { return JSON.parse(s); } catch {}
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i !== -1 && j > i) {
    try { return JSON.parse(s.slice(i, j + 1)); } catch {}
  }
  throw new Error('Model did not return valid JSON');
}
const hasBanned = (txt='') => BANNED.some(rx => rx.test(txt));
const leaksSCRAPED = (txt='') => /(^|[^a-z])SCRAPED([^a-z]|$)/i.test(txt);
const lineCount = (txt='') => txt.split(/\r?\n/).filter(l => l.trim()).length;
const tooShort = (txt='') => lineCount(txt) < EMAIL_MIN_LINES;
const tooLong  = (txt='') => lineCount(txt) > EMAIL_MAX_LINES;
const looksGeneric = (txt='') => hasBanned(txt) || txt.length < 140;

function neutraliseFirstPerson(str='') {
  return str
    .replace(/\bI built\b/gi, 'our team built')
    .replace(/\bI created\b/gi, 'our team created')
    .replace(/\bI developed\b/gi, 'our team developed')
    .replace(/\bas a (student|grad|graduate)\b/gi, 'as part of a team')
    .replace(/\bI\'m\b/gi, "we're")
    .replace(/\bI am\b/gi, "we are")
    .replace(/\bI\'ve\b/gi, "we've")
    .replace(/\bI\b/g, 'we')
    .replace(/\bmy\b/gi, 'our')
    .replace(/\bme\b/gi, 'us');
}
function enforceNeutralVoice(email) {
  if (!email || !email.body) return email;
  email.body = neutraliseFirstPerson(email.body);
  return email;
}

// Scraper with 24h cache
async function scrapeSite(domain) {
  if (!domain) return '';
  const fp = path.join(CACHE_DIR, `${domain.replace(/[^a-z0-9.]+/gi, '_')}.json`);
  try {
    if (fs.existsSync(fp)) {
      const stat = fs.statSync(fp);
      if (Date.now() - stat.mtimeMs < CACHE_TTL_HOURS * 3600 * 1000) {
        const cached = JSON.parse(fs.readFileSync(fp, 'utf8'));
        return cached.text || '';
      }
    }
  } catch {}
  try {
    const res = await fetch(`https://${domain}`, { headers: { 'user-agent': 'sdr-copilot/1.0' } });
    const html = await res.text();
    const dom = new JSDOM(html);
    const text = (dom.window.document.body.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_SCRAPE_CHARS);
    fs.writeFileSync(fp, JSON.stringify({ text, at: new Date().toISOString() }), 'utf8');
    return text;
  } catch (e) {
    console.warn(`[SCRAPE] ${domain} failed: ${e.message}`);
    return '';
  }
}

// LLM call
async function callLLM({ prompt }) {
  if (MOCK) {
    return {
      summary_bullets: [
        "UK digital bank with current accounts",
        "Real-time spend insights and budgeting tools",
        "Mobile-first experience with instant controls"
      ],
      signals: [
        { title: "Open Banking", reason: "Site references 'open banking' integrations" },
        { title: "SME focus", reason: "Mentions business accounts & payouts" },
        { title: "Fraud prevention", reason: "Highlights real-time notifications" }
      ],
      emails: [
        {
          subject: "Real-time alerts in outreach",
          body: "Hi team — noticed your focus on \"instant alerts\".\nWe help fintechs mirror on-site phrasing in outbound.\nThis keeps copy specific to product language.\nTeams often see higher reply rates from day one.\nWould you be open to a 10-min slot Tue/Wed?\n\nBest,\nThe SDR Copilot Team"
        },
        {
          subject: "Personalised openers at scale",
          body: "Hi team — your site highlights \"open banking\".\nOur assistant turns public context into tailored notes & openers.\nSDRs save time and stay on-message.\nHappy to share a 2-min demo if useful.\n\nBest,\nThe SDR Copilot Team"
        },
        {
          subject: "Idea for onboarding outreach",
          body: "Hi team — given the emphasis on \"real-time notifications\",\nwe’re testing outreach that mirrors product terms and recent posts.\nIf relevant, we can pilot on 25 accounts.\nIs that worth exploring?\n\nBest,\nThe SDR Copilot Team"
        }
      ],
      quality_score: 4
    };
  }

  const messages = [
    {
      role: 'system',
      content: `
You are an SDR research assistant for UK FinTech.

Return ONLY valid JSON matching EXACTLY this schema:
{
 "summary_bullets":["","",""],
 "signals":[{"title":"","reason":""},{"title":"","reason":""},{"title":"","reason":""}],
 "emails":[{"subject":"","body":""},{"subject":"","body":""},{"subject":"","body":""}],
 "quality_score":3
}

Rules:
- Ground EVERYTHING ONLY in the SCRAPED context provided; do not add outside facts.
- If SCRAPED is empty, write useful but neutral copy without fabricating details, and do NOT output the literal word "SCRAPED".
- Voice: vendor-neutral/collective ("we/our team") or fully neutral. FORBIDDEN: first-person singular ("I", "I'm", "I've") or personal claims like "I built".
- Ban: innovative, synergy, cutting-edge, state-of-the-art, paradigm, disruptive, industry-leading, best-in-class.
- UK English. Subject ≤ 50 chars.
- EMAIL FORMAT:
   • Start with a greeting line (e.g., "Hi team — ...").
   • 4–7 short lines total, each on a new line.
   • End with ONE soft CTA (per CTA_STYLE).
   • Finish with a sign-off exactly: "Best,\\nThe SDR Copilot Team".
- Each signals[*].reason should include a quoted phrase from SCRAPED when possible.
- If SCRAPED is non-empty, ensure at least ONE email quotes a short phrase (1–5 words) from SCRAPED.
- Output JSON only. No prose outside JSON.
`.trim()
    },
    { role: 'user', content: prompt }
  ];

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        temperature: 0.25,
        max_tokens: MAX_TOKENS,
        messages
      });
      const content = resp?.choices?.[0]?.message?.content || '';
      return parseJsonLoose(content);
    } catch (err) {
      if (err.status === 429 && attempt < 3) {
        await new Promise(r => setTimeout(r, 800 * attempt));
        continue;
      }
      throw err;
    }
  }
}

// Rewrite pass if generic / leaks / length off / wrong format
async function rewriteIfBad(emails, { mustQuote=false, ctaStyle='soft' }) {
  const needsFix = (arr) =>
    arr.some(e => !e?.body) ||
    arr.some(e => hasBanned(e.body) || leaksSCRAPED(e.body) || looksGeneric(e.body) || tooShort(e.body) || tooLong(e.body)) ||
    (mustQuote && !arr.some(e => /["“][^"”]{1,50}["”]/.test(e.body))) ||
    // Require greeting & sign-off
    arr.some(e => !/^hi\b|^hello\b|^hey\b/i.test((e.body||'').trim())) ||
    arr.some(e => !/\n\nBest,\nThe SDR Copilot Team\s*$/m.test(e.body || ''));

  if (!needsFix(emails)) return emails;

  const block = emails.map((e,i)=>`Email ${i+1}\nSubject: ${e.subject}\nBody:\n${e.body}`).join('\n\n---\n\n');

  try {
    const r = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.15,
      max_tokens: 700,
      messages: [
        { role: 'system', content: `
Rewrite these emails to satisfy ALL rules:
- EMAIL FORMAT:
   • Greeting line ("Hi ... — ...").
   • 4–7 short lines, each on its own line.
   • One ${ctaStyle} CTA at the end.
   • Sign-off exactly: "Best,\\nThe SDR Copilot Team".
- No first-person singular; vendor-neutral or neutral voice.
- Ban: innovative, synergy, cutting-edge, state-of-the-art, paradigm, disruptive, industry-leading, best-in-class.
- Do NOT output the word "SCRAPED".
- If MUST_QUOTE=true, ensure at least one email contains a quoted phrase from the provided context.
- Subjects ≤ 50 chars. UK English.
Return ONLY JSON array: [{"subject":"","body":""}, ...].
`.trim() },
        { role: 'user', content: block + (mustQuote ? '\n\nMUST_QUOTE=true' : '') }
      ]
    });
    let fixed = r.choices?.[0]?.message?.content || '[]';
    try { fixed = JSON.parse(fixed); }
    catch {
      const s = fixed.indexOf('['), e = fixed.lastIndexOf(']');
      fixed = JSON.parse(fixed.slice(s, e + 1));
    }
    return fixed;
  } catch (e) {
    console.warn('[REWRITE] skipped:', e.message);
    return emails;
  }
}

// Routes
app.get('/', (_req, res) => res.send(`SDR Copilot API (MOCK_LLM=${MOCK})`));

app.post('/generate', async (req, res) => {
  try {
    const {
      leads,
      tone = 'friendly',
      persona = 'sdr_manager',
      industry = 'generic',
      cta_style = 'soft'
    } = req.body || {};

    if (!Array.isArray(leads) || leads.length === 0) {
      return res.status(400).json({ error: 'Send { leads: [{company_name, domain}, ...] }' });
    }

    console.log(`[REQ] leads=${leads.length} tone=${tone} persona=${persona} industry=${industry} cta=${cta_style}`);

    const results = [];
    for (const lead of leads) {
      const company = (lead.company_name || 'Unknown').trim();
      const domain = (lead.domain || '').trim();
      const scraped = await scrapeSite(domain);

      const prompt = `
COMPANY: ${company}
DOMAIN: ${domain}
TONE: ${tone}
PERSONA: ${persona}
INDUSTRY: ${industry}
CTA_STYLE: ${cta_style}

SCRAPED (≤${MAX_SCRAPE_CHARS} chars):
${scraped}

TASKS:
1) Fill the JSON schema ONLY from SCRAPED (no outside facts).
2) Use TONE and write to PERSONA (role-appropriate concerns).
3) signals[*].reason must include a quoted phrase from SCRAPED when possible.
4) Emails: Subject ≤ 50 chars; 4–7 short lines; UK English; warm + specific; no "I/me".
5) If INDUSTRY is set (not generic), align vocabulary to that vertical.
6) CTA style mapping:
   - soft: "happy to share a 2-min demo if useful"
   - calendar: "open to a 10-min slot Tue/Wed?"
   - question: "is a quick pilot on 25 accounts worth exploring?"
7) EMAIL FORMAT required: greeting line, short lines, CTA line, sign-off "Best,\\nThe SDR Copilot Team".
`.trim();

      // Generate
      let raw;
      try { raw = await callLLM({ prompt }); }
      catch (e) {
        console.error('[LLM] error:', e.message || e);
        raw = {
          summary_bullets: [],
          signals: [],
          emails: [{
            subject: 'Quick intro',
            body: 'Hi team — quick intro on a tool for SDRs.\nWe turn public site context into tailored openers.\nHelps copy feel grounded and specific.\nHappy to share a short demo if useful.\n\nBest,\nThe SDR Copilot Team'
          }],
          quality_score: 2
        };
      }

      // Validate
      let checked;
      try { checked = Out.parse(raw); }
      catch {
        console.warn('[VALIDATION] schema mismatch, attempting salvage');
        checked = {
          summary_bullets: raw.summary_bullets?.slice(0,3) || ['', '', ''].filter(Boolean),
          signals: (raw.signals || []).slice(0,3).map(s => ({ title: s?.title || '', reason: s?.reason || '' })),
          emails: (raw.emails || []).slice(0,3).map(e => ({ subject: e?.subject || 'Quick intro', body: e?.body || '' })),
          quality_score: Number(raw.quality_score) || 3
        };
      }

      // Guardrails: neutral voice then rewrite if needed
      let emails = checked.emails.map(enforceNeutralVoice);
      const mustQuote = !!scraped;
      emails = await rewriteIfBad(emails, { mustQuote, ctaStyle: cta_style });

      // Final cleanup: remove leaks/banned words; enforce line bounds; ensure sign-off
      emails = emails.map(e => {
        let subject = (e.subject || 'Quick intro').slice(0, 60);
        let body = e.body || '';

        if (leaksSCRAPED(body)) body = body.replace(/SCRAPED/gi, 'your public site');

        if (hasBanned(body)) {
          body = body
            .replace(/innovative/gi, 'practical')
            .replace(/synergy/gi, 'fit')
            .replace(/cutting[- ]edge/gi, 'modern')
            .replace(/state[- ]of[- ]the[- ]art/gi, 'modern')
            .replace(/paradigm/gi, 'approach')
            .replace(/disruptive/gi, 'high-impact')
            .replace(/industry[- ]leading/gi, 'widely used')
            .replace(/best[- ]in[- ]class/gi, 'strong');
        }

        // Ensure greeting at start
        const trimmed = body.trim();
        if (!/^(hi|hello|hey)\b/i.test(trimmed)) {
          body = `Hi team — ${trimmed}`;
        }

        // Ensure sign-off exactly:
        if (!/\n\nBest,\nThe SDR Copilot Team\s*$/m.test(body)) {
          body = body.replace(/\s*$/,'') + `\n\nBest,\nThe SDR Copilot Team`;
        }

        // Enforce line bounds
        const lines = body.split(/\r?\n/).filter(l => l.trim());
        if (lines.length < EMAIL_MIN_LINES) {
          body = [...lines, 'Happy to share a quick demo if useful.','', 'Best,', 'The SDR Copilot Team'].join('\n');
        } else if (lines.length > EMAIL_MAX_LINES + 2) { // allow for blank + sign-off lines
          // keep greeting + next lines but cap before sign-off
          const withoutSign = lines.filter(l => !/^Best,$/.test(l) && l !== 'The SDR Copilot Team');
          const capped = withoutSign.slice(0, EMAIL_MAX_LINES);
          body = [...capped, '', 'Best,', 'The SDR Copilot Team'].join('\n');
        }

        return { subject, body };
      });

      results.push({
        company_name: company,
        domain,
        summary_bullets: checked.summary_bullets,
        signals: checked.signals,
        emails,
        quality_score: checked.quality_score,
        tone, persona, industry, cta_style,
        generated_at: new Date().toISOString()
      });

      console.log(`[GEN] ${company} (${domain}) → q=${checked.quality_score}`);
    }

    res.json({ results });
  } catch (e) {
    console.error('[API] /generate error:', e.message || e);
    res.status(500).json({ error: e.message || 'Server error' });
  }
});

// Start
app.listen(PORT, () => {
  console.log(`✅ SDR Copilot API running on http://localhost:${PORT} (MOCK_LLM=${MOCK})`);
});