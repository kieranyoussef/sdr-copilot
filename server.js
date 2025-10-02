import 'dotenv/config';
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// toggle mock mode
const MOCK = process.env.MOCK_LLM === 'true';

// --- endpoint ---
app.post('/generate', async (req, res) => {
  try {
    const { leads } = req.body; // [{ company_name, domain }]
    if (!Array.isArray(leads) || leads.length === 0) {
      return res.status(400).json({ error: 'Send { leads: [{company_name, domain}, ...] }' });
    }

    const results = leads.map((lead) => {
      return {
        company_name: lead.company_name || 'Unknown',
        domain: lead.domain || '',
        summary_bullets: [
          "UK digital bank with current accounts",
          "Real-time spend insights and budgeting tools",
          "Mobile-first experience with instant card controls"
        ],
        signals: [
          { title: "Open Banking focus", reason: "Site mentions 'open banking' integrations" },
          { title: "SME push", reason: "Blog highlights business accounts and payouts" },
          { title: "Fraud prevention", reason: "References real-time notifications and security" }
        ],
        emails: [
          { subject: "Quick idea for SME onboarding", body: "Hi team — noticed your SME accounts push. I built a tiny AI that personalises outreach by sector using public signals; teams see 20–30% higher replies. Worth a 10-min look?" },
          { subject: "Faster research for your SDRs", body: "Hi — testing a lightweight SDR copilot that creates 1-pagers + tailored openers in minutes. Could we run a no-cost pilot on 25 targets?" },
          { subject: "Pilot for your UK fintech pipeline", body: "Hi — I’m a grad building an AI research assistant for fintech SDRs. It summarises prospects and drafts context-aware openers. Happy to show a 2-min demo." }
        ],
        quality_score: 4,
        generated_at: new Date().toISOString()
      };
    });

    res.json({ results });
  } catch (e) {
    console.error('Error in /generate:', e);
    res.status(500).json({ error: e.message || 'Server error' });
  }
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => {
  console.log(`✅ SDR Copilot API running on http://localhost:${PORT} (MOCK mode: ${MOCK})`);
});
