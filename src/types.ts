export type GuideCategory = "general" | "government" | "laws" | "curriculum" | "analysis";

export type UserRolePreference = "citizen" | "student" | "both";

export type ResponseStyleMode = "balanced" | "fast" | "analytical" | "creative";

export interface SiteConfig {
  siteTitle: string;
  defaultResponseStyle: ResponseStyleMode;
  defaultIdentityPrompt: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  userRole: UserRolePreference;
  studyStage?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ChatSession {
  id: string;
  userId: string;
  title: string;
  category: GuideCategory;
  lastMessagePreview: string;
  messageCount: number;
  pinned?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  userId: string;
  chatId: string;
  role: "user" | "model";
  content: string;
  category: GuideCategory;
  attachmentName?: string;
  sources?: GroundingSource[];
  createdAt?: unknown;
}

export interface SavedGuide {
  id: string;
  userId: string;
  title: string;
  content: string;
  category: GuideCategory;
  createdAt?: unknown;
}

export interface SharedChatMessageSnapshot {
  role: "user" | "model";
  content: string;
  attachmentName?: string;
}

export interface SharedChatSnapshot {
  id: string;
  ownerId: string;
  title: string;
  category: GuideCategory;
  authorName: string;
  messages: SharedChatMessageSnapshot[];
  createdAt?: unknown;
}

export interface QuestionSuggestion {
  id: string;
  category: GuideCategory;
  title: string;
  prompt: string;
  hint: string;
}
