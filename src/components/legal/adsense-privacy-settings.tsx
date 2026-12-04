"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { ADSENSE_PUBLISHER_ID } from "@/lib/adsense";

const SCRIPT_ID = "google-adsense";
const ADSENSE_URL = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_PUBLISHER_ID}`;
const GOOGLE_ADVERTISING_PRODUCTS = 755;
const PREFERENCE_KEY = "omh-adsense-consent";
const PREFERENCE_EVENT = "adsense-preference-change";
type Preference = "review" | "allow" | "decline";
let temporaryPreference: Preference | null = null;

function readPreference(): Preference | null {
  if (temporaryPreference) return temporaryPreference;
  try {
    const stored = window.localStorage.getItem(PREFERENCE_KEY);
    return stored === "review" || stored === "allow" || stored === "decline" ? stored : null;
  } catch {
    return null;
  }
}

function savePreference(preference: Preference) {
  try {
    window.localStorage.setItem(PREFERENCE_KEY, preference);
    temporaryPreference = null;
  } catch {
    // Bei gesperrtem Browserspeicher gilt die Auswahl nur für das aktuelle Dokument.
    temporaryPreference = preference;
  }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

function subscribeToPreference(update: () => void) {
  window.addEventListener(PREFERENCE_EVENT, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(PREFERENCE_EVENT, update);
    window.removeEventListener("storage", update);
  };
}

type ConsentData = {
  eventStatus: "tcloaded" | "cmpuishown" | "useractioncomplete";
  tcString?: string;
  listenerId: number;
  purpose?: { consents: Record<number, boolean> };
  vendor?: { consents: Record<number, boolean> };
};

type ConsentCallback = { CONSENT_API_READY: () => void };

type AdSenseWindow = Window & {
  adsbygoogle?: unknown[] & { pauseAdRequests?: 0 | 1 };
  googlefc?: {
    callbackQueue?: { push: (callback: ConsentCallback) => void };
    showRevocationMessage?: () => void;
  };
  __tcfapi?: {
    (command: "addEventListener", version: 2, callback: (data: ConsentData, success: boolean) => void): void;
    (command: "removeEventListener", version: 2, callback: (success: boolean) => void, id: number): void;
  };
};

function allowsAds(pathname: string) {
  return /^\/(?:de|en)(?:\/(?:mods|creators)(?:\/[^/]+)*)?\/?$/.test(pathname);
}

type Labels = Record<"settings" | "title" | "description" | "allow" | "decline" | "change" | "privacy", string>;

export function AdsensePrivacySettings({ labels }: { labels: Labels }) {
  const pathname = usePathname();
  const preference = useSyncExternalStore<Preference | null | "pending">(subscribeToPreference, readPreference, () => "pending");
  const [canManage, setCanManage] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const consent = useRef(false);
  const isRevoking = useRef(false);
  const requestedFreshChoice = useRef(false);
  const canShowAds = allowsAds(pathname);
  const isPrivacyPage = /^\/(?:de|en)\/legal\/privacy\/?$/.test(pathname);

  useEffect(() => {
    const adWindow: AdSenseWindow = window;
    const scriptLoaded = document.getElementById(SCRIPT_ID);
    if (preference !== "allow" && preference !== "review") {
      if (preference !== "pending" && scriptLoaded) {
        (adWindow.adsbygoogle ??= []).pauseAdRequests = 1;
        window.location.reload();
      }
      return;
    }
    if (!canShowAds && !isPrivacyPage && !scriptLoaded) return;

    const ads = (adWindow.adsbygoogle ??= []);
    ads.pauseAdRequests = canShowAds && consent.current && !isRevoking.current ? 0 : 1;

    let active = true;
    let listenerId: number | undefined;
    const googlefc = (adWindow.googlefc ??= {});
    const initialQueue: ConsentCallback[] = [];
    (googlefc.callbackQueue ??= initialQueue).push({
      CONSENT_API_READY: () => {
        if (!active) return;
        setCanManage(typeof adWindow.googlefc?.showRevocationMessage === "function");
        adWindow.__tcfapi?.("addEventListener", 2, (data, success) => {
          if (!active || !success || !data) return;
          listenerId = data.listenerId;
          if (data.eventStatus === "cmpuishown" || (isRevoking.current && data.eventStatus !== "useractioncomplete")) return;
          if (preference === "review" && data.eventStatus !== "useractioncomplete") {
            // Eine gespeicherte Google-Auswahl reaktiviert Werbung nach einem Widerruf nicht automatisch.
            if (data.tcString && !requestedFreshChoice.current) {
              requestedFreshChoice.current = true;
              adWindow.googlefc?.showRevocationMessage?.();
            }
            return;
          }
          if (isRevoking.current && consent.current) {
            // Ein neues Dokument beendet bereits gestartete Anzeigen nach der Änderung der Auswahl.
            window.location.reload();
            return;
          }
          isRevoking.current = false;
          consent.current = Boolean(data.tcString && data.purpose?.consents[1] && data.vendor?.consents[GOOGLE_ADVERTISING_PRODUCTS]);
          (adWindow.adsbygoogle ??= []).pauseAdRequests = canShowAds && consent.current ? 0 : 1;
          if (preference === "review") savePreference("allow");
        });
      },
    });

    if (!scriptLoaded) {
      // Das Tag lädt Googles CMP erst nach Freigabe im Mod Hub. Anzeigen erfordern zusätzlich ein TCF-Signal.
      const script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = ADSENSE_URL;
      document.head.append(script);
    }

    return () => {
      active = false;
      if (listenerId !== undefined) adWindow.__tcfapi?.("removeEventListener", 2, () => {}, listenerId);
    };
  }, [canShowAds, isPrivacyPage, preference]);

  function reopenConsent() {
    const adWindow: AdSenseWindow = window;
    isRevoking.current = true;
    (adWindow.adsbygoogle ??= []).pauseAdRequests = 1;
    adWindow.googlefc?.showRevocationMessage?.();
    setSettingsOpen(false);
  }

  if (!canShowAds && !isPrivacyPage) return null;

  const showChoices = settingsOpen || (canShowAds && preference === null);
  return (
    <li>
      <button type="button" aria-expanded={showChoices} className="text-sm text-muted transition-colors hover:text-fg" onClick={() => setSettingsOpen(!settingsOpen)}>
        {labels.settings}
      </button>
      {showChoices && (
        <section aria-label={labels.title} className="fixed inset-x-4 bottom-4 z-40 rounded-xl border border-border bg-surface p-5 shadow-xl sm:right-auto sm:max-w-md">
          <h2 className="font-semibold text-fg">{labels.title}</h2>
          <p className="mt-2 text-sm text-muted">{labels.description} <Link href="/legal/privacy" className="underline">{labels.privacy}</Link></p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => {
              savePreference("decline");
              setSettingsOpen(false);
            }}>
              {labels.decline}
            </Button>
            {preference === "allow" || preference === "review" ? canManage && (
              <Button variant="secondary" onClick={reopenConsent}>
                {labels.change}
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => {
                savePreference("review");
                setSettingsOpen(false);
              }}>
                {labels.allow}
              </Button>
            )}
          </div>
        </section>
      )}
    </li>
  );
}
