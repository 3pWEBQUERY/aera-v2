const chars = (list: string) => list.split(' ');

/** Auswahl fürs Textfeld. Jedes andere Emoji der Tastatur geht auch. */
export const EMOJI = {
  faces: chars(
    '😀 😃 😄 😁 😅 😂 🤣 😊 🙂 🙃 😉 😍 🥰 😘 😋 😜 🤪 🤗 🤭 🤔 🤨 😐 😏 🙄 😬 😌 😴 😎 🤓 🥳 🤩 😮 😳 🥺 😢 😭 😤 😡 🤯 😱 😇 🤠',
  ),
  gestures: chars('👍 👎 👏 🙌 🙏 🤝 👋 ✌️ 🤞 🤟 🤘 👌 💪 👀 🫶 🙈 🙉 🙊'),
  hearts: chars('❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💖 💕 💔 🔥 ✨ ⭐ 💯 ✅ ❗ ❓'),
  things: chars(
    '🎉 🎂 🎁 🏆 🎵 🎤 🎸 🎧 🎬 📷 🎨 🎮 📚 ✏️ 💻 📱 ⏰ 💡 🚀 ✈️ 🌍 🏔️ 🌞 🌙 🌈 🌸 🐶 🐱 ☕ 🍕 🍻 🥂',
  ),
};
