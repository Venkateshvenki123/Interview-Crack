import type {
  AppPreferences,
  AssistantModule,
  BehavioralTopic,
  ProviderProtocol,
  QuestionCategory,
  ResumeTopic,
  SpeechLanguage,
  SubTopic,
  TechnicalTopic,
  WindowPositionPreset,
} from './types';

export const DEFAULT_TECH_VOCABULARY =
  'TypeScript, JavaScript, Python, Java, React, Next.js, Node.js, Electron, PostgreSQL, MongoDB, Redis, Kafka, Kubernetes, Docker, GraphQL, REST API, gRPC, WebSocket, microservices, idempotency, sharding, B-tree, ACID, CAP theorem, Big-O, O(log n), dynamic programming, memoization, LRU cache, CI/CD, AWS, GCP, Azure, STAR method, system design, latency, throughput';

export const DEFAULT_PREFERENCES: AppPreferences = {
  window: {
    opacity: 90,
    theme: 'dark',
    alwaysOnTop: true,
    contentProtection: true,
    notesContentProtection: true,
    compactMode: false,
  },
  ai: {
    provider: 'auto',
    model: 'gpt-4o-mini',
    geminiModel: 'gemini-3.5-flash-lite',
    baseUrl: 'https://api.openai.com/v1',
    temperature: 0.6,
    responseStyle: 'concise',
    responseTone: 'human',
    targetRole: 'Software Engineer',
    difficulty: 'mid',
    autoFallbackOn429: true,
    customProviders: [],
  },
  voice: {
    engine: 'whisper',
    language: 'en-IN',
    microphoneId: 'default',
    whisperModel: 'whisper-1',
    sttBaseUrl: '',
    customVocabulary: DEFAULT_TECH_VOCABULARY,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    vadThreshold: 0.018,
    silencePauseMs: 650,
    incompleteWaitMs: 1100,
    autoAnswerQuestions: true,
    includeDocumentsInVoice: true,
    autoSpeakResponse: false,
    saveTranscriptsLocally: false,
    participantDisclosureAcknowledged: false,
  },
  onboardingDismissed: false,
};

export const AVAILABLE_MODELS = [
  { id: 'gpt-4o-mini', label: 'GPT-4o mini', note: 'Fastest & lowest cost for real-time answers' },
  { id: 'gpt-4o', label: 'GPT-4o', note: 'Deeper reasoning for system design & coding' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', note: 'Strong coding & structured explanations' },
  { id: 'gpt-4.1', label: 'GPT-4.1', note: 'Highest quality for complex architecture questions' },
] as const;

export const GEMINI_OPENAI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro',
  'gemini-1.5-pro-latest',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
]);

export function migrateGeminiModel(model?: string): string {
  const cleaned = (model || '').trim().replace(/^models\//, '');
  if (!cleaned || DEPRECATED_GEMINI_MODELS.has(cleaned)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return cleaned;
}

export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: 'Fastest & free-tier friendly (Recommended)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', note: 'Best speed, coding & interview quality' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite', note: 'Active lightweight fallback model' },
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview', note: 'Deep reasoning for system design' },
] as const;

export const GEMINI_FALLBACK_ORDER = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-pro-preview',
] as const;

export interface ProviderPreset {
  id: string;
  label: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  model: string;
  note: string;
  keyPlaceholder: string;
}

export const CUSTOM_PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'groq',
    label: 'Groq (Free & Fast)',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    note: 'Generous free tier + fast Whisper STT',
    keyPlaceholder: 'gsk_...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (Free Models)',
    protocol: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    note: 'Access dozens of free & paid models',
    keyPlaceholder: 'sk-or-...',
  },
  {
    id: 'grok',
    label: 'xAI Grok',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-3-mini',
    note: 'xAI Grok OpenAI-compatible API',
    keyPlaceholder: 'xai-...',
  },
  {
    id: 'claude',
    label: 'Anthropic Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
    note: 'Native Claude Messages API',
    keyPlaceholder: 'sk-ant-...',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    note: 'Affordable coding & reasoning API',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-small-latest',
    note: 'Fast European LLM API',
    keyPlaceholder: 'API key...',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local Free)',
    protocol: 'openai-compatible',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.2',
    note: '100% offline local LLM (no API key)',
    keyPlaceholder: 'No key needed',
  },
  {
    id: 'custom',
    label: 'Custom Free AI / Gateway',
    protocol: 'openai-compatible',
    baseUrl: '',
    model: '',
    note: 'Any OpenAI-compatible endpoint',
    keyPlaceholder: 'API key (optional for local)',
  },
];

export const WHISPER_MODELS = [
  { id: 'whisper-1', label: 'whisper-1', note: 'Reliable, supports verbose confidence & prompts' },
  { id: 'gpt-4o-mini-transcribe', label: 'gpt-4o-mini-transcribe', note: 'Fast accent-robust transcription' },
  { id: 'gpt-4o-transcribe', label: 'gpt-4o-transcribe', note: 'Highest accuracy for technical terms' },
] as const;

export const SPEECH_LANGUAGES: Array<{ id: SpeechLanguage; label: string; whisperCode: string }> = [
  { id: 'en-IN', label: 'English (India / Indian Accent)', whisperCode: 'en' },
  { id: 'en-US', label: 'English (US)', whisperCode: 'en' },
  { id: 'en-GB', label: 'English (UK)', whisperCode: 'en' },
  { id: 'en', label: 'English (Auto)', whisperCode: 'en' },
];

export const QUESTION_CATEGORY_LABELS: Record<QuestionCategory, string> = {
  technical: 'Technical',
  coding: 'Coding',
  behavioral: 'Behavioral',
  hr: 'HR',
  'system-design': 'System Design',
  'follow-up': 'Follow-up',
  general: 'General',
};

export interface ModuleTopicDef {
  id: SubTopic;
  label: string;
  description: string;
  quickPrompts: string[];
  templateGuide: string;
}

export interface ModuleDef {
  id: AssistantModule;
  label: string;
  shortLabel: string;
  description: string;
  topics: ModuleTopicDef[];
}

export const MODULE_DEFINITIONS: ModuleDef[] = [
  {
    id: 'technical',
    label: 'Technical Interview',
    shortLabel: 'Technical',
    description: 'Algorithms, systems, databases, coding concepts, and debugging.',
    topics: [
      {
        id: 'programming' satisfies TechnicalTopic,
        label: 'Programming',
        description: 'Language mechanics, concurrency, OOP, async, and clean code.',
        quickPrompts: [
          'Explain event loop, microtasks, and macrotasks in JavaScript',
          'Compare pass-by-value vs pass-by-reference with examples',
          'Explain SOLID principles concisely with practical examples',
        ],
        templateGuide: `### Programming Concept Framework
1. **Direct Answer:** Give a crisp 1–2 sentence definition.
2. **Explanation:** Walk through mechanics and lifecycle.
3. **Practical Example:** Share a minimal, idiomatic code snippet.
4. **Complexity / Trade-offs:** Call out performance or common edge cases.`,
      },
      {
        id: 'dsa' satisfies TechnicalTopic,
        label: 'DSA',
        description: 'Data structures, algorithms, patterns, and Big-O trade-offs.',
        quickPrompts: [
          'Explain sliding window vs two pointers with complexity',
          'Walk through LRU Cache design (O(1) get/put)',
          'Compare BFS vs DFS and when to choose each',
        ],
        templateGuide: `### Coding & DSA Checklist
1. **Approach:** Clarify constraints, brute force baseline, optimal pattern.
2. **Algorithm:** Key invariants and step-by-step logic.
3. **Code:** Clean implementation with edge-case guards.
4. **Complexity:** Exact Time \`O(...)\` and Space \`O(...)\`.`,
      },
      {
        id: 'system-design' satisfies TechnicalTopic,
        label: 'System Design',
        description: 'Scalability, APIs, caching, queues, and fault tolerance.',
        quickPrompts: [
          'Design a URL shortener for 100M daily redirects',
          'Outline a rate limiter using sliding window / token bucket',
          'How to design a real-time notification service at scale',
        ],
        templateGuide: `### System Design Blueprint
1. **Requirements:** Functional + non-functional (QPS, latency, availability).
2. **Architecture:** High-level request/data flow diagram.
3. **Components:** LB, API gateway, services, cache, queues, workers.
4. **Database Design:** Schema, indexing, partitioning/sharding keys.
5. **Scalability & Trade-offs:** Hot keys, CAP, consistency, cost.`,
      },
      {
        id: 'sql-databases' satisfies TechnicalTopic,
        label: 'SQL & DB',
        description: 'Indexing, transactions, isolation levels, query tuning.',
        quickPrompts: [
          'Explain composite index column order and B-tree lookups',
          'Compare SQL isolation levels and phenomena they prevent',
          'How do window functions differ from GROUP BY?',
        ],
        templateGuide: `### SQL & Database Quick Guide
- **Indexes:** B-tree (ranges/equality), composite leftmost prefix.
- **ACID & Isolation:** Read Committed vs Repeatable Read vs Serializable.
- **Tuning:** \`EXPLAIN ANALYZE\`, avoid N+1 queries, connection pooling.`,
      },
      {
        id: 'debugging' satisfies TechnicalTopic,
        label: 'Debugging',
        description: 'Root-cause analysis, memory leaks, latency, and incidents.',
        quickPrompts: [
          'How do you debug a production API latency spike?',
          'Walk through finding a memory leak in a Node.js service',
          'Checklist for diagnosing intermittent race conditions',
        ],
        templateGuide: `### Structured Debugging Method
1. **Reproduce & Scope** · 2. **Isolate Layer** · 3. **Measure Logs/Metrics/Traces** · 4. **Hypothesize & Binary Search** · 5. **Mitigate & Prevent**.`,
      },
    ],
  },
  {
    id: 'behavioral',
    label: 'Behavioral Interview',
    shortLabel: 'Behavioral',
    description: 'STAR responses, leadership, conflict resolution, and storytelling.',
    topics: [
      {
        id: 'star-method' satisfies BehavioralTopic,
        label: 'STAR Method',
        description: 'Structure concise, impact-driven stories in 90–120 seconds.',
        quickPrompts: [
          'Help me frame a tight deadline story using STAR',
          'Turn a production outage fix into a compelling STAR answer',
          'How do I quantify engineering impact when metrics are fuzzy?',
        ],
        templateGuide: `### STAR Story Structure (90–120 sec)
- **Situation (15%):** Brief context and stakes.
- **Task (10%):** Your explicit responsibility.
- **Action (55%):** 3 concrete decisions *you* took.
- **Result (20%):** Quantified outcome + lesson learned.`,
      },
      {
        id: 'leadership' satisfies BehavioralTopic,
        label: 'Leadership',
        description: 'Ownership, mentoring, alignment, and influencing without authority.',
        quickPrompts: [
          'Prepare an example of leading a technical initiative without formal authority',
          'How to answer: Tell me about a time you mentored a struggling teammate',
          'Frame a decision made with incomplete information',
        ],
        templateGuide: `### Leadership Signal Checklist
- Alignment & clarity · Listening & buy-in · De-risking execution · Multiplying team impact.`,
      },
      {
        id: 'conflict-resolution' satisfies BehavioralTopic,
        label: 'Conflict',
        description: 'Disagreements, feedback, cross-team friction, and compromise.',
        quickPrompts: [
          'Structure an answer about disagreeing with a senior engineer on architecture',
          'How to discuss receiving critical feedback positively',
          'Example of resolving competing priorities between Product and Engineering',
        ],
        templateGuide: `### Conflict Resolution Framework
- Neutral framing · Restate other side fairly · Evidence/prototype over opinion · Outcome + preserved trust.`,
      },
      {
        id: 'project-explanation' satisfies BehavioralTopic,
        label: 'Project Pitch',
        description: 'Walk through architecture, decisions, failures, and results.',
        quickPrompts: [
          'Create a 2-minute walkthrough template for my flagship project',
          'What follow-up questions should I expect on a project pitch?',
          'How do I explain what I would redesign if building it again?',
        ],
        templateGuide: `### Flagship Project Pitch
1. Hook & users · 2. Architecture overview · 3. Your role · 4. Hardest trade-off · 5. Quantified impact & retro.`,
      },
    ],
  },
  {
    id: 'resume',
    label: 'Resume Assistant',
    shortLabel: 'Resume',
    description: 'Tailored prep grounded in your uploaded resume & notes.',
    topics: [
      {
        id: 'resume-questions' satisfies ResumeTopic,
        label: 'Resume Q&A',
        description: 'Predict tough questions interviewers will ask from your resume.',
        quickPrompts: [
          'List 6 sharp interview questions based on my uploaded resume',
          'Spot potential weak points or vague bullets in my resume',
          'Draft a strong 60-second "Tell me about yourself" from my resume',
        ],
        templateGuide: `Upload your resume (PDF, DOCX, MD, or TXT) in **Docs** to ground answers in your actual projects and skills.`,
      },
      {
        id: 'project-summaries' satisfies ResumeTopic,
        label: 'Projects',
        description: 'Condense projects into crisp 30s/90s talking points.',
        quickPrompts: [
          'Summarize my top 2 projects as 60-second interview talking points',
          'Generate architecture deep-dive follow-ups for my projects',
          'Highlight measurable outcomes I should emphasize for each project',
        ],
        templateGuide: `For each project: **1-line pitch**, **tech rationale**, **scale/constraints**, **before/after metrics**.`,
      },
      {
        id: 'skill-explanations' satisfies ResumeTopic,
        label: 'Skills',
        description: 'Be ready to defend every language, framework, and tool listed.',
        quickPrompts: [
          'Create rapid-fire questions for the core skills on my resume',
          'Which skills on my resume deserve deeper brushing up for my target role?',
          'Explain how to discuss technologies I used briefly without overclaiming',
        ],
        templateGuide: `**Tier 1 (Expert):** Internals & trade-offs · **Tier 2 (Proficient):** Idioms & pitfalls · **Tier 3 (Familiar):** Honest scope.`,
      },
      {
        id: 'experience-practice' satisfies ResumeTopic,
        label: 'Experience',
        description: 'Practice questions tying past roles directly to the target role.',
        quickPrompts: [
          'Ask 5 experience-based questions connecting my background to the target role',
          'Help me explain a job transition or career gap clearly and confidently',
          'Draft concise stories linking my past impact to this role’s priorities',
        ],
        templateGuide: `Name the **pattern**, share one **quantified example**, connect to the **target role's first 90 days**.`,
      },
    ],
  },
  {
    id: 'practice',
    label: 'Practice Mode',
    shortLabel: 'Practice',
    description: 'Simulated interview questions with structured coaching feedback.',
    topics: [
      {
        id: 'general',
        label: 'Mock Session',
        description: 'Interactive Q&A with feedback, rubric score, and refined answer.',
        quickPrompts: [
          'Start a technical interview mock round',
          'Start a behavioral STAR mock round',
          'Ask a question directly from my uploaded resume',
        ],
        templateGuide: `Pick a **target role** and **difficulty** in Settings, click **Start Round**, draft your answer, and click **Evaluate Answer**.`,
      },
    ],
  },
];

export const POSITION_PRESETS: Array<{ id: WindowPositionPreset; label: string; short: string }> = [
  { id: 'top-left', label: 'Top Left', short: 'TL' },
  { id: 'top-right', label: 'Top Right', short: 'TR' },
  { id: 'center', label: 'Center', short: 'C' },
  { id: 'bottom-left', label: 'Bottom Left', short: 'BL' },
  { id: 'bottom-right', label: 'Bottom Right', short: 'BR' },
];

export const SHORTCUT_DEFINITIONS = [
  { id: 'toggle-overlay', accelerator: 'CommandOrControl+Shift+Space', label: 'Show / Hide Overlay' },
  { id: 'toggle-listening', accelerator: 'CommandOrControl+Shift+L', label: 'Start / Stop Mic Listening' },
  { id: 'toggle-notes', accelerator: 'CommandOrControl+Shift+N', label: 'Toggle Private Notes' },
  { id: 'pos-top-left', accelerator: 'CommandOrControl+Shift+1', label: 'Move to Top-Left' },
  { id: 'pos-top-right', accelerator: 'CommandOrControl+Shift+2', label: 'Move to Top-Right' },
  { id: 'pos-bottom-left', accelerator: 'CommandOrControl+Shift+3', label: 'Move to Bottom-Left' },
  { id: 'pos-bottom-right', accelerator: 'CommandOrControl+Shift+4', label: 'Move to Bottom-Right' },
  { id: 'opacity-up', accelerator: 'CommandOrControl+Shift+Up', label: 'Increase Opacity (+10%)' },
  { id: 'opacity-down', accelerator: 'CommandOrControl+Shift+Down', label: 'Decrease Opacity (−10%)' },
] as const;

export const PLATFORM_COMPATIBILITY_MATRIX = [
  {
    os: 'Windows 10 (2004+) / Windows 11',
    api: 'SetWindowDisplayAffinity (WDA_EXCLUDEFROMCAPTURE)',
    support: 'Supported',
    notes: 'Excluded from most standard OS/screen-capture APIs. Hardware capture cards or privileged drivers may still capture it.',
  },
  {
    os: 'Windows 10 (pre-2004)',
    api: 'SetWindowDisplayAffinity (WDA_MONITOR)',
    support: 'Partial',
    notes: 'Appears as a solid black rectangle in captures rather than fully hidden.',
  },
  {
    os: 'macOS (12 Monterey – 15 Sequoia)',
    api: 'NSWindow.sharingType = NSWindowSharingNone',
    support: 'Partial / OS-dependent',
    notes: 'Supported on legacy Quartz capture; macOS 15+ ScreenCaptureKit apps may behave differently. Always verify before sharing.',
  },
  {
    os: 'Linux (X11 / Wayland)',
    api: 'No standardized Electron API',
    support: 'Unavailable',
    notes: 'Electron setContentProtection() is a no-op on Linux. Treat windows as visible in screen sharing.',
  },
] as const;
