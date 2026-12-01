import defaultSoundUrl from "../assets/notification/notification_sound.mp3";
import delaySoundUrl from "../assets/notification/delay_notification.mp3";
import messagesSoundUrl from "../assets/notification/messages_notification.mp3";

/** Matches backend NOTIFICATION_TYPES.JOB_DELAYED */
export const NOTIFICATION_TYPE_JOB_DELAYED = "job_delayed";

function playUrlNTimes(src, times) {
  return new Promise((resolve) => {
    if (times <= 0) {
      resolve();
      return;
    }
    const audio = new Audio(src);
    let completed = 0;
    const onEnded = () => {
      completed += 1;
      if (completed >= times) {
        audio.removeEventListener("ended", onEnded);
        resolve();
        return;
      }
      audio.currentTime = 0;
      audio.play().catch(() => {
        audio.removeEventListener("ended", onEnded);
        resolve();
      });
    };
    audio.addEventListener("ended", onEnded);
    audio.play().catch(() => {
      audio.removeEventListener("ended", onEnded);
      resolve();
    });
  });
}

/**
 * Plays the in-app notification sound: 2 repeats by default, 5 for job delay alerts.
 * @param {string} [type] - Notification `type` from API
 * @returns {Promise<void>}
 */
export function playNotificationSoundForType(type) {
  const isDelay = type === NOTIFICATION_TYPE_JOB_DELAYED;
  const src = isDelay ? delaySoundUrl : defaultSoundUrl;
  const times = isDelay ? 5 : 2;
  return playUrlNTimes(src, times);
}

/** Plays once when a new chat/group message arrives. */
export function playMessageNotificationSound() {
  return playUrlNTimes(messagesSoundUrl, 1);
}
