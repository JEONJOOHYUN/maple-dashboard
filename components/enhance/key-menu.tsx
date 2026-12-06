"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { keyTrigger, type KeyMenuProps } from "@/components/enhance/enhance-app";
import { keyLabel } from "@/lib/enhance/keys";

/**
 * The working half of KeyMenu, loaded on its own (see enhance-app.tsx). Whose records are on show and the way to
 * another (mock-up A): the member's kept keys, then the keys of this browser, then a new key and wiping this
 * account's records here. Wiping asks once more, like every wipe of the site.
 */
export default function KeyMenuMenu(props: KeyMenuProps) {
  const { members, memberId, keys, active, onMember, onKey, onNewKey, onForget } = props;
  const [sure, setSure] = useState(false);
  const { mine, trigger, face } = keyTrigger(props);
  const item = "min-h-9 gap-2 px-2";
  const tick = (on: boolean) => <Check className={on ? "size-4 text-primary-text" : "size-4 opacity-0"} aria-hidden="true" />;
  return (
    <DropdownMenu onOpenChange={(open) => !open && setSure(false)}>
      <DropdownMenuTrigger {...trigger}>{face}</DropdownMenuTrigger>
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
