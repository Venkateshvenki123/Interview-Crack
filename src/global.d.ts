import type { InterviewCompanionAPI } from '../electron/preload';

declare global {
  interface Window {
    interviewAPI: InterviewCompanionAPI;
  }
}

export {};
