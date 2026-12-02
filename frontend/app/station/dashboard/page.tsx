"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, Check, LoaderCircle, Phone, X } from "lucide-react";
import EngagementPanel from "../../lib/engagement";
import PilotNumbers from "../../lib/pilot-numbers";
import StationRecordings from "../../lib/station-recordings";
import { StationDistricts } from "../../lib/districts";
import { StationListenerDetails } from "../../lib/station-listener-details";
import StationAds from "../../lib/station-ads";
import AuthControls from "../../AuthControls";
import UpcomingShows from "../../lib/show-changes";
import StationRjs from "../../lib/station-rjs";
import SongQueue from "../../lib/song-queue";
import GuestSessions from "../../lib/guest-sessions";
import NetworkCarry from "../../lib/network-carry";
import TeamInbox from "../../lib/team-inbox";
import { ParticipationSettings, type ParticipationMode } from "../../lib/participation-settings";
import { CallBackSetting, InteractionSettings, ReviewTimeSetting } from "../../lib/interaction-settings";
import type { InteractionType } from "../../lib/interaction";
import { api, Card, inputClass, isSignedIn, Notice, primaryButton, quietButton, signInAndReturn, StatusPill } from "../../lib/ui";
import { HelpHeading, HelpLink } from "../../lib/help";

type Level = "none" | "view" | "edit" | "authorise";
type Area = "programmes" | "rjs" | "adsSponsored" | "adsShoutout" | "adsAired" | "stats";

type MyStation = {
  roleStatus: "pending" | "active";
  station: { id: string; name: string; slug: string; city: string | null; verificationStatus: string; isActive: boolean; adsEnabled?: boolean };
  access: {
    organisationId: string;
    organisationName: string;
    organisationKind: "network" | "standalone";
    designationName: string;
    manageStaff: boolean;
    levels: Record<Area, Level>;
  } | null;
};

const rank: Record<Level, number> = { none: 0, view: 1, edit: 2, authorise: 3 };

type StationProgramme = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  callInPhone: string | null;
  interactionType: InteractionType;
  noticeText: string | null;
  participation?: ParticipationMode;
  participationPrompt?: string | null;
  reviewMinutesBefore?: number;
  callBack?: boolean;
  /** The station's copy of a network programme: name and settings come from the network office. */
  isNetwork?: boolean;
  ownedByStation: boolean;
  ownerRjName: string | null;
  schedule: string;
  latestClaim: { id: string; status: string; rjReason: string | null; adminReason: string | null } | null;
};

const claimText: Record<string, { text: string; tone: "green" | "amber" | "red" | "zinc" }> = {
  awaiting_rj: { text: "Waiting for the RJ", tone: "amber" },
  rejected_by_rj: { text: "RJ declined · NowRJ team reviewing", tone: "amber" },
  rejected_by_admin: { text: "Claim not approved", tone: "red" },
};

export default function StationDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [stations, setStations] = useState<MyStation[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        if (!(await isSignedIn())) {
          setSignedIn(false);
          return;
        }
        setStations(await api<MyStation[]>("/station-reps/me/stations"));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load your stations.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-orange-700 hover:underline">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to NowRJ
          </Link>
          <AuthControls />
        </div>
        <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-orange-700">Station dashboard</p>

        {!signedIn ? (
          <Card>
            <p className="text-zinc-700">Sign in with the Google account you used to apply for your station.</p>
            <button type="button" onClick={signInAndReturn} className={`${primaryButton} mt-4`}>Sign in with Google</button>
          </Card>
        ) : loading ? (
          <p className="mt-6 text-zinc-600"><LoaderCircle className="mr-2 inline animate-spin" size={18} aria-hidden="true" />Loading…</p>
        ) : error ? (
          <Notice kind="error" text={error} />
        ) : stations.length === 0 ? (
          <Card>
            <h1 className="text-xl font-bold text-zinc-900">You don&apos;t represent a station yet</h1>
            <p className="mt-2 text-zinc-600">
              Use the invite link one of your RJs sent you, or <Link href="/for-stations" className="font-semibold text-orange-700 hover:underline">apply to join</Link> directly.
            </p>
          </Card>
        ) : (
          stations.map((entry) => <StationPanel key={entry.station.id} entry={entry} />)
        )}
      </div>
    </main>
  );
}

function StationPanel({ entry }: { entry: MyStation }) {
  const { station, roleStatus, access } = entry;
  /** Levels are cumulative: Authorise includes Edit, Edit includes View. */
  const can = (area: Area, need: Level) => rank[access?.levels[area] ?? "none"] >= rank[need];
  const editProgrammes = can("programmes", "edit");
  const [programmes, setProgrammes] = useState<StationProgramme[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (roleStatus !== "active" || rank[access?.levels.programmes ?? "none"] < rank.view) return;
    setProgrammes(await api<StationProgramme[]>(`/station-reps/me/stations/${station.id}/programmes`));
  }, [roleStatus, station.id, access]);

  useEffect(() => {
    refresh().catch((err) => setError(err instanceof Error ? err.message : "Could not load programmes."));
  }, [refresh]);

  async function claim(programme: StationProgramme) {
    setError("");
    setMessage("");
    setBusyId(programme.id);
    try {
      await api(`/station-reps/me/stations/${station.id}/programmes/${programme.id}/claim`, { method: "POST" });
      setMessage(`Claim sent. ${programme.ownerRjName ?? "The RJ"} will be asked to approve it.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the claim.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-zinc-900">{station.name}</h1>
        <HelpLink role="station" className="-ml-2" />
        {roleStatus === "pending" ? (
          <StatusPill text="Awaiting verification" tone="amber" />
        ) : station.verificationStatus === "pending" ? (
          <StatusPill text="Awaiting NowRJ approval" tone="amber" />
        ) : (
          <StatusPill text="Verified" tone="green" />
        )}
      </div>
      {station.city ? <p className="text-sm text-zinc-600">{station.city}</p> : null}
      {access ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-600">
          <span>
            {access.organisationKind === "network" ? `${access.organisationName} · ` : ""}
            Your designation: <span className="font-semibold text-zinc-800">{access.designationName}</span>
          </span>
          {access.manageStaff ? (
            <Link href={`/org?id=${access.organisationId}`} className="inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline">
              <Building2 size={14} aria-hidden="true" /> Staff &amp; designations
            </Link>
          ) : null}
        </div>
      ) : null}

      {roleStatus === "pending" ? (
        <Notice kind="info" text="The NowRJ team is verifying your station and your role. You'll be able to manage programmes once approved." />
      ) : (
        <>
          {can("programmes", "view") ? (
            <>
              <HelpHeading className="mt-6" title={<>Listener messages</>} role="station" guide="live-queue" />
              <p className="mt-1 text-sm text-zinc-600">Song requests, dedications, messages and questions for shows live now, in the next 24 hours, or that ended in the last 2 hours. Listeners see “Seen by RJ” once a message shows here.</p>
              <SongQueue path={`/shows/song-requests/station/${station.id}`} readOnly={!editProgrammes} />

              <HelpHeading className="mt-8" title={<>Taking part, nominations &amp; private messages</>} role="station" guide="inbox" />
              <TeamInbox query={`as=station&stationId=${station.id}`} />

              <HelpHeading className="mt-8" title={<>Ask the guest or RJ</>} role="station" guide="guest-recordings" />
              <GuestSessions
                path={`/guest-sessions/station/${station.id}`}
                programmes={programmes.map((p) => ({ id: p.id, name: p.name }))}
                readOnly={!editProgrammes}
              />
            </>
          ) : null}

          {can("programmes", "view") && access?.organisationKind === "network" ? (
            <>
              <HelpHeading className="mt-8" title={<>Network programmes</>} role="station" guide="network" />
              <p className="mt-1 text-sm text-zinc-600">Made by your network&apos;s regional or head office. You choose which to carry, and when they air here, including repeats.</p>
              <NetworkCarry stationId={station.id} canEdit={editProgrammes} />
            </>
          ) : null}

          {can("programmes", "view") ? (
            <>
              <HelpHeading className="mt-8" title={<>Recordings &amp; repeats</>} role="station" guide="recordings" />
              <p className="mt-1 text-sm text-zinc-600">One recording played in several shows, or on other stations, counted together.</p>
              <StationRecordings stationId={station.id} canEdit={editProgrammes} />
            </>
          ) : null}

          {can("programmes", "view") ? (
            <>
              <HelpHeading className="mt-8" title="What listeners see about your station" role="station" guide="districts" />
              <StationListenerDetails stationId={station.id} readOnly={!editProgrammes} />
              <HelpHeading className="mt-8" title={<>Districts {station.name} reaches</>} role="station" guide="districts" />
              <StationDistricts base={`/districts/stations/${station.id}`} readOnly={!editProgrammes} />
            </>
          ) : null}

          {can("stats", "view") ? (
            <>
              <HelpHeading className="mt-8" title={<>Listener engagement</>} role="station" guide="numbers" />
              <EngagementPanel path={`/shows/engagement/station/${station.id}`} showHosts />
              <HelpHeading className="mt-8" title={<>Pilot numbers</>} role="station" guide="numbers" />
              <p className="mt-1 text-sm text-zinc-600">Listeners who did something on {station.name}&apos;s shows: drop-off, who came back, and interactions per listener.</p>
              <PilotNumbers path={`/stations/${station.id}/pilot`} />
            </>
          ) : null}

          {can("rjs", "view") ? (
            <>
              <HelpHeading className="mt-8" title={<>RJs at {station.name}</>} role="station" guide="rjs" />
              <p className="mt-1 text-sm text-zinc-600">
                {can("rjs", "edit")
                  ? "RJs list your station in their history. Confirm the dates you recognise, or dispute them with a note."
                  : "RJs who list your station in their history."}
              </p>
              {access && can("rjs", "edit") ? (
                <Link href={`/org?id=${access.organisationId}#rjs`} className="mt-2 inline-flex text-sm font-semibold text-orange-700 hover:underline">
                  Invite or remove RJs
                </Link>
              ) : null}
              <StationRjs stationId={station.id} readOnly={!can("rjs", "edit")} />
            </>
          ) : null}

          {can("adsSponsored", "view") || can("adsShoutout", "view") || can("adsAired", "view") ? (
            <>
              <HelpHeading className="mt-8" title={<>Advertisers</>} role="station" guide="advertisers" />
              {station.adsEnabled ? (
                <StationAds stationId={station.id} />
              ) : (
                <p className="mt-1 text-sm text-zinc-600">Ads are not switched on for {station.name} yet. The NowRJ team switches them on when your station is ready to take advertisers.</p>
              )}
            </>
          ) : null}

          {!can("programmes", "view") && !can("stats", "view") && !can("rjs", "view") ? (
            <Notice kind="info" text={`Your designation (${access?.designationName ?? "none"}) does not include any station areas yet. Ask your admin.`} />
          ) : null}

          {can("programmes", "view") ? (
          <>
          <HelpHeading className="mt-8" title={<>Programmes on {station.name}</>} role="station" guide="programmes" />
          <p className="mt-1 text-sm text-zinc-600">
            Programmes an RJ created stay theirs until you claim them and the RJ agrees. If the RJ declines, the NowRJ team decides.
          </p>
          {message ? <Notice kind="ok" text={message} /> : null}
          {error ? <Notice kind="error" text={error} /> : null}
          {programmes.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">No programmes yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-zinc-100">
              {programmes.map((p) => {
                const pending = p.latestClaim && claimText[p.latestClaim.status];
                return (
                  <li key={p.id} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <Link href={`/programme/${p.slug}`} className="font-semibold text-zinc-900 hover:text-orange-700">{p.name}</Link>
                        <p className="text-sm text-zinc-600">{p.schedule || "Schedule not set"}</p>
                        <p className="text-xs text-zinc-500">{p.isNetwork ? "Network programme · times set above" : p.ownedByStation ? "Owned by your station" : `Owned by ${p.ownerRjName ?? "an RJ"}`}</p>
                      </div>
                      {!editProgrammes ? null : p.ownedByStation ? (
                        <CallInEditor stationId={station.id} programme={p} onSaved={refresh} />
                      ) : pending && p.latestClaim?.status !== "rejected_by_admin" ? (
                        <StatusPill text={pending.text} tone={pending.tone} />
                      ) : (
                        <button type="button" disabled={busyId === p.id} onClick={() => void claim(p)} className={quietButton}>
                          {busyId === p.id ? "Sending…" : "Claim programme"}
                        </button>
                      )}
                    </div>
                    {p.latestClaim?.status === "rejected_by_admin" ? (
                      <p className="mt-1 text-xs text-red-700">Previous claim not approved{p.latestClaim.adminReason ? `: ${p.latestClaim.adminReason}` : "."}</p>
                    ) : null}
                    {editProgrammes && p.ownedByStation && p.schedule ? <UpcomingShows programmeId={p.id} /> : null}
                  </li>
                );
              })}
            </ul>
          )}
          </>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** Name and call-in number of a programme the station owns, saved together. */
function CallInEditor({ stationId, programme, onSaved }: { stationId: string; programme: StationProgramme; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(programme.name);
  const [value, setValue] = useState(programme.callInPhone ?? "");
  const [type, setType] = useState<InteractionType>(programme.interactionType ?? "song");
  const [notice, setNotice] = useState(programme.noticeText ?? "");
  const [mode, setMode] = useState<ParticipationMode>(programme.participation ?? "off");
  const [prompt, setPrompt] = useState(programme.participationPrompt ?? "");
  const [review, setReview] = useState(programme.reviewMinutesBefore ?? 60);
  const [callBack, setCallBack] = useState(Boolean(programme.callBack));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const base = `/station-reps/me/stations/${stationId}/programmes/${programme.id}`;
      if (!programme.isNetwork && name.trim() !== programme.name) {
        await api(`${base}/name`, { method: "PATCH", body: JSON.stringify({ name }) });
      }
      if ((value || null) !== programme.callInPhone) {
        await api(`${base}/call-in`, { method: "PATCH", body: JSON.stringify({ callInPhone: value || null }) });
      }
      if (
        !programme.isNetwork &&
        (type !== programme.interactionType ||
          (notice.trim() || null) !== programme.noticeText ||
          mode !== (programme.participation ?? "off") ||
          (prompt.trim() || null) !== (programme.participationPrompt ?? null))
      ) {
        await api(`${base}/settings`, {
          method: "PATCH",
          body: JSON.stringify({ interactionType: type, noticeText: notice.trim() || null, participation: mode, participationPrompt: prompt.trim() || null }),
        });
      }
      // The review time is the station's own, network programmes included.
      if (review !== (programme.reviewMinutesBefore ?? 60) || callBack !== Boolean(programme.callBack)) {
        await api(`${base}/settings`, { method: "PATCH", body: JSON.stringify({ reviewMinutesBefore: review, callBack }) });
      }
      setEditing(false);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className={quietButton}>
        <Phone size={14} aria-hidden="true" />
        {programme.callInPhone ?? "Add call-in number"} · {programme.interactionType === "question" ? "Questions" : "Song requests"} · Edit
      </button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-xl bg-zinc-50 p-3">
      {programme.isNetwork ? (
        <p className="text-sm text-zinc-600">The network office sets this programme&apos;s name and listener settings. You can set your studio&apos;s call-in number.</p>
      ) : (
        <>
          <label htmlFor={`name-${programme.id}`} className="block text-sm font-medium text-zinc-800">Programme name</label>
          <input id={`name-${programme.id}`} maxLength={150} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </>
      )}
      <label htmlFor={`call-${programme.id}`} className="block text-sm font-medium text-zinc-800">Call-in number</label>
      <input id={`call-${programme.id}`} type="tel" maxLength={20} value={value} onChange={(e) => setValue(e.target.value)} className={`${inputClass} max-w-48`} />
      {programme.isNetwork ? null : (
        <>
          <InteractionSettings id={programme.id} type={type} notice={notice} onType={setType} onNotice={setNotice} />
          <ParticipationSettings id={programme.id} mode={mode} prompt={prompt} onMode={setMode} onPrompt={setPrompt} />
        </>
      )}
      <ReviewTimeSetting id={programme.id} minutes={review} onMinutes={setReview} />
      <CallBackSetting id={programme.id} on={callBack} onChange={setCallBack} />
      <div className="flex gap-2">
        <button type="button" onClick={() => void save()} disabled={busy} className={primaryButton}>
          {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
          Save changes
        </button>
        <button type="button" onClick={() => { setEditing(false); setName(programme.name); setValue(programme.callInPhone ?? ""); setType(programme.interactionType ?? "song"); setNotice(programme.noticeText ?? ""); }} className={quietButton}>
          <X size={14} aria-hidden="true" /> Cancel
        </button>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
