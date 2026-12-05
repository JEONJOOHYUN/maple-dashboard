"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Check, ChevronDown } from "lucide-react";
import { Segment } from "@/components/ev/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { KeyGate, useKeyNames, type Connected } from "@/components/enhance/key-gate";
import { PageHeader } from "@/components/page-header";
import { Spinner } from "@/components/ui/spinner";
import { enhanceAccounts, enhanceKey } from "@/app/enhance/member-actions";
import { isMemberMarked } from "@/lib/auth/member-hint";
import { accountId, forgetPace } from "@/lib/enhance/client";
import { keyLabel, withKey, withName, withoutKey, type SavedKey } from "@/lib/enhance/keys";
// Straight from the store: lib/enhance/sync brings the cube tables, which only the boards (loaded on demand) need.
import { clearAccount, clearEverything } from "@/lib/enhance/idb";
import { useNow } from "@/lib/use-now";
import { useStored } from "@/lib/use-stored";

// Only the board on show is downloaded, after the page: one kind of record is shown at a time (2026-12-05 build:
// first load 1,079,792 → 905,079 bytes, the starforce board about 150KB after it; the other board is not fetched).
const boardWait = () => (
  <div className="grid min-h-60 place-items-center text-muted-foreground">
    <Spinner />
  </div>
);
const StarforceBoard = dynamic(() => import("@/components/enhance/starforce-board").then((m) => m.StarforceBoard), { ssr: false, loading: boardWait });
const PotentialBoard = dynamic(() => import("@/components/enhance/potential-board").then((m) => m.PotentialBoard), { ssr: false, loading: boardWait });

type Kind = "starforce" | "potential";
type MemberAccount = { id: string; name: string; ok: boolean };

/**
 * 강화 기록: the visitor's own NEXON Open API key, kept in this browser only (localStorage when "기억" is on,
 * otherwise just this tab's memory) — or, signed in, a key kept with the account (user 2026-12-05: "로그인 된 사람은 그
 * 사람 api키로 … 선택도 가능하게", mock-up A; "키만 아이디 내에서, 내용은 브라우저"): the key is handed to the member's own
 * browser, held in this tab's memory only, and used as a pasted key is — NEXON straight from the browser, the records
 * kept in this browser under the same account id, so a key both pasted and kept shares them.
 * More than one key can be remembered (a second account, a friend's key): the records are stored apart by account,
 * so going back to a key does not fetch its days again.
 */
export function EnhanceApp() {
  // 0 until the browser has taken over: the saved key is not readable before that.
  const ready = useNow() > 0;
  // The key in use (remembered), every remembered key, and a key that is only held for this visit.
  const [saved, setSaved] = useStored<Connected | null>("enhance:key", null);
  const [keys, setKeys] = useStored<SavedKey[]>("enhance:keys", []);
  const [session, setSession] = useState<Connected | null>(null);
  const [kind, setKind] = useStored<Kind>("enhance:kind", "starforce");
  // What a member picked last: one of their accounts ("m12") or "browser" (the keys of this browser).
  const [source, setSource] = useStored<string | null>("enhance:source", null);
  // The member's accounts: null while asked, [] for a visitor (or when they could not be read). Read after the
  // browser has taken over (the mark is on <html>, never on the server's render).
  const marked = ready && isMemberMarked();
  const [asked, setAsked] = useState<MemberAccount[] | null>(null);
  const members = !ready ? null : marked ? asked : [];
  useEffect(() => {
    if (!marked) return;
    let live = true;
    enhanceAccounts()
      .then((r) => {
        if (!live) return;
        setAsked(Array.isArray(r) ? r.filter((a) => a.ok) : []);
        // Records fetched through the server for a short while on 2026-12-05 were kept under "m12"-like ids: nothing
        // reads them now (a kept key is stored under its own id, as a pasted one). Wiped once; drop this in 2027.
        // Storage blocked or full: left for a later visit, never taking the accounts with it (Codex review).
        try {
          if (Array.isArray(r) && !localStorage.getItem("enhance:mIdsWiped")) {
            for (const a of r) {
              void clearAccount(a.id);
              localStorage.removeItem(`enhance:groupsSeen:${a.id}`);
            }
            localStorage.setItem("enhance:mIdsWiped", "1");
          }
        } catch {
          // tried again next visit
        }
      })
      .catch(() => live && setAsked([]));
    return () => {
      live = false;
    };
  }, [marked]);

  const browser = saved ?? session;
  // The kept keys this tab has opened (by account "m12"), "failed" when the server could not give one.
  const [opened, setOpened] = useState<Record<string, Connected | "failed">>({});
  const usable = members?.filter((a) => opened[a.id] !== "failed") ?? null;
  // A member starts on their first kept key. "browser" (a browser key picked, or "다른 키 넣기") never falls back to
  // one: with no browser key it is the key screen (Codex review 2026-12-05).
  const member = source === "browser" ? null : (usable?.find((a) => a.id === source) ?? usable?.[0] ?? null);
  /** Picking a kept key asks for it again if it could not be had before (a network failure, too many at once). */
  const pickMember = (id: string) => {
    setOpened((prev) => {
      if (prev[id] !== "failed") return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSource(id);
  };
  const kept = member ? opened[member.id] : undefined;
  useEffect(() => {
    if (!member || opened[member.id]) return;
    let live = true;
    const id = member.id;
    enhanceKey(id)
      .then(async (r) => (typeof r === "object" ? { key: r.key, account: await accountId(r.key) } : ("failed" as const)))
      .catch(() => "failed" as const)
      .then((got) => live && setOpened((prev) => ({ ...prev, [id]: got })));
    return () => {
      live = false;
    };
  }, [member, opened]);
  const opening = !!member && !kept;
  const active: Connected | null = member ? (kept && kept !== "failed" ? kept : null) : browser;
  // A key remembered before there was a list belongs in it.
  const list = saved ? withKey(keys, saved) : keys;

  const connect = (value: Connected, remember: boolean) => {
    setSource("browser");
    if (!remember) return setSession(value);
    setKeys((prev) => withKey(prev, value));
    setSaved(value);
  };
  /** Back to the key screen with everything kept: the key stays in the list and its records stay saved. */
  const change = () => {
    if (saved) setKeys((prev) => withKey(prev, saved));
    setSaved(null);
    setSession(null);
    setSource("browser");
  };
  /** What this browser keeps for one key besides its records: the pace found for it and its MVP · PC room setting. */
  const dropSettings = (account: string) => {
    forgetPace(account);
    try {
      localStorage.removeItem(`enhance:discount:${account}`);
      localStorage.removeItem(`enhance:groupsSeen:${account}`);
    } catch {
      // nothing to remove
    }
  };
  // While a member's records are wiped the board is taken down (its sync stopped, nothing shown), then opened afresh.
  const [wiping, setWiping] = useState(false);
  /** The records this browser fetched for the account in use; a browser key goes with them, a kept key stays kept. */
  const forget = () => {
    if (!active) return;
    dropSettings(active.account);
    if (member) {
      setWiping(true);
      void clearAccount(active.account).finally(() => setWiping(false));
      return;
    }
    void clearAccount(active.account);
    setKeys((prev) => withoutKey(prev, active.account));
    setSaved(null);
    setSession(null);
  };
  const forgetAll = () => {
    void clearEverything();
    // Every key's settings by their names, not by the list: a key used with "기억" off is in no list.
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith("enhance:pace:") || k.startsWith("enhance:discount:") || k.startsWith("enhance:groupsSeen:")) localStorage.removeItem(k);
    } catch {
      // nothing to remove
    }
    setKeys([]);
    setSaved(null);
    setSession(null);
  };
  // The list shows the account's main character (its highest level) instead of the key: asked once, for a
  // remembered key that has no name yet. A failure only leaves it as "저장된 키 n" until the next visit.
  const unnamed = saved && !list.find((k) => k.account === saved.account)?.name ? saved : null;
  useKeyNames(unnamed ? [unnamed] : [], (account, who) => {
    if (unnamed) setKeys((prev) => withName(withKey(prev, unnamed), account, who));
  });

  // Layout C (user, 2026-11-13): the switch sits in the board's tool row with the period and refresh; what is done
  // to the key (rarely) is in a menu next to the title.
  const switcher = (
    <Segment
      label="기록 종류"
      value={kind}
      onChange={setKind}
      options={[
        { id: "starforce", label: "스타포스" },
        { id: "potential", label: "잠재능력" },
      ]}
      className="w-[180px]"
    />
  );

  // Asked for the member's accounts (and the key on show) first: the key screen must not flash for a member who has one kept.
  const settled = ready && members !== null && !opening;
  return (
    <div className="flex flex-col gap-2">
      <PageHeader
        title="강화 기록"
        pinAside
        aside={
          settled &&
          active && (
            <KeyMenu
              members={members ?? []}
              memberId={member?.id ?? null}
              // A key both pasted here and kept with the account is listed once, as the kept one.
              keys={list.filter((k) => !Object.values(opened).some((o) => o !== "failed" && o.account === k.account))}
              active={active}
              onMember={pickMember}
              onKey={(k) => {
                setSource("browser");
                setSaved({ key: k.key, account: k.account });
              }}
              onNewKey={change}
              onForget={forget}
            />
          )
        }
      />
      {!settled || wiping ? (opening || wiping ? boardWait() : null) : !active ? (
        <>
          {/* Back from "다른 키 넣기" to a key kept with the account. */}
          {!!members?.length && (
            <div className="flex flex-wrap items-center gap-2 text-[13px]" data-clarity-mask="true">
              <span className="text-muted-foreground">내 계정에 등록한 키로 보기</span>
              {members.map((a) => (
                <button key={a.id} type="button" onClick={() => pickMember(a.id)} className="h-9 rounded-lg tile-sm px-3 font-bold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus">
                  {a.name} 계정
                </button>
              ))}
            </div>
          )}
          <KeyGate saved={list} onConnect={connect} onForgetAll={forgetAll} onNamed={(account, name) => setKeys((prev) => withName(prev, account, name))} />
        </>
      ) : kind === "potential" ? (
        <PotentialBoard key={active.account} apiKey={active.key} account={active.account} onForget={forget} switcher={switcher} />
      ) : (
        <StarforceBoard key={active.account} apiKey={active.key} account={active.account} onForget={forget} switcher={switcher} />
      )}
    </div>
  );
}

/**
 * Whose records are on show and the way to another (mock-up A): the member's kept keys, then the keys of this browser,
 * then a new key and wiping this account's records here. Wiping asks once more, like every wipe of the site.
 */
function KeyMenu({
  members,
  memberId,
  keys,
  active,
  onMember,
  onKey,
  onNewKey,
  onForget,
}: {
  members: MemberAccount[];
  /** The kept key on show, or null for a key of this browser. */
  memberId: string | null;
  keys: SavedKey[];
  active: Connected;
  onMember: (id: string) => void;
  onKey: (k: SavedKey) => void;
  onNewKey: () => void;
  onForget: () => void;
}) {
  const [sure, setSure] = useState(false);
  const mine = members.find((a) => a.id === memberId);
  const index = keys.findIndex((k) => k.account === active.account);
  const name = mine ? mine.name : index >= 0 ? keyLabel(keys[index], index) : "이번만 쓰는 키";
  const item = "min-h-9 gap-2 px-2";
  const tick = (on: boolean) => <Check className={on ? "size-4 text-primary-text" : "size-4 opacity-0"} aria-hidden="true" />;
  return (
    <DropdownMenu onOpenChange={(open) => !open && setSure(false)}>
      <DropdownMenuTrigger
        aria-label={`보는 계정: ${name} 계정, 바꾸기`}
        // Character names, like the key list and the boards (Clarity records the page; privacy policy).
        data-clarity-mask="true"
        className="flex h-9 max-w-[min(20rem,60vw)] shrink-0 items-center gap-2 tile-sm px-3 text-[13px] font-bold text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus"
      >
        <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
        <span className="truncate">{name} 계정</span>
        <span className="shrink-0 font-medium text-muted-foreground max-sm:hidden">· {mine ? "내 계정 키" : "이 브라우저"}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72" data-clarity-mask="true">
        {members.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>내 계정에 등록한 키 · 다른 기기에서도</DropdownMenuLabel>
            {members.map((a) => (
              <DropdownMenuItem key={a.id} className={item} onClick={() => onMember(a.id)}>
                {tick(a.id === memberId)}
                <span className="truncate">{a.name} 계정</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
        {members.length > 0 && keys.length > 0 && <DropdownMenuSeparator />}
        {keys.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>이 브라우저에만 저장한 키</DropdownMenuLabel>
            {keys.map((k, i) => (
              <DropdownMenuItem key={k.account} className={item} onClick={() => onKey(k)}>
                {tick(!memberId && k.account === active.account)}
                <span className="truncate">{keyLabel(k, i)} 계정</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className={item} onClick={onNewKey}>
          {tick(false)}
          다른 키 넣기
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          className={item}
          closeOnClick={sure}
          onClick={() => (sure ? onForget() : setSure(true))}
        >
          {tick(false)}
          {sure ? `한 번 더 누르면 ${mine ? "이 기기에 받은 기록" : "키 · 기록"} 지우기` : mine ? "이 기기에 받은 기록 지우기" : "키 · 기록 지우기"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
