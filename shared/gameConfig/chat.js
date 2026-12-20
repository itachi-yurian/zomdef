/** Quick chat: players send an index into this list, never free text. */
export const QUICK_CHAT = [
  'Help!', 'Follow me!', 'Build here!', 'Defend the core!', 'Need ammo!', 'Thanks!', 'Nice!', 'Good game!',
  '😀', '😂', '😱', '👍', '❤️', '🔥', '💀', '🧟',
];
export const QUICK_CHAT_COOLDOWN = 1.2; // seconds between messages per player
export const isEmojiChat = (i) => i >= 8;
