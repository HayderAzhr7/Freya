import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { db, handleFirestoreError, OperationType } from "./firebase";
import type {
  ChatMessage,
  ChatSession,
  GroundingSource,
  GuideCategory,
  SavedGuide,
  SharedChatMessageSnapshot,
  SharedChatSnapshot,
  UserProfile,
  UserRolePreference,
} from "../types";

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, "users", user.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      const nextDisplayName = clampString(
        user.displayName || existing.displayName || "مستخدم فريا",
        120
      );
      const nextPhoto = user.photoURL ? clampString(user.photoURL, 500) : existing.photoURL;

      if (
        nextDisplayName !== existing.displayName ||
        (nextPhoto && nextPhoto !== existing.photoURL)
      ) {
        await updateDoc(userRef, {
          displayName: nextDisplayName,
          ...(nextPhoto ? { photoURL: nextPhoto } : {}),
          userRole: existing.userRole || "both",
          ...(existing.studyStage ? { studyStage: existing.studyStage } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        ...existing,
        displayName: nextDisplayName,
        ...(nextPhoto ? { photoURL: nextPhoto } : {}),
      };
    }

    const newProfile: Record<string, unknown> = {
      uid: user.uid,
      displayName: clampString(user.displayName || "مستخدم فريا", 120),
      email: clampString(user.email || "", 200),
      ...(user.photoURL ? { photoURL: clampString(user.photoURL, 500) } : {}),
      userRole: "both",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newProfile);

    return {
      uid: user.uid,
      displayName: newProfile.displayName as string,
      email: newProfile.email as string,
      photoURL: newProfile.photoURL as string | undefined,
      userRole: "both",
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  userId: string,
  userRole: UserRolePreference,
  studyStage: string
): Promise<void> {
  const path = `users/${userId}`;
  try {
    const userRef = doc(db, "users", userId);
    await updateDoc(userRef, {
      userRole,
      studyStage: clampString(studyStage, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createChatSession(
  userId: string,
  firstPrompt: string,
  category: GuideCategory
): Promise<string> {
  const path = `users/${userId}/chats`;
  try {
    const title = clampString(firstPrompt.replace(/\s+/g, " "), 90) || "محادثة جديدة";
    const preview = clampString(firstPrompt.replace(/\s+/g, " "), 180) || "بدأت محادثة جديدة";

    const docRef = await addDoc(collection(db, "users", userId, "chats"), {
      userId,
      title,
      category,
      lastMessagePreview: preview,
      messageCount: 0,
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function togglePinChatSession(
  userId: string,
  chatId: string,
  pinned: boolean
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}`;
  try {
    const chatRef = doc(db, "users", userId, "chats", chatId);
    await updateDoc(chatRef, {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addChatMessage(
  userId: string,
  chatId: string,
  payload: {
    role: "user" | "model";
    content: string;
    category: GuideCategory;
    attachmentName?: string;
    sources?: GroundingSource[];
  }
): Promise<string> {
  const path = `users/${userId}/chats/${chatId}/messages`;
  try {
    const sanitizedContent = clampString(payload.content, 24000) || "—";
    const sanitizedSources = (payload.sources || [])
      .filter((s) => s && s.title && s.uri)
      .slice(0, 8)
      .map((s) => ({
        title: clampString(s.title, 200),
        uri: clampString(s.uri, 500),
      }));

    const msgData: Record<string, unknown> = {
      userId,
      chatId,
      role: payload.role,
      content: sanitizedContent,
      category: payload.category,
      createdAt: serverTimestamp(),
    };

    if (payload.attachmentName) {
      msgData.attachmentName = clampString(payload.attachmentName, 160);
    }

    if (sanitizedSources.length > 0) {
      msgData.sources = sanitizedSources;
    }

    const msgRef = await addDoc(
      collection(db, "users", userId, "chats", chatId, "messages"),
      msgData
    );

    const chatRef = doc(db, "users", userId, "chats", chatId);
    const preview = clampString(sanitizedContent.replace(/\s+/g, " "), 220);

    await updateDoc(chatRef, {
      category: payload.category,
      lastMessagePreview: preview,
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    return msgRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMessagesByIds(
  userId: string,
  chatId: string,
  messageIds: string[]
): Promise<void> {
  if (messageIds.length === 0) return;
  const path = `users/${userId}/chats/${chatId}/messages`;
  try {
    const batch = writeBatch(db);
    messageIds.forEach((msgId) => {
      batch.delete(doc(db, "users", userId, "chats", chatId, "messages", msgId));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteChatSession(userId: string, chatId: string): Promise<void> {
  const path = `users/${userId}/chats/${chatId}`;
  try {
    const msgsQuery = query(
      collection(db, "users", userId, "chats", chatId, "messages"),
      where("userId", "==", userId),
      limit(100)
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    msgsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, "users", userId, "chats", chatId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveBookmarkGuide(
  userId: string,
  title: string,
  content: string,
  category: GuideCategory
): Promise<string> {
  const path = `users/${userId}/bookmarks`;
  try {
    const docRef = await addDoc(collection(db, "users", userId, "bookmarks"), {
      userId,
      title: clampString(title, 160) || "دليل محفوظ",
      content: clampString(content, 24000),
      category,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteBookmarkGuide(
  userId: string,
  bookmarkId: string
): Promise<void> {
  const path = `users/${userId}/bookmarks/${bookmarkId}`;
  try {
    await deleteDoc(doc(db, "users", userId, "bookmarks", bookmarkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createSharedChatSnapshot(
  userId: string,
  payload: {
    title: string;
    category: GuideCategory;
    authorName: string;
    messages: SharedChatMessageSnapshot[];
  }
): Promise<string> {
  const path = "sharedChats";
  try {
    const sanitizedMessages = payload.messages
      .filter((m) => m && (m.role === "user" || m.role === "model") && m.content.trim().length > 0)
      .slice(-100)
      .map((m) => ({
        role: m.role,
        content: clampString(m.content, 24000) || "—",
        ...(m.attachmentName
          ? { attachmentName: clampString(m.attachmentName, 160) }
          : {}),
      }));

    const docRef = await addDoc(collection(db, "sharedChats"), {
      ownerId: userId,
      title: clampString(payload.title, 160) || "محادثة فريا",
      category: payload.category,
      authorName: clampString(payload.authorName, 120) || "مستخدم فريا",
      messages: sanitizedMessages,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getSharedChatSnapshot(
  shareId: string
): Promise<SharedChatSnapshot | null> {
  const cleanId = shareId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) return null;
  const path = `sharedChats/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, "sharedChats", cleanId));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<SharedChatSnapshot, "id">),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function buildChatsQuery(userId: string) {
  return query(
    collection(db, "users", userId, "chats"),
    where("userId", "==", userId),
    limit(40)
  );
}

export function buildMessagesQuery(userId: string, chatId: string) {
  return query(
    collection(db, "users", userId, "chats", chatId, "messages"),
    where("userId", "==", userId),
    limit(150)
  );
}

export function buildBookmarksQuery(userId: string) {
  return query(
    collection(db, "users", userId, "bookmarks"),
    where("userId", "==", userId),
    limit(50)
  );
}

export type { ChatSession, ChatMessage, SavedGuide, SharedChatSnapshot };
