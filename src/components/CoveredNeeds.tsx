import { useMemo, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { api } from "../api";
import { currentSnapshot } from "../sync";
import { RoomIcon } from "../icons";
import { Link } from "../router";
import { Sheet } from "./ui";

export type CoveredNeed = {
  id: string;
  title: string;
  room_id: string;
  room_name: string;
};

const norm = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Needs (with their room names) for the given ids, from the on-device copy. */
export function needsByIds(ids: string[]): CoveredNeed[] {
  const snap = currentSnapshot();
  if (!snap) return [];
  return ids.flatMap((id) => {
    const n = snap.needs.find((x) => x.id === id);
    const r = n && snap.rooms.find((x) => x.id === n.room_id);
    return n && r
      ? [{ id: n.id, title: n.title, room_id: r.id, room_name: r.name }]
      : [];
  });
}

/** Every need, by room, for picking the ones a candidate is in. */
export function NeedPicker({
  selected,
  onClose,
  onSave,
}: {
  selected: string[];
  onClose: () => void;
  onSave: (ids: string[]) => Promise<void>;
}) {
  const [picked, setPicked] = useState(() => new Set(selected));
  // rooms start folded, except the ones holding a picked need; a search opens every room it matches
  const [open, setOpen] = useState(
    () => new Set(needsByIds(selected).map((n) => n.room_id)),
  );
  const toggleRoom = (roomId: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const rooms = useMemo(() => {
    const snap = currentSnapshot();
    if (!snap) return [];
    const q = norm(query.trim());
    return [...snap.rooms]
      .sort((a, b) => a.sort - b.sort || a.created_at - b.created_at)
      .map((r) => ({
        room: r,
        needs: snap.needs
          .filter((n) => n.room_id === r.id)
          .filter(
            (n) => !q || norm(n.title).includes(q) || norm(r.name).includes(q),
          )
          .sort((a, b) => a.sort - b.sort || a.created_at - b.created_at),
      }))
      .filter((g) => g.needs.length);
  }, [query]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Sheet title="Karşıladığı ihtiyaçlar" onClose={onClose}>
      <div className="need-picker">
        <label className="search">
          <Search size={16} aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="İhtiyaç ya da oda ara"
            aria-label="Ara"
          />
        </label>
        <div className="need-picker-list">
          {rooms.map(({ room, needs }) => {
            const isOpen = !!query.trim() || open.has(room.id);
            const count = needs.filter((n) => picked.has(n.id)).length;
            return (
              <div
                key={room.id}
                className={`need-picker-room ${isOpen ? "" : "closed"}`}
              >
                <button
                  type="button"
                  className="builder-room-head need-picker-head"
                  aria-expanded={isOpen}
                  onClick={() => toggleRoom(room.id)}
                >
                  <RoomIcon name={room.icon} size={14} />
                  <span className="builder-room-name">{room.name}</span>
                  {count > 0 && (
                    <span className="need-picker-count tnum">
                      {count} seçili
                    </span>
                  )}
                  <ChevronDown
                    size={15}
                    className="builder-room-chevron"
                    aria-hidden
                  />
                </button>
                {isOpen &&
                  needs.map((n) => {
                    const on = picked.has(n.id);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        className={`need-pick ${on ? "on" : ""}`}
                        onClick={() => toggle(n.id)}
                      >
                        <span className="need-pick-box">
                          {on && <Check size={14} strokeWidth={3} />}
                        </span>
                        {n.title}
                      </button>
                    );
                  })}
              </div>
            );
          })}
          {!rooms.length && <p className="empty-note">Eşleşen ihtiyaç yok.</p>}
        </div>
        <div className="form-actions">
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSave([...picked]);
                onClose();
              } catch (e) {
                alert((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {busy
              ? "Kaydediliyor"
              : `Kaydet${picked.size ? ` (${picked.size})` : ""}`}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/**
 * The needs a candidate is in, all equals: it shows up in each of their lists. Taking it out of the
 * last one moves it to "Diğer" rather than deleting it.
 */
export function CoveredNeeds({
  itemId,
  needs,
  onChange,
}: {
  itemId: string;
  needs: CoveredNeed[];
  onChange: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const save = async (ids: string[]) => {
    await api(`/items/${itemId}/needs`, {
      method: "PUT",
      body: { need_ids: ids },
    });
    onChange();
  };
  const remove = (n: CoveredNeed) => {
    if (
      needs.length === 1 &&
      !confirm(
        `"${n.title}" son ihtiyacı. Çıkarırsan aday "Diğer" odasına taşınır.`,
      )
    )
      return;
    save(needs.filter((c) => c.id !== n.id).map((c) => c.id));
  };
  return (
    <div className="fact">
      <dt>İhtiyaçlar</dt>
      <dd className="fact-links">
        {needs.map((n) => (
          <span key={n.id} className="fact-link-wrap">
            <Link
              to={`/n/${n.id}`}
              className="fact-link"
              title={`${n.room_name} · ${n.title}`}
            >
              {n.title}
            </Link>
            <button
              type="button"
              className="fact-x"
              aria-label={`${n.title} ihtiyacından çıkar`}
              onClick={() => remove(n)}
            >
              <X size={12} strokeWidth={2.5} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="fact-add"
          onClick={() => setPicking(true)}
        >
          <Plus size={13} strokeWidth={2.25} />
          Ekle
        </button>
      </dd>
      {picking && (
        <NeedPicker
          selected={needs.map((c) => c.id)}
          onClose={() => setPicking(false)}
          onSave={save}
        />
      )}
    </div>
  );
}
