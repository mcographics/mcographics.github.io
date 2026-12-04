"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type ConsentChoice = "essential" | "analytics";
const consentKey = "majestic-creations-privacy-consent";

function readChoice(): ConsentChoice | null {
  try {
    const saved = window.localStorage.getItem(consentKey);
    return saved === "essential" || saved === "analytics" ? saved : null;
  } catch {
    return null;
  }
}

const readServerChoice = () => undefined;

function subscribeChoice(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === consentKey || event.key === null) notify();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("privacy-consent-changed", notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("privacy-consent-changed", notify);
  };
}

function publishChoice(choice: ConsentChoice) {
  try { window.localStorage.setItem(consentKey, choice); } catch { /* Still apply the choice for this visit. */ }
  window.dispatchEvent(new CustomEvent("privacy-consent-changed", { detail: { analyticsEnabled: choice === "analytics" } }));
}

export default function PrivacyConsent() {
  const savedChoice = useSyncExternalStore(subscribeChoice, readChoice, readServerChoice);
  const [sessionChoice, setSessionChoice] = useState<ConsentChoice | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftAnalytics, setDraftAnalytics] = useState<boolean | null>(null);
  const choice = savedChoice ?? sessionChoice;
  const analyticsEnabled = draftAnalytics ?? (choice === "analytics");

  useEffect(() => {
    const openSettings = () => {
      setDraftAnalytics(null);
      setSettingsOpen(true);
    };
    window.addEventListener("open-privacy-settings", openSettings);
    return () => window.removeEventListener("open-privacy-settings", openSettings);
  }, []);

  const saveChoice = (next: ConsentChoice) => {
    publishChoice(next);
    setSessionChoice(next);
    setDraftAnalytics(null);
    setSettingsOpen(false);
  };

  if (savedChoice === undefined) return null;
  const panelOpen = choice === null || settingsOpen;

  return (
    <div className="privacy-consent-widget">
      {panelOpen ? (
        <section className="privacy-consent-panel" aria-labelledby="privacy-consent-title">
          <div className="privacy-consent-copy">
            <p className="section-kicker">Your privacy choices</p>
            <h2 id="privacy-consent-title">{settingsOpen && choice !== null ? "Privacy settings" : "Choose optional analytics"}</h2>
            <p>Essential browser storage remembers your display, accessibility, and privacy choices. Optional Google Analytics helps measure site visits and stays off unless you allow it. Read the <a href="/privacy/">Privacy Policy</a> and <a href="/cookies/">Cookie Notice</a>.</p>
          </div>
          {settingsOpen && choice !== null && (
            <label className="privacy-analytics-toggle" htmlFor="privacy-analytics">
              <input id="privacy-analytics" type="checkbox" checked={analyticsEnabled} onChange={(event) => setDraftAnalytics(event.target.checked)} />
              <span>Optional analytics<small>Allow Google Analytics measurement when it is configured.</small></span>
            </label>
          )}
          <div className="privacy-consent-actions">
            <button type="button" className="privacy-choice-button secondary" onClick={() => saveChoice("essential")}>Reject optional</button>
            {settingsOpen && choice !== null
              ? <button type="button" className="privacy-choice-button primary" onClick={() => saveChoice(analyticsEnabled ? "analytics" : "essential")}>Save preferences</button>
              : <button type="button" className="privacy-choice-button primary" onClick={() => saveChoice("analytics")}>Allow analytics</button>}
            {settingsOpen && choice !== null && <button type="button" className="privacy-choice-close" onClick={() => setSettingsOpen(false)}>Close</button>}
          </div>
        </section>
      ) : null}
    </div>
  );
}
