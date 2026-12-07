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
import styles from "./timeline.module.css";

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
      className={styles.form}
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
      <div className={styles.formFields}>
        <DateField
          value={draft.date}
          onChange={(date) => set({ date })}
          prefer={scheduled ? "near" : "past"}
          className={styles.dateField}
        />
        {scheduled && (
          <>
            <TimeField
              value={draft.time}
              onChange={(time) => set({ time })}
              className={styles.timeField}
            />
            <Input
              value={draft.place}
              onChange={(e) => set({ place: e.target.value })}
              placeholder={t("application.placeOrVideoCall")}
              aria-label={t("common.place")}
              className={styles.placeField}
            />
          </>
        )}
        <Input
          autoFocus={autoFocus}
          value={draft.note}
          onChange={(e) => set({ note: e.target.value })}
          placeholder={info.placeholder}
          className={styles.noteField}
        />
      </div>
      <div className={styles.formFooter}>
        <p className={styles.formHint}>
          {nextStatus
            ? t("application.theStatusWillBecome", {
                label: statusInfo[nextStatus].label,
              })
            : emptyNote
              ? t("application.writeAFewWordsFor")
              : ""}
        </p>
        <div className={styles.formButtons}>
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
      <li className={styles.item}>
        <span className={cn(styles.dot, dotTones[info.tone])} />
        <div className={styles.formBox}>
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
    <li className={styles.item}>
      <span className={cn(styles.dot, dotTones[info.tone])} />
      <div className={styles.eventRow}>
        <div className={styles.eventBody}>
          {/* The note is the sentence; the kind is a quiet tag. */}
          <p className={styles.eventTitle}>{event.note || info.label}</p>
          <div className={styles.eventMeta}>
            <span className={styles.tabular} title={describe(event.date)}>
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
                · <Icon name="pin" size="xs" className={styles.pinIcon} />
                {event.place}
              </span>
            )}
            {upcoming && (
              <span className={styles.upcoming}>
                · {t("application.upcoming")}
              </span>
            )}
          </div>
        </div>
        <div className={styles.eventActions}>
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
      <ol className={styles.list}>
        <span className={styles.rail} aria-hidden="true" />
        {application.appliedOn ? (
          <li className={styles.item}>
            <span className={cn(styles.dot, styles.dotSent)} />
            <div className={styles.sentHead}>
              <span className={styles.eventTitle}>
                {t("application.applicationSent")}
              </span>
              <span
                className={styles.sentDate}
                title={describe(application.appliedOn)}
              >
                {compact(application.appliedOn)}
              </span>
            </div>
            {application.channel && (
              <p className={styles.subNote}>
                {t("common.through")} {channelLabel(application.channel)}
              </p>
            )}
          </li>
        ) : (
          <li className={styles.item}>
            <span className={cn(styles.dot, styles.dotPreparing)} />
            <span className={styles.eventTitle}>
              {t("application.beingPrepared")}
            </span>
            <p className={styles.subNote}>
              {t("application.prepareTheCvAndThe")}
            </p>
          </li>
        )}
        {events.map((event) => (
          <EventRow key={event.id} application={application} event={event} />
        ))}
      </ol>
      {composerOpen ? (
        <div className={styles.formBox}>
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
          className={styles.addBtn}
        >
          <Icon name="plus" />
          {t("application.addToTheTimelineAn")}
        </button>
      )}
    </div>
  );
}
