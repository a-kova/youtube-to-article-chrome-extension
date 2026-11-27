export default defineBackground(() => {
  // Toolbar button opens the side panel.
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch((e: unknown) => console.error('[yta] sidePanel', e));
});
