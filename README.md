# SDR Copilot 🚀

AI-powered SDR research & outreach assistant.  
Scrapes company websites, extracts key signals, and generates tailored outreach emails.

---

## ✨ Features
- Scrapes company sites (with caching)
- Summarises 3 key points
- Extracts 3 sales signals with context
- Generates 3 tailored email drafts in **email format**
- Supports tone, persona, industry, CTA style
- Guardrails: bans fluff, neutral voice, no "SCRAPED" leaks

---

## 🛠️ Tech Stack
- Node.js + Express
- OpenAI API (GPT-4o mini)
- zod for validation
- JSDOM for scraping
- dotenv for secrets
- Lovable for UI (optional frontend)

---

## 🚀 Getting Started

```bash
git clone https://github.com/<your-username>/sdr-copilot.git
cd sdr-copilot
npm install