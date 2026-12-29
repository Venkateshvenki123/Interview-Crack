import type { QuestionAnalysis, QuestionCategory } from '../../src/shared/types';

interface SeenEntry {
  normalized: string;
  tokens: Set<string>;
  at: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'to', 'of', 'in', 'on', 'for', 'and', 'or',
  'with', 'as', 'at', 'by', 'that', 'this', 'it', 'be', 'do', 'does', 'did', 'you', 'your',
  'me', 'my', 'we', 'our', 'can', 'could', 'would', 'should', 'please', 'okay', 'ok', 'yeah',
  'um', 'uh', 'like', 'so', 'actually', 'basically', 'just', 'well', 'right',
]);

const FILLER_ONLY = /^(ok|okay|yeah|yes|no|right|got it|makes sense|cool|great|thanks|thank you|hello|hi|good morning|good afternoon|good evening|can you hear me|am i audible|you are audible|sure|hmm|uh|um|alright|fine|nice)[.!?,\s]*$/i;

const QUESTION_STARTERS = /^(what|whats|what's|why|how|when|where|which|who|whom|whose|can|could|would|should|will|do|does|did|is|are|was|were|have|has|had|explain|describe|walk me through|tell me about|tell me|share|compare|differentiate|implement|write|design|architect|build|create|debug|optimize|solve|reverse|find|check|sort|calculate|give me|draft|help me|suggest|recommend|translate|summarize|suppose|imagine|let's say)\b/i;

const INCOMPLETE_ENDINGS = /\b(and|or|but|because|so|if|when|while|between|versus|vs|of|in|on|at|to|for|with|about|like|such as|that|which|how to|can you|could you|would you|what is the|what are the|explain the|design a|implement a)\s*$/i;

const FOLLOW_UP_PATTERNS = /\b(what about|how about|and if|what if|why not|how would you scale it|what is its complexity|time complexity of that|space complexity of that|can we optimize (it|that|this)|trade[- ]?offs? (of that|there|here)|elaborate on that|go deeper|tell me more|follow[- ]?up|instead of that|in that case|that approach|this solution|for that|that one|same problem|next step|edge cases)\b/i;

const SYSTEM_DESIGN_KEYWORDS = /\b(system design|architecture|scale|scalability|scalable|high availability|load balancer|sharding|partitioning|microservices|rate limiter|url shortener|notification service|chat app|news feed|distributed|caching layer|distributed cache|redis|cdn|message queue|kafka|rabbitmq|pub\/sub|cap theorem|consistency|replication|throughput|qps|multi[- ]?region|fault toleran)\b/i;

const CODING_KEYWORDS = /\b(write code|implement|algorithm|function|method|leetcode|linked list|binary tree|bst|graph|bfs|dfs|dynamic programming|memoization|dp|backtracking|two pointers|sliding window|heap|priority queue|stack|queue|hash ?map|trie|sort|quicksort|mergesort|binary search|lru cache|palindrome|anagram|subarray|substring|time complexity|space complexity|big[- ]?o|o\(n|o\(log|o\(1|recursion|iterative)\b/i;

const BEHAVIORAL_KEYWORDS = /\b(tell me about a time|give me an example|describe a situation|conflict|disagree|disagreement|challenge|difficult|failure|mistake|proud of|leadership|led a team|mentor|stakeholder|tight deadline|pressure|prioritiz|feedback|handled|collaborat|cross[- ]?team|star method)\b/i;

const HR_KEYWORDS = /\b(salary|compensation|ctc|expected ctc|notice period|relocat|why (should we hire|do you want to work|are you leaving|this company|this role)|strengths and weaknesses|greatest weakness|greatest strength|where do you see yourself|career goal|five years|culture fit|work style|remote|hybrid|joining date|availability|introduce yourself|tell me about yourself|your hobbies|free time|about you|where are you from|family background|motivation|why you)\b/i;

const TECHNICAL_KEYWORDS = /\b(acid|sql|nosql|database|index|indexing|b[- ]?tree|join|transaction|isolation|normalization|rest\s+(api|vs|and|or)|graphql|grpc|websocket|http|https|tls|ssl|oauth|jwt|cors|event loop|promise|async|await|closure|hoisting|prototype|typescript|javascript|python|java|c\+\+|golang|rust|react|hooks|useeffect|virtual dom|node\.?js|docker|kubernetes|ci\/cd|git|memory leak|deadlock|concurrency|multithreading|mutex|semaphore|tcp|udp|dns|oop|solid|design pattern|singleton|factory|observer|dependency injection|compiler|kernel|cpu|ram|thread|process|api|backend|frontend|cloud|aws|azure|gcp|linux)\b/i;

export class QuestionDetector {
  private readonly recent: SeenEntry[] = [];
  private readonly dedupWindowMs: number;
  private readonly similarityThreshold: number;

  constructor(options?: { dedupWindowMs?: number; similarityThreshold?: number }) {
    this.dedupWindowMs = options?.dedupWindowMs ?? 120_000; // 2 min
    this.similarityThreshold = options?.similarityThreshold ?? 0.78;
  }

  public analyze(rawText: string, hasPriorContext: boolean): QuestionAnalysis {
    const cleaned = rawText.trim().replace(/\s+/g, ' ');
    const normalized = this.normalize(cleaned);
    const tokens = this.tokenize(normalized);

    if (!cleaned || cleaned.length < 6 || FILLER_ONLY.test(cleaned)) {
      return {
        isQuestion: false,
        category: 'general',
        confidence: 0,
        isIncomplete: false,
        isFollowUp: false,
        isDuplicate: false,
        reason: 'Filler or too short',
        normalizedText: normalized,
      };
    }

    const words = cleaned.split(/\s+/).filter(Boolean);
    const endsWithQuestionMark = /\?\s*$/.test(cleaned);
    const startsLikeQuestion = QUESTION_STARTERS.test(cleaned);
    const hasEmbeddedAsk =
      /\b(can you|could you|would you|tell me|explain|difference between|how do you|how would you|what do you|why did you|walk me through)\b/i.test(
        cleaned
      );
    const isFollowUpCue = hasPriorContext && FOLLOW_UP_PATTERNS.test(cleaned);

    // Check completeness
    const trailingEllipsis = /\.\.\.\s*$/.test(cleaned);
    const incompleteEnding = INCOMPLETE_ENDINGS.test(cleaned.replace(/[.,;:\-–]+$/, ''));
    const tooShortFragment =
      (startsLikeQuestion || hasEmbeddedAsk) && words.length <= 3 && !endsWithQuestionMark && !isFollowUpCue;
    const isIncomplete = Boolean(
      (startsLikeQuestion || hasEmbeddedAsk || isFollowUpCue) &&
        !endsWithQuestionMark &&
        (trailingEllipsis || incompleteEnding || tooShortFragment)
    );

    // Score question likelihood
    let score = 0;
    const reasons: string[] = [];
    if (endsWithQuestionMark) {
      score += 0.55;
      reasons.push('question mark');
    }
    if (startsLikeQuestion) {
      score += 0.45;
      reasons.push('interrogative/imperative starter');
    }
    if (hasEmbeddedAsk) {
      score += 0.35;
      reasons.push('embedded question phrase');
    }
    if (isFollowUpCue) {
      score += 0.4;
      reasons.push('follow-up cue');
    }

    // Domain keywords give a small boost when paired with phrasing
    const category = this.classifyCategory(cleaned, isFollowUpCue);
    if (category !== 'general' && score > 0) {
      score += 0.12;
      reasons.push(`${category} intent`);
    }

    const confidence = Math.min(1, Number(score.toFixed(2)));
    const isQuestion = confidence >= 0.45 && (words.length >= 3 || isFollowUpCue || endsWithQuestionMark);

    // Deduplication check ONLY for finalized non-incomplete questions
    let isDuplicate = false;
    if (isQuestion && !isIncomplete) {
      this.pruneOld();
      isDuplicate = this.isSimilarToRecent(normalized, tokens);
      if (!isDuplicate) {
        this.recent.push({ normalized, tokens, at: Date.now() });
      } else {
        reasons.push('duplicate skipped');
      }
    }

    return {
      isQuestion,
      category,
      confidence,
      isIncomplete,
      isFollowUp: isFollowUpCue,
      isDuplicate,
      reason: reasons.join(', ') || 'Statement',
      normalizedText: normalized,
    };
  }

  public recordAccepted(rawText: string): void {
    const normalized = this.normalize(rawText);
    const tokens = this.tokenize(normalized);
    this.pruneOld();
    if (!this.isSimilarToRecent(normalized, tokens)) {
      this.recent.push({ normalized, tokens, at: Date.now() });
    }
  }

  public reset(): void {
    this.recent.length = 0;
  }

  private classifyCategory(text: string, isFollowUpCue: boolean): QuestionCategory {
    if (CODING_KEYWORDS.test(text) && !/\b(system design|architecture|microservices|load balancer|sharding|url shortener|rate limiter)\b/i.test(text)) {
      return 'coding';
    }
    if (SYSTEM_DESIGN_KEYWORDS.test(text)) return 'system-design';
    if (CODING_KEYWORDS.test(text)) return 'coding';
    if (BEHAVIORAL_KEYWORDS.test(text)) return 'behavioral';
    if (HR_KEYWORDS.test(text)) return 'hr';
    if (TECHNICAL_KEYWORDS.test(text)) return 'technical';
    if (isFollowUpCue) return 'follow-up';
    return 'general';
  }

  private normalize(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\w\s+#.]/g, ' ')
      .replace(/\b(um|uh|like|you know|actually|basically|please)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private tokenize(normalized: string): Set<string> {
    const words = normalized.split(/\s+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
    return new Set(words);
  }

  private isSimilarToRecent(normalized: string, tokens: Set<string>): boolean {
    if (!normalized) return false;
    for (const entry of this.recent) {
      if (entry.normalized === normalized) return true;
      if (tokens.size >= 2 && entry.tokens.size >= 2) {
        let overlap = 0;
        for (const t of tokens) {
          if (entry.tokens.has(t)) overlap++;
        }
        const union = tokens.size + entry.tokens.size - overlap;
        if (union > 0 && overlap / union >= this.similarityThreshold) {
          return true;
        }
      }
    }
    return false;
  }

  private pruneOld(): void {
    const cutoff = Date.now() - this.dedupWindowMs;
    while (this.recent.length > 0 && this.recent[0].at < cutoff) {
      this.recent.shift();
    }
  }
}
