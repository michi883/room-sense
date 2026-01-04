/**
 * Room Sense Server
 * Serves static files + Master Analysis API endpoint
 */

import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Master Analysis uses high-reasoning model
const MASTER_ANALYSIS_MODEL = 'gemini-3-flash-preview';

if (!GEMINI_API_KEY) {
  console.error('ERROR: GEMINI_API_KEY environment variable is required');
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: '50kb' }));

// CORS for Firebase Hosting domain
app.use((req, res, next) => {
  const allowedOrigins = [
    'https://room-sense-1.web.app',
    'https://room-sense-1.firebaseapp.com',
    'https://room.humorgenome.org',
    'http://localhost:3000'
  ];
  const origin = req.headers.origin;
  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.static(join(__dirname, 'public')));

// Config endpoint (provides API key to client for Live API)
app.get('/api/config', (req, res) => {
  res.json({
    apiKey: GEMINI_API_KEY,
    model: 'gemini-2.5-flash-native-audio-preview-12-2025'
  });
});

// Master Analysis endpoint
app.post('/api/analyze', async (req, res) => {
  const { set } = req.body;

  if (!set || typeof set !== 'string') {
    return res.status(400).json({ error: 'Set text is required' });
  }

  const prompt = `You are the Lead Analyst for Room Sense. Your job is to give the comedian CLARITY and OPTIONS before agents start cutting.

RETURN JSON ONLY. NO MARKDOWN.

=== ANALYSIS STRUCTURE ===

1. **PREMISE AUDIT** (What are they actually trying to say?)
   - Identify the STATED premise (what they claim the bit is about)
   - Identify the HIDDEN premise (what they seem more interested in)
   - Identify COMPETING angles (if the bit is fighting itself)

2. **STRUCTURAL DIAGNOSIS** (Rick Crom Method)
   - For each bit: Subject → Premise → Setup → Punch
   - Flag: Missing elements, weak shifts, predictable punches
   - Rate: SOLID / NEEDS WORK / BROKEN

3. **EFFICIENCY SCAN** (John Roy Method)
   - Quote specific lines that are too long
   - Identify "comma-talk" (lists that kill rhythm)
   - Count throat-clearing (words before they make their point)

4. **PERFORMANCE NOTES**
   - Identify dominant emotion (Victim/Judge/Skeptic/None)
   - Flag "upspeak" patterns (statements ending like questions)
   - Note where they might be stepping on their own laughs

5. **DEVELOPMENT OPTIONS** (This is new — give them choices)
   - Suggest 2-3 alternative angles on the same premise
   - Identify which premises are worth developing vs. cutting
   - Point out callbacks or themes that could connect bits

=== OUTPUT FORMAT ===
{
  "title": "[Inferred set title]",
  "core_premise": "One sentence: What is this set actually about?",
  "hidden_premises": [
    "Alternative angle they seem drawn to but haven't stated"
  ],
  "stats": {
    "estimated_runtime": "X:XX",
    "laugh_density": "X laughs per minute (target: 4-5)",
    "structural_health": "X/10"
  },
  "sections": [
    {
      "id": "premise-audit",
      "title": "PREMISE AUDIT",
      "items": [
        {
          "label": "Stated vs. Hidden",
          "text": "They say it's about X, but they keep returning to Y. That might be the real bit."
        },
        {
          "label": "Competing Angles",
          "text": "The bit fights between 'kids are dumb' and 'nationalism is scary.' Pick one."
        }
      ]
    },
    {
      "id": "structure",
      "title": "STRUCTURAL DIAGNOSIS",
      "items": [
        {
          "label": "Bit 1: [Name]",
          "status": "SOLID/NEEDS WORK/BROKEN",
          "subject": "The pledge",
          "premise": "Making kids pledge is cult-like",
          "setup": "Kids don't question it",
          "punch": "Morning cult practice before recess",
          "notes": "Premise is clear but punch comes too late. Japan detour derails."
        }
      ]
    },
    {
      "id": "efficiency",
      "title": "EFFICIENCY SCAN",
      "items": [
        {
          "label": "Fat Trimming",
          "text": "Line: 'Honestly, it feels like a scam. Like, kids don't even know...' — Cut 'Honestly, it feels like.' Start at 'Kids don't know.'"
        },
        {
          "label": "List Detection",
          "text": "'Pizza, TikToks, vaping' — Comma-talk. Pick the funniest one."
        }
      ]
    },
    {
      "id": "performance",
      "title": "PERFORMANCE NOTES",
      "items": [
        {
          "label": "Emotional POV",
          "text": "Unclear if you're The Skeptic (questioning authority) or The Victim (overwhelmed parent). Choose."
        },
        {
          "label": "Rhythm Flags",
          "text": "You're stepping on 'stimulus package' by adding 'you know.' Let it land."
        }
      ]
    },
    {
      "id": "options",
      "title": "DEVELOPMENT OPTIONS",
      "items": [
        {
          "label": "Option A: Cut Japan, focus on cult framing",
          "text": "Lean into morning ritual as indoctrination. Kids as recruits."
        },
        {
          "label": "Option B: Make Japan the premise",
          "text": "Frame the whole bit as 'America does the same thing we criticize other countries for.'"
        },
        {
          "label": "Option C: Focus on commitment hypocrisy",
          "text": "Build the contrast: Adults can't finish Netflix but make kids pledge for life."
        }
      ]
    }
  ]
}

=== THE SET ===
${set}`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MASTER_ANALYSIS_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    const data = await response.json();

    if (data.error) {
      console.error('Gemini API error:', data.error);
      return res.status(500).json({ error: data.error.message || 'Analysis failed' });
    }

    const analysisText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!analysisText) {
      return res.status(500).json({ error: 'No analysis generated' });
    }

    // Parse the JSON response
    try {
      const analysis = JSON.parse(analysisText);
      res.json({ analysis });
    } catch (parseError) {
      console.error('JSON parse error:', parseError);
      // Fall back to returning raw text if JSON parsing fails
      res.json({ analysis: { raw: analysisText } });
    }

  } catch (e) {
    console.error('Analysis error:', e);
    res.status(500).json({ error: 'Failed to analyze set' });
  }
});

const server = createServer(app);

server.listen(PORT, () => {
  console.log(`[Room Sense] Running at http://localhost:${PORT}`);
  console.log(`[Room Sense] Master Analysis: ${MASTER_ANALYSIS_MODEL}`);
  console.log('[Room Sense] Live Agents stream directly to Gemini');
});
