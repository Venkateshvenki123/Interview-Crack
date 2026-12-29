import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AIUsageSummary,
  ConversationTurn,
  QuestionCategory,
  TokenUsage,
  TranscriptEntry,
  VoiceClientMessage,
  VoiceConfig,
  VoicePipelineState,
  VoiceServerMessage,
} from '@shared/types';
import { VadAudioRecorder, WebSpeechEngine } from '../utils/audioRecorder';

export interface ActiveAIResponse {
  requestId: string;
  question: string;
  category: QuestionCategory;
  isFollowUp: boolean;
  answer: string;
  streaming: boolean;
  error?: string;
  provider?: string;
  model?: string;
  usage?: TokenUsage;
}

export function useVoiceAssistant(voiceConfig: VoiceConfig, onToast: (msg: string) => void) {
  const [wsConnected, setWsConnected] = useState(false);
  const [pipelineState, setPipelineState] = useState<VoicePipelineState>('disconnected');
  const [stateDetail, setStateDetail] = useState<string>('');
  const [isListening, setIsListening] = useState(false);
  const [isSpeechDetected, setIsSpeechDetected] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [interimText, setInterimText] = useState('');
  const [activeResponse, setActiveResponse] = useState<ActiveAIResponse | null>(null);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [usageSummary, setUsageSummary] = useState<AIUsageSummary | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isSpeakingTTS, setIsSpeakingTTS] = useState(false);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const vadRef = useRef<VadAudioRecorder | null>(null);
  const speechRef = useRef<WebSpeechEngine | null>(null);
  const voiceConfigRef = useRef(voiceConfig);
  const isListeningRef = useRef(false);

  voiceConfigRef.current = voiceConfig;
  isListeningRef.current = isListening;

  useEffect(() => {
    vadRef.current?.updateConfig(voiceConfig);
  }, [voiceConfig]);

  const sendWS = useCallback((msg: VoiceClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const stopTTS = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingTTS(false);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!('speechSynthesis' in window) || !text.trim()) return;
      stopTTS();
      const plain = text
        .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
        .replace(/[`*_#>-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.lang = voiceConfigRef.current.language === 'en' ? 'en-US' : voiceConfigRef.current.language;
      utterance.rate = 1.02;
      utterance.onstart = () => setIsSpeakingTTS(true);
      utterance.onend = () => setIsSpeakingTTS(false);
      utterance.onerror = () => setIsSpeakingTTS(false);
      window.speechSynthesis.speak(utterance);
    },
    [stopTTS]
  );

  const refreshMicrophones = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      setMicrophones(devices.filter((d) => d.kind === 'audioinput'));
    } catch {
      // ignore
    }
  }, []);

  // Connect to authenticated local WebSocket voice server
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;

    const loadInitial = async () => {
      const saved = await window.interviewAPI.listTranscripts();
      if (!cancelled && saved.length > 0) setTranscripts(saved);
      void refreshMicrophones();
    };

    const connect = async () => {
      if (cancelled) return;
      try {
        const session = await window.interviewAPI.getVoiceSession();
        if (cancelled) return;

        const ws = new WebSocket(session.wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(JSON.stringify({ type: 'auth', token: session.token }));
        };

        ws.onmessage = (ev) => {
          let msg: VoiceServerMessage;
          try {
            msg = JSON.parse(String(ev.data)) as VoiceServerMessage;
          } catch {
            return;
          }

          switch (msg.type) {
            case 'auth-ok':
              setWsConnected(true);
              setVoiceError(null);
              break;
            case 'auth-error':
              setWsConnected(false);
              setVoiceError(msg.error);
              break;
            case 'state':
              setPipelineState(msg.state);
              setStateDetail(msg.detail || '');
              break;
            case 'transcript':
              if (!msg.entry.isFinal) {
                setInterimText(msg.entry.text);
              } else {
                setInterimText('');
                setTranscripts((prev) => [...prev, msg.entry].slice(-200));
              }
              break;
            case 'question-detected':
              setTranscripts((prev) =>
                prev.map((e) => (e.id === msg.entryId ? { ...e, answered: true } : e))
              );
              break;
            case 'ai-start':
              setVoiceError(null);
              stopTTS();
              setActiveResponse({
                requestId: msg.requestId,
                question: msg.question,
                category: msg.category,
                isFollowUp: msg.isFollowUp,
                answer: '',
                streaming: true,
              });
              break;
            case 'ai-meta':
              setActiveResponse((prev) =>
                prev && prev.requestId === msg.requestId
                  ? { ...prev, provider: msg.provider, model: msg.model }
                  : prev
              );
              break;
            case 'ai-chunk':
              setActiveResponse((prev) =>
                prev && prev.requestId === msg.requestId
                  ? { ...prev, answer: prev.answer + msg.content }
                  : prev
              );
              break;
            case 'ai-done':
              setActiveResponse((prev) =>
                prev && prev.requestId === msg.requestId
                  ? {
                      ...prev,
                      streaming: false,
                      answer: msg.turn.answer,
                      provider: msg.provider ?? prev.provider,
                      model: msg.model ?? prev.model,
                      usage: msg.usage ?? prev.usage,
                    }
                  : prev
              );
              if (voiceConfigRef.current.autoSpeakResponse && msg.turn.answer) {
                speakText(msg.turn.answer);
              }
              break;
            case 'usage-updated':
              setUsageSummary(msg.usage);
              break;
            case 'ai-error':
              setVoiceError(msg.error);
              setActiveResponse((prev) =>
                prev && (!msg.requestId || prev.requestId === msg.requestId)
                  ? { ...prev, streaming: false, error: msg.error }
                  : prev
              );
              break;
            case 'context-updated':
              setTurns(msg.turns);
              break;
            case 'transcripts-cleared':
              setTranscripts([]);
              setInterimText('');
              break;
            case 'notice':
              onToast(msg.message);
              break;
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          setPipelineState('disconnected');
          if (!cancelled) {
            reconnectTimer = window.setTimeout(() => void connect(), 1500);
          }
        };

        ws.onerror = () => {
          // onclose handles reconnect
        };
      } catch {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => void connect(), 2000);
        }
      }
    };

    void loadInitial();
    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      vadRef.current?.stop();
      speechRef.current?.stop();
      stopTTS();
      wsRef.current?.close();
    };
  }, [onToast, refreshMicrophones, speakText, stopTTS]);

  const stopListening = useCallback(() => {
    vadRef.current?.stop();
    speechRef.current?.stop();
    setIsListening(false);
    setIsSpeechDetected(false);
    setAudioLevel(0);
    setInterimText('');
    sendWS({ type: 'set-listening', active: false });
  }, [sendWS]);

  const startListening = useCallback(async () => {
    setVoiceError(null);
    const perm = await window.interviewAPI.requestMicPermission();
    if (!perm.granted) {
      setVoiceError(perm.message || 'Microphone permission is required for live voice listening.');
      return;
    }

    const cfg = voiceConfigRef.current;
    try {
      if (cfg.engine === 'web-speech') {
        const engine = new WebSpeechEngine();
        speechRef.current = engine;
        engine.start(cfg.language, {
          onResult: (text, isFinal, confidence) => {
            sendWS({
              type: 'transcript-text',
              text,
              isFinal,
              confidence,
              source: 'web-speech',
              language: cfg.language,
            });
          },
          onError: (msg) => {
            setVoiceError(msg);
            if (/network|denied/i.test(msg)) stopListening();
          },
        });
      } else {
        const recorder = new VadAudioRecorder();
        vadRef.current = recorder;
        await recorder.start(cfg, {
          onLevel: (lvl) => setAudioLevel(lvl),
          onSpeechActive: (active) => setIsSpeechDetected(active),
          onSegment: (audioBase64, mimeType) => {
            sendWS({
              type: 'audio-segment',
              audioBase64,
              mimeType,
              language: cfg.language,
            });
          },
          onError: (msg) => setVoiceError(msg),
        });
      }

      setIsListening(true);
      sendWS({ type: 'set-listening', active: true });
      void refreshMicrophones();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not access the microphone. Check your OS permissions.';
      setVoiceError(message);
      stopListening();
    }
  }, [refreshMicrophones, sendWS, stopListening]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
    } else {
      void startListening();
    }
  }, [startListening, stopListening]);

  const askManual = useCallback(
    (text: string, transcriptId?: string) => {
      setVoiceError(null);
      sendWS({ type: 'ask-manual', text, transcriptId });
    },
    [sendWS]
  );

  const cancelAI = useCallback(() => {
    sendWS({ type: 'cancel-ai' });
    setActiveResponse((prev) => (prev ? { ...prev, streaming: false } : null));
  }, [sendWS]);

  const clearTranscripts = useCallback(() => {
    sendWS({ type: 'clear-transcripts' });
    setTranscripts([]);
    setInterimText('');
    onToast('Transcripts cleared');
  }, [onToast, sendWS]);

  const clearContext = useCallback(() => {
    sendWS({ type: 'clear-context' });
    setTurns([]);
    setActiveResponse(null);
    onToast('Conversation context cleared');
  }, [onToast, sendWS]);

  const clearAllVoiceHistory = useCallback(() => {
    sendWS({ type: 'clear-transcripts' });
    sendWS({ type: 'clear-context' });
    setTranscripts([]);
    setInterimText('');
    setTurns([]);
    setActiveResponse(null);
    setVoiceError(null);
    onToast('Transcripts and conversation cleared');
  }, [onToast, sendWS]);

  return {
    wsConnected,
    pipelineState,
    stateDetail,
    isListening,
    isSpeechDetected,
    audioLevel,
    transcripts,
    interimText,
    activeResponse,
    turns,
    usageSummary,
    voiceError,
    isSpeakingTTS,
    microphones,
    startListening,
    stopListening,
    toggleListening,
    askManual,
    cancelAI,
    clearTranscripts,
    clearContext,
    clearAllVoiceHistory,
    speakText,
    stopTTS,
    refreshMicrophones,
  };
}
