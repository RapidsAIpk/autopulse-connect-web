// app.js: opening a chat in the Inbox shows at once that it is loading (the chat row you clicked is marked and the
// chat side shows "Loading chat…"), instead of nothing happening until the server answered. Same request, same chat,
// same error toast; display only. Used by scripts/port-legacy.mjs; styles in src/app/(app)/dashboard-square.css.
export const INBOX_LOADING = [
  [
    "async function openContact(phone) {\n  let data;\n  try {\n    data = await api(`/api/contacts/${encodeURIComponent(phone)}`);\n  } catch (error) {\n",
    `/** Shows that a chat is opening (the clicked row and the chat side); returns the function that clears it. */
function showChatOpening() {
  const row = document.activeElement?.closest?.(".contact") || null;
  const panel = document.querySelector(".thread-panel");
  row?.classList.add("opening");
  panel?.classList.add("chat-opening");
  return () => { row?.classList.remove("opening"); panel?.classList.remove("chat-opening"); };
}

async function openContact(phone) {
  let data;
  const opened = showChatOpening();
  try {
    data = await api(\`/api/contacts/\${encodeURIComponent(phone)}\`);
  } catch (error) {
    opened();
`,
  ],
  [
    "  const { contact, messages } = data;\n  if (state.active?.phone !== contact?.phone) journeyAction(\"chat.open\"",
    "  opened();\n  const { contact, messages } = data;\n  if (state.active?.phone !== contact?.phone) journeyAction(\"chat.open\"",
  ],
];

/** Applies the patches; throws if one no longer matches exactly once. */
export function applyInboxLoading(src) {
  const eol = src.includes("\r\n") ? "\r\n" : "\n";
  for (const [lfFrom, lfTo] of INBOX_LOADING) {
    const from = lfFrom.replace(/\n/g, eol);
    const to = lfTo.replace(/\n/g, eol);
    const n = src.split(from).length - 1;
    if (n !== 1) throw new Error(`app.js inbox loading patch: expected 1 match, found ${n}: ${lfFrom.slice(0, 70)}`);
    src = src.replace(from, () => to);
  }
  return src;
}
