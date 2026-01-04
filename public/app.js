/**
 * Room Sense - AI Performance Laboratory
 * Dual-model architecture: Master Analysis + Live Agents
 */

import { AGENTS, AGENT_IDS, DEFAULT_AGENT } from './agents.js';

const GEMINI_LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-12-2025';
const SAMPLE_RATE = 16000;

// Use Cloud Run backend in production, relative URLs in development
const API_BASE = window.location.hostname === 'localhost'
    ? ''
    : 'https://room-sense-backend-88258621606.us-central1.run.app';

class RoomSense {
    constructor() {
        this.apiKey = null;
        this.activeAgent = DEFAULT_AGENT;
        this.userSet = '';
        this.masterAnalysis = null;

        // All WebSocket connections
        this.connections = {};
        AGENT_IDS.forEach(id => {
            this.connections[id] = { ws: null, ready: false };
        });

        this.isConnected = false;
        this.audioContext = null;
        this.mediaStream = null;
        this.worklet = null;
        this.playbackCtx = null;
        this.nextPlayTime = 0;

        // Transcript
        this.lines = [];
        this.pending = { user: '', ai: '' };

        // DOM elements
        this.setInput = document.getElementById('set-input');
        this.analyzeBtn = document.getElementById('analyze-btn');
        this.analysisSection = document.getElementById('analysis-section');
        this.analysisContent = document.getElementById('analysis-content');
        this.toggleAnalysisBtn = document.getElementById('toggle-analysis');
        this.agentSection = document.getElementById('agent-section');
        this.transcriptEl = document.getElementById('transcript');
        this.controlsEl = document.getElementById('controls');
        this.connectBtn = document.getElementById('connect-btn');
        this.status = document.getElementById('status');

        // Event bindings
        this.analyzeBtn.onclick = () => this.analyzeSet();
        this.toggleAnalysisBtn.onclick = () => this.toggleAnalysis();
        this.connectBtn.onclick = () => this.toggle();

        document.getElementById('agent-group').onclick = async (e) => {
            const chip = e.target.closest('.agent-chip');
            if (!chip) return;
            const id = chip.dataset.id;
            if (id === this.activeAgent) return;

            // Visual update
            document.querySelectorAll('.agent-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');

            const prevAgent = this.activeAgent;

            // Commit any pending user transcript before switching
            if (this.pending.user) {
                this.commitLine('You', this.pending.user);
                this.pending.user = '';
            }
            // Also commit any pending AI transcript from previous agent
            if (this.pending.ai) {
                this.commitLine(AGENTS[prevAgent].name, this.pending.ai, prevAgent);
                this.pending.ai = '';
            }

            this.activeAgent = id;

            // Reset playback timing when switching
            this.nextPlayTime = 0;

            if (this.isConnected) {
                // Determine name for status
                const agentName = AGENTS[id]?.name || id;
                this.status.textContent = `Switching to ${agentName}...`;

                try {
                    // Ensure the new agent is connected (reconnect if timed out)
                    await this.ensureAgentConnection(id);

                    this.status.textContent = `Talking to ${agentName}`;
                    this.sendContextToAgent(id);
                } catch (err) {
                    console.error("Agent switch failed:", err);
                    this.status.textContent = `Error connecting to ${agentName}`;
                    // Optionally revert active chip here if needed
                }
            }
        };

        this.loadConfig();
    }

    async loadConfig() {
        try {
            const res = await fetch(`${API_BASE}/api/config`);
            const data = await res.json();
            this.apiKey = data.apiKey;
        } catch (e) {
            console.error('Config error:', e);
        }
    }

    async analyzeSet() {
        const set = this.setInput.value.trim();
        if (!set) {
            alert('Please paste your set first!');
            return;
        }

        this.userSet = set;
        this.analyzeBtn.disabled = true;
        this.analyzeBtn.querySelector('.btn-text').style.display = 'none';
        this.analyzeBtn.querySelector('.btn-loading').style.display = 'inline';

        try {
            const res = await fetch(`${API_BASE}/api/analyze`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ set })
            });

            const data = await res.json();

            if (data.error) {
                throw new Error(data.error);
            }

            this.masterAnalysis = data.analysis;
            this.showAnalysisResults();

        } catch (e) {
            console.error('Analysis error:', e);
            alert('Failed to analyze set: ' + e.message);
        } finally {
            this.analyzeBtn.disabled = false;
            this.analyzeBtn.querySelector('.btn-text').style.display = 'inline';
            this.analyzeBtn.querySelector('.btn-loading').style.display = 'none';
        }
    }

    showAnalysisResults() {
        // Format analysis for display
        this.analysisContent.innerHTML = this.formatAnalysis(this.masterAnalysis);
        this.analysisSection.style.display = 'block';
        this.agentSection.style.display = 'block';
        this.transcriptEl.style.display = 'block';
        this.controlsEl.style.display = 'block';
    }

    formatAnalysis(analysis) {
        // Handle JSON structured response
        if (analysis.sections && Array.isArray(analysis.sections)) {
            return this.formatJsonAnalysis(analysis);
        }

        // Handle raw text fallback
        if (analysis.raw) {
            return this.formatTextAnalysis(analysis.raw);
        }

        // Handle string directly (legacy)
        if (typeof analysis === 'string') {
            return this.formatTextAnalysis(analysis);
        }

        return '<div class="analysis-line">Unable to parse analysis</div>';
    }

    formatJsonAnalysis(analysis) {
        let html = '';

        // Title/header
        if (analysis.title) {
            html += `<div class="analysis-title">${this.escapeHtml(analysis.title)}</div>`;
        }

        // Sections with collapsible details
        analysis.sections.forEach((section, i) => {
            const isOpen = i === 0 ? ' open' : '';
            const sectionNumber = i + 1;  // Use index for display, not text ID

            html += `
                <details class="analysis-section"${isOpen}>
                    <summary class="analysis-section-header">
                        <span class="analysis-section-number">${sectionNumber}</span>
                        <span class="analysis-section-title">${this.escapeHtml(section.title)}</span>
                    </summary>
                    <div class="analysis-section-content">
                        ${this.formatItems(section.items)}
                    </div>
                </details>
            `;
        });

        return html;
    }

    formatItems(items) {
        if (!items || !Array.isArray(items)) return '';

        return items.map(item => {
            let badges = '';

            // Rating badge (A+, B-, etc.)
            if (item.rating) {
                const ratingClass = this.getRatingClass(item.rating);
                badges += `<span class="badge ${ratingClass}">${this.escapeHtml(item.rating)}</span>`;
            }

            // Logic badge (Tight/Loose/Broken)
            if (item.logic) {
                const logicClass = this.getLogicClass(item.logic);
                badges += `<span class="badge ${logicClass}">${this.escapeHtml(item.logic)}</span>`;
            }

            // Tag potential badge
            if (item.tagPotential) {
                const tagClass = this.getTagClass(item.tagPotential);
                badges += `<span class="badge ${tagClass}">Tag: ${this.escapeHtml(item.tagPotential)}</span>`;
            }

            // Build item HTML
            if (item.label) {
                return `
                    <div class="analysis-item">
                        <strong>${this.escapeHtml(item.label)}</strong>${badges}
                        <div class="analysis-item-text">${this.escapeHtml(item.text || '')}</div>
                    </div>
                `;
            } else {
                return `
                    <div class="analysis-bullet">${badges}${this.escapeHtml(item.text || '')}</div>
                `;
            }
        }).join('');
    }

    getRatingClass(rating) {
        if (/^[AB]/.test(rating)) return 'badge-good';
        if (/^C/.test(rating)) return 'badge-warn';
        return 'badge-bad';
    }

    getLogicClass(logic) {
        if (logic === 'Tight') return 'badge-good';
        if (logic === 'Medium') return 'badge-warn';
        return 'badge-bad';
    }

    getTagClass(tag) {
        if (tag === 'High') return 'badge-good';
        if (tag === 'Medium') return 'badge-warn';
        return 'badge-bad';
    }

    formatTextAnalysis(text) {
        // Fallback: simple line-by-line formatting
        const lines = text.split('\n');
        return lines.map(line => {
            if (!line.trim()) return '';
            return `<div class="analysis-line">${this.escapeHtml(line)}</div>`;
        }).filter(l => l).join('');
    }

    escapeHtml(text) {
        if (!text) return '';
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    toggleAnalysis() {
        const content = this.analysisContent;
        const btn = this.toggleAnalysisBtn;
        if (content.style.display === 'none') {
            content.style.display = 'block';
            btn.textContent = 'Hide';
        } else {
            content.style.display = 'none';
            btn.textContent = 'Show';
        }
    }

    async toggle() {
        if (this.isConnected) {
            this.disconnect();
        } else {
            await this.connect();
        }
    }

    async connect() {
        if (!this.apiKey) {
            this.status.textContent = 'API key not loaded';
            return;
        }

        this.status.textContent = 'Connecting all agents...';
        this.connectBtn.disabled = true;

        try {
            this.mediaStream = await navigator.mediaDevices.getUserMedia({
                audio: { sampleRate: SAMPLE_RATE, channelCount: 1, echoCancellation: true, noiseSuppression: true }
            });

            this.audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });

            // Connect to ALL agents simultaneously
            const connectPromises = AGENT_IDS.map(id => this.connectAgent(id));
            await Promise.all(connectPromises);

            this.isConnected = true;
            this.status.textContent = `Talking to ${AGENTS[this.activeAgent].name}`;
            this.connectBtn.disabled = false;
            this.connectBtn.classList.add('active');
            this.connectBtn.textContent = 'End Session';

            await this.startCapture();

        } catch (e) {
            console.error('Connect error:', e);
            this.status.textContent = 'Failed to connect';
            this.connectBtn.disabled = false;
        }
    }

    async ensureAgentConnection(id) {
        const conn = this.connections[id];
        if (conn.ws && conn.ws.readyState === WebSocket.OPEN && conn.ready) {
            return;
        }
        console.log(`Reconnecting agent ${id}...`);
        await this.connectAgent(id);
    }

    connectAgent(id) {
        return new Promise((resolve, reject) => {
            const agent = AGENTS[id];
            const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${this.apiKey}`;

            const ws = new WebSocket(url);
            this.connections[id].ws = ws;

            ws.onopen = () => {
                // Build system prompt with set context and master analysis
                let systemPrompt = agent.prompt;

                systemPrompt += `\n\n=== THE COMEDIAN'S SET ===\n${this.userSet}\n`;

                if (this.masterAnalysis) {
                    systemPrompt += `\n=== MASTER ANALYSIS (Structural Blueprint) ===\n${this.masterAnalysis}\n`;
                }

                systemPrompt += `\n=== YOUR ROLE ===\nThe comedian is now performing or discussing their set with you. Respond based on your specialty. Reference specific parts of their material when giving feedback. Remember: ONE issue, ONE fix, ONE question.`;

                ws.send(JSON.stringify({
                    setup: {
                        model: `models/${GEMINI_LIVE_MODEL}`,
                        generationConfig: {
                            responseModalities: ['AUDIO'],
                            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: agent.voice } } }
                        },
                        systemInstruction: { parts: [{ text: systemPrompt }] },
                        inputAudioTranscription: {},
                        outputAudioTranscription: {}
                    }
                }));
            };

            ws.onmessage = async (e) => {
                const data = e.data instanceof Blob ? await e.data.text() : e.data;
                const msg = JSON.parse(data);

                if (msg.setupComplete) {
                    this.connections[id].ready = true;
                    console.log(`${agent.name} ready`);
                    resolve();
                    return;
                }

                // Only process audio/transcripts from the ACTIVE agent
                if (id !== this.activeAgent) return;

                // Audio
                if (msg.serverContent?.modelTurn?.parts) {
                    for (const part of msg.serverContent.modelTurn.parts) {
                        if (part.inlineData?.mimeType?.startsWith('audio/')) {
                            this.playAudio(part.inlineData.data);
                        }
                    }
                }

                // AI transcript
                if (msg.serverContent?.outputTranscription?.text) {
                    if (this.pending.user) {
                        this.commitLine('You', this.pending.user);
                        this.pending.user = '';
                    }
                    this.pending.ai += msg.serverContent.outputTranscription.text;
                }

                // User transcript  
                if (msg.serverContent?.inputTranscription?.text) {
                    this.pending.user += msg.serverContent.inputTranscription.text;
                }

                // Turn complete
                if (msg.serverContent?.turnComplete) {
                    if (this.pending.ai) {
                        this.commitLine(AGENTS[this.activeAgent].name, this.pending.ai, this.activeAgent);
                        this.pending.ai = '';
                    }
                }
            };

            ws.onerror = (e) => {
                console.error(`${agent.name} error:`, e);
                reject(e);
            };

            ws.onclose = () => {
                this.connections[id].ready = false;
            };
        });
    }

    sendContextToAgent(id) {
        const conn = this.connections[id];
        if (!conn.ws || conn.ws.readyState !== WebSocket.OPEN) {
            console.warn(`Cannot send context to ${id}: Connection not open`);
            return;
        }

        // Get last 4 lines for context
        const recentLines = this.lines.slice(-4);
        if (recentLines.length === 0) return;

        const context = recentLines.map(l => `${l.speaker}: ${l.text}`).join('\n');
        const agent = AGENTS[id];

        conn.ws.send(JSON.stringify({
            clientContent: {
                turns: [{
                    role: 'user',
                    parts: [{
                        text: `[SYSTEM: The user has switched coaches. You are now ${agent.name}.]

HISTORY OF DRILL:
${context}

MASTER BLUEPRINT STATUS:
${this.masterAnalysis ? "The Blueprint identified this section as: " + this.masterAnalysis.currentSectionStatus : "No blueprint active."}

YOUR TASK:
Take over the drill. Do not greet them. Listen to the last thing they said (above) and critique it strictly according to YOUR specific rules (Architect, Butcher, Actor, or Audience).`
                    }]
                }],
                turnComplete: true
            }
        }));
    }

    async startCapture() {
        await this.audioContext.audioWorklet.addModule('audio-processor.js');
        const source = this.audioContext.createMediaStreamSource(this.mediaStream);
        this.worklet = new AudioWorkletNode(this.audioContext, 'audio-processor');

        this.worklet.port.onmessage = (e) => {
            if (!this.isConnected) return;

            const pcm = this.floatToInt16(e.data);
            const audioMsg = JSON.stringify({
                realtimeInput: {
                    mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: this.toBase64(pcm.buffer) }]
                }
            });

            // Send audio ONLY to the active agent
            const conn = this.connections[this.activeAgent];
            if (conn.ws?.readyState === WebSocket.OPEN) {
                conn.ws.send(audioMsg);
            }
        };

        source.connect(this.worklet);
    }

    playAudio(base64) {
        if (!this.playbackCtx || this.playbackCtx.state === 'closed') {
            this.playbackCtx = new AudioContext({ sampleRate: 24000 });
            this.nextPlayTime = 0;
        }

        const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        const samples = bytes.length / 2;
        if (samples === 0) return;

        const buffer = this.playbackCtx.createBuffer(1, samples, 24000);
        const channel = buffer.getChannelData(0);

        for (let i = 0; i < samples; i++) {
            const val = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
            channel[i] = (val > 32767 ? val - 65536 : val) / 32768;
        }

        const src = this.playbackCtx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.playbackCtx.destination);

        const now = this.playbackCtx.currentTime;
        if (this.nextPlayTime < now) this.nextPlayTime = now;
        src.start(this.nextPlayTime);
        this.nextPlayTime += buffer.duration;
    }

    commitLine(speaker, text, agentId = null) {
        const trimmed = text.trim();
        if (!trimmed) return;

        this.lines.push({ speaker, text: trimmed, agentId });
        if (this.lines.length > 30) this.lines.shift();

        this.renderTranscript();
    }

    renderTranscript() {
        this.transcriptEl.innerHTML = this.lines.map(l => {
            let cls = 'speaker-you';
            if (l.speaker !== 'You' && l.agentId) {
                cls = `speaker-ai speaker-${l.agentId}`;
            }
            return `<div class="transcript-line"><span class="${cls}">${l.speaker}:</span> ${l.text}</div>`;
        }).join('');
        this.transcriptEl.scrollTop = this.transcriptEl.scrollHeight;
    }

    disconnect() {
        this.isConnected = false;

        // Close all WebSocket connections
        Object.values(this.connections).forEach(conn => {
            if (conn.ws) { conn.ws.close(); conn.ws = null; }
            conn.ready = false;
        });

        if (this.mediaStream) { this.mediaStream.getTracks().forEach(t => t.stop()); this.mediaStream = null; }
        if (this.audioContext) { this.audioContext.close(); this.audioContext = null; }
        if (this.playbackCtx) { this.playbackCtx.close(); this.playbackCtx = null; }

        this.lines = [];
        this.pending = { user: '', ai: '' };
        this.transcriptEl.innerHTML = '';

        this.status.textContent = 'Ready';
        this.connectBtn.disabled = false;
        this.connectBtn.classList.remove('active');
        this.connectBtn.textContent = 'Start Session';
    }

    floatToInt16(f32) {
        const i16 = new Int16Array(f32.length);
        for (let i = 0; i < f32.length; i++) {
            const s = Math.max(-1, Math.min(1, f32[i]));
            i16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
        }
        return i16;
    }

    toBase64(buf) {
        const bytes = new Uint8Array(buf);
        let str = '';
        for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
        return btoa(str);
    }
}

new RoomSense();
