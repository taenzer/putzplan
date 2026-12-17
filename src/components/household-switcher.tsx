"use client";

import Link from "next/link";
import { useState } from "react";
import { switchHouseholdAction } from "@/app/actions";
import { de } from "@/i18n/de";
import { CheckIcon, CloseIcon, PlusIcon, SwitchIcon } from "./icons";
import { Sheet } from "./sheet";
import { Badge, cx } from "./ui";

export type SwitcherHousehold = { id: string; name: string; isAdmin: boolean };

/**
 * Icon next to the household name in the header, centred on the name's line
 * (not on name and page title together): opens a sheet with all of the
 * user's households and a way to create another one (SPEC §4, §15).
 */
export function HouseholdSwitcher({ currentId, households }: { currentId: string; households: SwitcherHousehold[] }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={de.nav.switchHousehold}
        aria-haspopup="dialog"
        className="relative -top-[7px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted"
      >
        <SwitchIcon width={18} height={18} strokeWidth={2.2} />
      </button>
      {open && (
        <Sheet label={de.nav.switchHousehold} onClose={close}>
          <div className="flex min-h-11 items-center">
            <h2 className="flex-1 text-2xl font-bold">{de.nav.switchHousehold}</h2>
            <button
              type="button"
              onClick={close}
              aria-label={de.common.close}
              className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-surface-muted"
            >
              <CloseIcon width={20} height={20} strokeWidth={2} />
            </button>
          </div>
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {households.map((h) => {
              const current = h.id === currentId;
              return (
                <li key={h.id}>
                  {/* The household lives in a cookie, not in the URL: switching is an action. */}
                  <form action={switchHouseholdAction} onSubmit={close}>
                    <input type="hidden" name="householdId" value={h.id} />
                    <button
                      type="submit"
                      aria-current={current ? "page" : undefined}
                      className={cx(
                        "flex min-h-13 w-full items-center gap-3 px-3 py-2 text-left first:rounded-t-xl hover:bg-surface-muted",
                        current && "font-semibold",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{h.name}</span>
                      {h.isAdmin && <Badge tone="accent">{de.members.admin}</Badge>}
                      <span className="flex w-5 shrink-0 justify-center text-accent">
                        {current && <CheckIcon width={18} height={18} strokeWidth={2.4} />}
                      </span>
                    </button>
                  </form>
                </li>
              );
            })}
            <li>
              <Link
                href="/start"
                onClick={close}
                className="flex min-h-13 items-center gap-3 rounded-b-xl px-3 py-2 font-semibold text-accent hover:bg-surface-muted"
              >
                <PlusIcon width={18} height={18} strokeWidth={2.2} />
                {de.account.newHousehold}
              </Link>
            </li>
          </ul>
        </Sheet>
      )}
    </>
  );
}
