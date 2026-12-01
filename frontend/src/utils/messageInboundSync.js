import { playMessageNotificationSound } from "./notificationSounds";
import { showBrowserNotification } from "./browserNotifications";
import { showInfo } from "../components/shared/NotificationContainer";

let baselineReady = false;
let lastInboundKey = null;
let activeConversationKey = null;

/** Which chat/group the user is actively viewing (suppresses sound for that thread). */
export function setActiveMessageConversationKey(key) {
  activeConversationKey = key ?? null;
}

export function clearActiveMessageConversationKey() {
  activeConversationKey = null;
}

export function getActiveMessageConversationKey() {
  return activeConversationKey;
}

function shouldPlayMessageSound(conversationKey) {
  if (!conversationKey) return true;
  return activeConversationKey !== conversationKey;
}

/**
 * Call after each poll of GET /messages/unread-count (includes latestInbound).
 * @param {{ key: string, conversationKey: string, sentAt?: string, senderName?: string, groupName?: string } | null | undefined} latestInbound
 */
export function processLatestInbound(latestInbound) {
  if (!latestInbound?.key) return;

  const { key, conversationKey, senderName, groupName } = latestInbound;

  if (!baselineReady) {
    lastInboundKey = key;
    baselineReady = true;
    return;
  }

  if (key === lastInboundKey) return;

  lastInboundKey = key;
  if (!shouldPlayMessageSound(conversationKey)) return;

  const isGroup = String(conversationKey || "").startsWith("group:");
  let title;
  let body;
  if (isGroup) {
    title = groupName ? `New message in ${groupName}` : "New group message";
    body = senderName
      ? `${senderName} sent a message in the group.`
      : "You have a new message in a group chat.";
  } else {
    title = senderName || "New message";
    body = senderName
      ? `${senderName} sent you a message.`
      : "You have a new chat message.";
  }

  showInfo(title, body);

  const tabHidden = typeof document !== "undefined" && document.hidden;
  if (tabHidden) {
    showBrowserNotification({
      title,
      body,
      tag: `crm-msg-${key}`,
    });
  }
  void playMessageNotificationSound();
}

export function resetMessageInboundBaseline() {
  baselineReady = false;
  lastInboundKey = null;
  activeConversationKey = null;
}

/** Build conversation key for a direct chat (uses staff id). */
export function directConversationKey(staffId) {
  if (staffId == null) return null;
  return `direct:${staffId}`;
}

/** Build conversation key for a group chat. */
export function groupConversationKey(groupId) {
  if (groupId == null) return null;
  return `group:${groupId}`;
}
