/** What happened, in order, and a composer to add the next thing. */

import { cn } from "@carnet/core/cn";
import { useState } from "react";
import { DateField } from "~/components/date-field";
import { Icon } from "~/components/icons";
import { attempt, toast, undoToast } from "~/components/overlays";
import { TimeField } from "~/components/time-field";
import { Button, Choices, dotTones, IconButton, Input } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import {
  addEvent,
  deleteEvent,
  restoreEvent,
  updateEvent,
} from "~/lib/actions";
import { compact, describe, sortKey, startOf, today } from "~/lib/dates";
import type { AppEvent, Application, EventKind, Status } from "~/lib/types";
import { channelLabel, eventInfo, statusInfo } from "~/lib/vocab";

const order: EventKind[] = [
  "acknowledged",
  "reply",
  "invitation",
  "interview",
  "test",
  "followup",
  "message",
  "rejection",
  "offer",
  "undelivered",
  "note",
];

type Draft = Omit<AppEvent, "id">;

function nextStatusFor(kind: EventKind, current: Status): Status | null {
  const target = eventInfo[kind].status;
  const open = ["preparing", "sent", "on_hold", "in_process"].includes(current);
  if (target && target !== current) {
    if (target === "in_process") return open ? target : null;
    return target;
  }
  if (kind === "acknowledged" && current === "preparing") return "sent";
  return null;
}

function EventForm({
  initial,
  submitLabel,
  currentStatus,
  isEditing = false,
  onSubmit,
  onCancel,
  autoFocus,
}: {
  initial: Draft;
  submitLabel: string;
  currentStatus?: Status;
  isEditing?: boolean;
  onSubmit: (draft: Draft) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const info = eventInfo[draft.kind];
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const isScheduled = (kind: EventKind) => Boolean(eventInfo[kind].scheduled);
  const scheduled = isScheduled(draft.kind);
  const nextStatus =
    !isEditing && currentStatus
      ? nextStatusFor(draft.kind, currentStatus)
      : null;
  const emptyNote = draft.kind === "note" && !draft.note.trim();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (emptyNote) return;
        attempt(() =>
          onSubmit(scheduled ? draft : { ...draft, time: "", place: "" }),
        );
      }}
    >
      <Choices
        label={t("application.typeOfStep")}
        value={draft.kind}
        onChange={(kind) =>
          set(isScheduled(kind) ? { kind } : { kind, time: "", place: "" })
        }
        options={order.map((kind) => ({
          value: kind,
          label: eventInfo[kind].label,
          tone: eventInfo[kind].tone,
        }))}
      />
      <div className="flex flex-wrap items-start gap-2">
        <DateField
          value={draft.date}
          onChange={(date) => set({ date })}
          prefer={scheduled ? "near" : "past"}
          className="w-36"
        />
        {scheduled && (
          <>
            <TimeField
              value={draft.time}
              onChange={(time) => set({ time })}
              className="w-28"
            />
            <Input
              value={draft.place}
              onChange={(e) => set({ place: e.target.value })}
              placeholder={t("application.placeOrVideoCall")}
              aria-label={t("common.place")}
              className="w-44"
            />
          </>
        )}
        <Input
          autoFocus={autoFocus}
          value={draft.note}
          onChange={(e) => set({ note: e.target.value })}
          placeholder={info.placeholder}
          className="min-w-48 flex-1"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-3">
          {nextStatus
            ? t("application.theStatusWillBecome", {
                label: statusInfo[nextStatus].label,
              })
            : emptyNote
              ? t("application.writeAFewWordsFor")
              : ""}
        </p>
        <div className="flex gap-2">
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              {t("common.cancel")}
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={emptyNote}
          >
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

function EventRow({
  application,
  event,
}: {
  application: Application;
  event: AppEvent;
}) {
  const [editing, setEditing] = useState(false);
  const info = eventInfo[event.kind];
  const upcoming = startOf(event.date) > today();
  if (editing)
    return (
      <li className="relative pb-5 pl-7">
        <span
          className={cn(
            "absolute top-1.5 left-0 size-2.5 rounded-full ring-4 ring-surface",
            dotTones[info.tone],
          )}
        />
        <div className="rounded-lg border border-line bg-bg p-3">
          <EventForm
            initial={event}
            isEditing
            submitLabel={t("common.save")}
            onCancel={() => setEditing(false)}
            onSubmit={(draft) => {
              updateEvent(application.id, event.id, draft);
              setEditing(false);
            }}
          />
        </div>
      </li>
    );
  return (
    <li className="group relative pb-5 pl-7">
      <span
        className={cn(
          "absolute top-1.5 left-0 size-2.5 rounded-full ring-4 ring-surface",
          dotTones[info.tone],
        )}
      />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {/* The note is the sentence; the kind is a quiet tag. */}
          <p className="font-medium">{event.note || info.label}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-3">
            <span className="tabular-nums" title={describe(event.date)}>
              {compact(event.date)}
              {event.time &&
                t("application.atTime", {
                  time:
                    uiLang() === "fr"
                      ? event.time.replace(":", " h ")
                      : event.time,
                })}
            </span>
            {event.note && <span>· {info.label}</span>}
            {event.place && (
              <span>
                ·{" "}
                <Icon name="pin" size="xs" className="mr-0.5 -mt-0.5 inline" />
                {event.place}
              </span>
            )}
            {upcoming && (
              <span className="font-medium text-accent">
                · {t("application.upcoming")}
              </span>
            )}
          </div>
        </div>
        <div className="flex transition-opacity focus-within:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100">
          <IconButton
            icon="pen"
            label={t("common.edit")}
            size="sm"
            onClick={() => setEditing(true)}
          />
          <IconButton
            icon="trash"
            label={t("common.delete")}
            size="sm"
            onClick={() =>
              attempt(() => {
                const removed = deleteEvent(application.id, event.id);
                undoToast(t("application.deleted", { label: info.label }), () =>
                  restoreEvent(application.id, removed),
                );
              })
            }
          />
        </div>
      </div>
    </li>
  );
}

export function Timeline({
  application,
  composerOpen,
  setComposerOpen,
}: {
  application: Application;
  composerOpen: boolean;
  setComposerOpen: (open: boolean) => void;
}) {
  const events = [...application.events].sort(
    (a, b) =>
      sortKey(a.date).localeCompare(sortKey(b.date)) ||
      a.time.localeCompare(b.time),
  );
  const [key, setKey] = useState(0);

  return (
    <div>
      <ol className="relative">
        <span
          className="absolute top-2 bottom-6 left-[4.5px] w-px bg-line"
          aria-hidden="true"
        />
        {application.appliedOn ? (
          <li className="relative pb-5 pl-7">
            <span className="absolute top-1.5 left-0 size-2.5 rounded-full bg-accent ring-4 ring-surface" />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">
                {t("application.applicationSent")}
              </span>
              <span
                className="text-sm text-ink-3 tabular-nums"
                title={describe(application.appliedOn)}
              >
                {compact(application.appliedOn)}
              </span>
            </div>
            {application.channel && (
              <p className="mt-0.5 text-ink-2">
                {t("common.through")} {channelLabel(application.channel)}
              </p>
            )}
          </li>
        ) : (
          <li className="relative pb-5 pl-7">
            <span className="absolute top-1.5 left-0 size-2.5 rounded-full border-2 border-amber bg-surface ring-4 ring-surface" />
            <span className="font-medium">
              {t("application.beingPrepared")}
            </span>
            <p className="mt-0.5 text-ink-2">
              {t("application.prepareTheCvAndThe")}
            </p>
          </li>
        )}
        {events.map((event) => (
          <EventRow key={event.id} application={application} event={event} />
        ))}
      </ol>
      {composerOpen ? (
        <div className="rounded-lg border border-line bg-bg p-3">
          <EventForm
            key={key}
            autoFocus
            currentStatus={application.status}
            initial={{
              date: today(),
              time: "",
              place: "",
              kind: "reply",
              note: "",
            }}
            submitLabel={t("common.add")}
            onCancel={() => setComposerOpen(false)}
            onSubmit={(draft) => {
              const status = addEvent(application.id, draft);
              toast(
                status
                  ? t("application.addedToTheTimelineStatus", {
                      label: statusInfo[status].label,
                    })
                  : t("application.addedToTheTimeline"),
              );
              setKey((k) => k + 1);
              setComposerOpen(false);
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-left text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-ink"
        >
          <Icon name="plus" />
          {t("application.addToTheTimelineAn")}
        </button>
      )}
    </div>
  );
}
