"use client";

// Renders an old page's exact <body> markup, then starts its ported screen code (src/legacy) once.
// The wrapper uses `display: contents`, so the old CSS sees the same layout boxes as before.
import { useEffect, useLayoutEffect } from "react";
import { addPasswordToggles } from "@/lib/passwordToggle";
import { addPlaceholders, showBrandTextInCard } from "@/lib/formPlaceholders";
import { addDashCardIcons } from "@/lib/dashCardIcons";
import { addUserMenu } from "@/lib/userMenu";
import { addInboxStatIcons } from "@/lib/inboxStatIcons";
import { addVisitorCardIcons } from "@/lib/visitorCardIcons";
import { addStoreRowActions } from "@/lib/storeRowActions";
import { addTeamRowActions } from "@/lib/teamRowActions";
import { addChatWidgetTabs } from "@/lib/chatWidgetTabs";
import { addSettingsNavIcons } from "@/lib/settingsNavIcons";
import { addMobileMenu } from "@/lib/mobileMenu";
import { addSettingsSubNav } from "@/lib/settingsSubNav";
import appMarkup from "@/legacy/markup/app";
import signupMarkup from "@/legacy/markup/signup";
import forgotMarkup from "@/legacy/markup/forgot";
import resetMarkup from "@/legacy/markup/reset";
import demoMarkup from "@/legacy/markup/demo";
import contactMarkup from "@/legacy/markup/contact";
import termsMarkup from "@/legacy/markup/terms";
import privacyMarkup from "@/legacy/markup/privacy";
import widgetTestMarkup from "@/legacy/markup/widgetTest";

/** Old app.html loaded twilio-voice.min.js as a global; the ported app.js still reads window.Twilio.Device. */
async function loadVoiceSdk() {
  const { Device } = await import("@twilio/voice-sdk");
  (window as unknown as { Twilio: unknown }).Twilio = { Device };
}

const account = () => import("@/legacy/account.js").then(() => import("@/legacy/site.js"));
const site = () => import("@/legacy/site.js");

const PAGES = {
  app: { markup: appMarkup, start: () => loadVoiceSdk().catch(() => {}).then(() => import("@/legacy/app.js")) },
  signup: { markup: signupMarkup, page: "signup", start: account },
  forgot: { markup: forgotMarkup, page: "forgot", start: account },
  reset: { markup: resetMarkup, page: "reset", start: account },
  demo: { markup: demoMarkup, page: "demo", start: account },
  contact: { markup: contactMarkup, page: "contact", start: account },
  terms: { markup: termsMarkup, start: site },
  privacy: { markup: privacyMarkup, start: site },
  widgetTest: { markup: widgetTestMarkup, start: () => import("@/legacy/widget-test.js") },
} as const;

export type LegacyPageName = keyof typeof PAGES;

const started = new Set<string>();

export function LegacyPage({ name }: { name: LegacyPageName }) {
  const def = PAGES[name];
  // Before paint, so the page never shows without them.
  useLayoutEffect(() => {
    if (name === "signup" || name === "demo" || name === "contact") addPlaceholders(document);
    if (name === "contact") showBrandTextInCard(document);
    if (name === "app") {
      addDashCardIcons(document);
      addInboxStatIcons(document);
      addVisitorCardIcons(document);
      addStoreRowActions(document);
      addTeamRowActions(document);
      addChatWidgetTabs(document);
      addSettingsNavIcons(document);
      addSettingsSubNav(document); // after addChatWidgetTabs: it lists those section buttons
      addMobileMenu(document);
      addUserMenu(document); // before app.js starts, so it wires the moved buttons where they now are
    }
  }, [name]);
  useEffect(() => {
    if (name === "signup" || name === "reset") addPasswordToggles(document);
    if (started.has(name)) return; // the old scripts ran once per page load (also guards React dev double-effects)
    started.add(name);
    if ("page" in def) document.body.dataset.page = def.page;
    void def.start();
  }, [name, def]);
  return <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: def.markup }} />;
}
