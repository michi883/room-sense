# Room Sense 🎭

**AI-native performance laboratory** for comedians to workshop material with 4 specialized coaching agents using real-time voice interaction — like having a green room full of veteran comics giving you notes.

---

## What is Room Sense?

Room Sense is a **dual-model AI system** based on the teaching methods of **Rick Crom** and **John Roy** that helps comedians refine their sets through:

1. **Master Analysis** — A high-reasoning model analyzes your script's structure (Subject → Premise → Setup → Punch)
2. **Live Agents** — 4 specialized voice coaches give real-time feedback in "green room mode"

Upload your set → Get a structural blueprint → Practice with voice agents who each focus on a different aspect of your comedy.

---

## Features

### 🧠 Master Analysis Engine
- **Model**: `gemini-3-flash-preview`
- **Method**: Rick Crom & John Roy frameworks
- **Output**: Structured JSON with collapsible sections
- **Covers**: Premise Audit (stated vs hidden), Structural Diagnosis, Efficiency Scan, Performance Notes, Development Options
- **UI**: Accordion-style display with color-coded ratings

### 🎤 4 Live Coaching Agents (Green Room Mode)
All agents run on `gemini-2.5-flash-native-audio` with distinct voices and specialties:

| Agent | Focus | Voice | Style |
|-------|-------|-------|-------|
| ⛏️ **The Prospector** | Premise Development | Kore | Like a therapist who swears: "What are you actually mad about?" |
| 🔨 **The Builder** | Joke Structure (Rick Crom) | Fenrir | Like a carpenter: "That's your premise. Now what's the surprise image?" |
| 🔪 **The Surgeon** | Efficiency (John Roy) | Aoede | Impatient precision: "'Honestly, it feels like' — throat-clearing. Cut it." |
| 🎤 **The Closer** | Performance & Delivery | Puck | Director before curtain: "You're rushing the kamikaze line. That's your laugh." |

### ⚡ Instant Agent Switching
- All 4 agents connected simultaneously via WebSocket
- Switch mid-conversation with **context preserved**
- Last 4 conversation lines passed to new agent
- Pending transcripts properly committed on switch

### 💬 Response Contract
All agents follow a strict "green room" approach — like veteran comics giving notes:
- **1-2 sentences max** per response
- No lectures, no bullet points — just comic shorthand
- Talk like you're giving notes to a peer, not a student

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                      MASTER ANALYSIS                             │
│               gemini-3-flash-preview (Reasoning)                │
│                                                                  │
│   📜 Set Upload → 🧠 Premise Audit + Structure + Efficiency     │
│                   + Performance Notes + Development Options      │
└──────────────────────────────────────────────────────────────────┘
                           │
                           ▼ Blueprint shared to all agents
┌─────────────────────────────────────────────────────────────────┐
│                      LIVE AGENTS (×4)                            │
│         gemini-2.5-flash-native-audio (Voice WebSocket)         │
│                                                                  │
│   ⛏️ The Prospector (Premise)    🔨 The Builder (Structure)     │
│   🔪 The Surgeon (Efficiency)    🎤 The Closer (Performance)    │
│                                                                  │
│   All connected simultaneously — switch instantly with context  │
└─────────────────────────────────────────────────────────────────┘
```

---

## How It Works

1. **Upload Your Set** — Paste your 5-minute script in the text area
2. **Analyze** — Click "Analyze Set" to generate a structural blueprint
3. **Review** — Expand/collapse sections in the Master Analysis
4. **Start Session** — Click "Start Session" to connect all agents
5. **Perform & Get Feedback** — Talk about your material, perform bits
6. **Switch Agents** — Click any agent chip to instantly switch perspectives
7. **Iterate** — Agents reference previous feedback for continuity

---

## Setup

### Prerequisites
- Node.js 18+
- Gemini API key with access to:
  - `gemini-3-flash-preview`
  - `gemini-2.5-flash-native-audio-preview-12-2025`

### Installation

```bash
# Clone the repository
git clone https://github.com/michi883/room-sense.git
cd room-sense

# Install dependencies
npm install

# Set your API key
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY

# Start the server
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## Usage Tips

### For Best Results
- 🎧 **Use headphones** to prevent acoustic feedback
- 🎤 Allow microphone access when prompted
- 📝 **Paste actual material** — the more context, the better feedback
- 🔄 **Switch agents often** — each has a unique perspective

### Conversation Flow
- Perform a bit → Get feedback → Iterate
- Ask specific questions: "Does the CPR joke land?"
- Reference previous agents: "The Architect said to clarify my premise..."
- Agents will pick up on your concerns

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Vanilla JavaScript, Web Audio API |
| **Backend** | Node.js, Express |
| **Master Analysis** | Gemini 3 Flash (structured JSON output) |
| **Live Agents** | Gemini 2.5 Flash Native Audio (4× WebSocket) |
| **Audio** | AudioWorklet for low-latency mic capture |

---

## Project Structure

```
room-sense/
├── server.js              # Express server + Master Analysis API
├── public/
│   ├── index.html         # UI: set upload, analysis, agent grid
│   ├── styles.css         # Dark theme, agent colors, accordion
│   ├── app.js             # Main client (live agents + analysis)
│   ├── agents.js          # Agent configuration (edit to modify agents)
│   └── audio-processor.js # AudioWorklet for mic capture
├── .env                   # API key (not committed)
├── .env.example           # Template for .env
└── package.json           # Dependencies and scripts
```

---

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/config` | GET | Returns API key for client WebSocket auth |
| `/api/analyze` | POST | Analyzes set, returns structured JSON |

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "Connecting all agents..." stuck | Check API key has audio model access |
| No audio output | Make sure to use headphones; check volume |
| Port already in use | `lsof -ti :3000 \| xargs kill` then restart |
| Analysis fails | Check server console for Gemini API errors |

---

## License

MIT
