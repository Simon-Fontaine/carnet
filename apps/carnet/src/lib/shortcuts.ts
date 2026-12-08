/**
 * Keyboard shortcuts as the visitor's keyboard reads them: ⌘ on Apple
 * devices, Ctrl elsewhere. Each shortcut works with either key; redo shows
 * ⌘⇧Z on a Mac, its usual keys there.
 */
const apple = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

export const shortcuts = apple
  ? { quickJump: "⌘K", undo: "⌘Z", redo: "⌘⇧Z", print: "⌘P" }
  : { quickJump: "Ctrl K", undo: "Ctrl+Z", redo: "Ctrl+Y", print: "Ctrl+P" };
