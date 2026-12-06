/**
 * A vertical list reordered by dragging a handle (dnd-kit), with the mouse,
 * a finger or the keyboard (Space to pick up, arrows to move, Space to drop).
 */
import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  type Modifier,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { t } from "~/i18n";

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export type HandleProps = HTMLAttributes<HTMLElement>;

function Item({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled?: boolean;
  children: (handle: HandleProps, dragging: boolean) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 10 : undefined,
  };
  return (
    <div ref={setNodeRef} style={style}>
      {children(
        {
          ...attributes,
          ...listeners,
          "aria-roledescription": t("élément déplaçable", "movable item"),
        } as HandleProps,
        isDragging,
      )}
    </div>
  );
}

export function SortableList<T>({
  items,
  getId,
  onMove,
  disabled,
  children,
}: {
  items: T[];
  getId: (item: T) => string;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  children: (item: T, handle: HandleProps, dragging: boolean) => ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const ids = items.map(getId);
  const position = (id: string | number) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      t(
        `Élément ${position(active.id)} sur ${ids.length} saisi.`,
        `Picked up item ${position(active.id)} of ${ids.length}.`,
      ),
    onDragOver: ({ over }) =>
      over
        ? t(
            `Position ${position(over.id)} sur ${ids.length}.`,
            `Position ${position(over.id)} of ${ids.length}.`,
          )
        : "",
    onDragEnd: ({ over }) =>
      over
        ? t(
            `Déposé en position ${position(over.id)}.`,
            `Dropped at position ${position(over.id)}.`,
          )
        : t("Déposé.", "Dropped."),
    onDragCancel: () => t("Déplacement annulé.", "Move cancelled."),
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) onMove(from, to);
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalOnly]}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: t(
            "Pour déplacer cet élément, appuyez sur Espace, utilisez les flèches haut et bas, puis Espace pour le déposer ou Échap pour annuler.",
            "To move this item, press Space, use the up and down arrows, then Space to drop it or Escape to cancel.",
          ),
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <Item key={getId(item)} id={getId(item)} disabled={disabled}>
            {(handle, dragging) => children(item, handle, dragging)}
          </Item>
        ))}
      </SortableContext>
    </DndContext>
  );
}
