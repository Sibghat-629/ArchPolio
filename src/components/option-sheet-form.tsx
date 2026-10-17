"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect, Material, OptionSheet } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { formatRange, getMaterialRange, getPublicImageUrl, MATERIAL_CATEGORIES } from "@/lib/utils";

type OptionDraft = { key: string; materialId: string; recommended: boolean };
type ItemDraft = { key: string; name: string; quantity: number; unit: string; category: string; options: OptionDraft[] };
type RoomDraft = { key: string; name: string; items: ItemDraft[] };

function makeItem(category: string, materials: Material[], unit?: string): ItemDraft {
  const categoryMaterials = materials.filter((material) => material.category === category);
  const firstUnit = unit ?? categoryMaterials[0]?.unit ?? "sq ft";
  const firstMaterial = categoryMaterials.find((material) => material.unit === firstUnit);
  return {
    key: crypto.randomUUID(),
    name: category,
    quantity: 0,
    unit: firstUnit,
    category,
    options: firstMaterial ? [{ key: crypto.randomUUID(), materialId: firstMaterial.id, recommended: true }] : [],
  };
}

export function OptionSheetForm({ sheetId }: { sheetId?: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Architect | null>(null);
  const [sheet, setSheet] = useState<OptionSheet | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [clientName, setClientName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [rooms, setRooms] = useState<RoomDraft[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { if (active) { setError(authError?.message ?? "Please log in again."); setLoading(false); } return; }
      const [profileResult, materialsResult, sheetResult] = await Promise.all([
        supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("materials").select("*").order("category").order("name"),
        sheetId ? supabase.from("option_sheets").select("*").eq("id", sheetId).eq("architect_id", auth.user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (!active) return;
      const failure = profileResult.error ?? materialsResult.error ?? sheetResult.error;
      if (failure) setError(failure.message);
      setProfile(profileResult.data);
      setMaterials(materialsResult.data ?? []);
      setSheet(sheetResult.data);
      if (sheetResult.data) {
        setClientName(sheetResult.data.client_name);
        setProjectName(sheetResult.data.project_name);
        const { data: roomRows, error: roomError } = await supabase.from("sheet_rooms").select("*").eq("sheet_id", sheetResult.data.id).order("position");
        if (!active) return;
        if (roomError) setError(roomError.message);
        const fetchedRooms = roomRows ?? [];
        const roomIds = fetchedRooms.map((room) => room.id);
        const { data: itemRows, error: itemError } = roomIds.length
          ? await supabase.from("sheet_items").select("*").in("room_id", roomIds).order("position")
          : { data: [], error: null };
        if (!active) return;
        if (itemError) setError(itemError.message);
        const fetchedItems = itemRows ?? [];
        const itemIds = fetchedItems.map((item) => item.id);
        const { data: optionRows, error: optionError } = itemIds.length
          ? await supabase.from("sheet_options").select("*").in("item_id", itemIds)
          : { data: [], error: null };
        if (!active) return;
        if (optionError) setError(optionError.message);
        setRooms(fetchedRooms.map((room) => ({
          key: room.id,
          name: room.name,
          items: fetchedItems.filter((item) => item.room_id === room.id).map((item) => {
            const options = (optionRows ?? []).filter((option) => option.item_id === item.id);
            const firstMaterial = materialsResult.data?.find((material) => material.id === options[0]?.material_id);
            return {
              key: item.id,
              name: item.item_name,
              quantity: Number(item.quantity),
              unit: item.unit,
              category: firstMaterial?.category ?? MATERIAL_CATEGORIES[0],
              options: options.map((option) => ({ key: option.id, materialId: option.material_id, recommended: option.is_recommended })),
            };
          }),
        })));
      } else {
        setRooms([{ key: crypto.randomUUID(), name: "Lounge", items: [makeItem("Flooring", materialsResult.data ?? [])] }]);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [sheetId]);

  const total = useMemo(() => rooms.reduce((sum, room) => room.items.reduce((roomSum, item) => {
    const recommended = item.options.find((option) => option.recommended);
    const material = materials.find((candidate) => candidate.id === recommended?.materialId);
    if (!material) return roomSum;
    const range = getMaterialRange(material, Number(item.quantity) || 0);
    return { low: roomSum.low + range.low, high: roomSum.high + range.high };
  }, sum), { low: 0, high: 0 }), [rooms, materials]);

  function updateRoom(roomKey: string, updater: (room: RoomDraft) => RoomDraft) {
    setRooms((current) => current.map((room) => room.key === roomKey ? updater(room) : room));
  }
  function updateItem(roomKey: string, itemKey: string, updater: (item: ItemDraft) => ItemDraft) {
    updateRoom(roomKey, (room) => ({ ...room, items: room.items.map((item) => item.key === itemKey ? updater(item) : item) }));
  }
  function addRoom() {
    setRooms((current) => [...current, { key: crypto.randomUUID(), name: `Room ${current.length + 1}`, items: [] }]);
  }
  function addItem(roomKey: string) {
    const initialCategory = MATERIAL_CATEGORIES.find((category) => materials.some((material) => material.category === category)) ?? MATERIAL_CATEGORIES[0];
    updateRoom(roomKey, (room) => ({ ...room, items: [...room.items, makeItem(initialCategory, materials)] }));
  }
  function addOption(roomKey: string, item: ItemDraft) {
    if (item.options.length >= 3) return;
    const usedIds = item.options.map((option) => option.materialId);
    const next = materials.find((material) => material.category === item.category && material.unit === item.unit && !usedIds.includes(material.id));
    if (!next) { setError("There are no more distinct materials for this category and unit."); return; }
    updateItem(roomKey, item.key, (current) => ({
      ...current,
      options: [...current.options, { key: crypto.randomUUID(), materialId: next.id, recommended: false }],
    }));
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const invalidItem = rooms.flatMap((room) => room.items).find((item) =>
      !item.name.trim() || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 ||
      item.options.length < 1 || item.options.length > 3 ||
      item.options.filter((option) => option.recommended).length !== 1 ||
      item.options.some((option) => !option.materialId),
    );
    if (!clientName.trim() || !projectName.trim()) { setError("Add both a client name and project name."); setSaving(false); return; }
    if (rooms.length === 0 || rooms.some((room) => !room.name.trim())) { setError("Add at least one room and give every room a name."); setSaving(false); return; }
    if (rooms.some((room) => room.items.length === 0)) { setError("Add at least one item to every room."); setSaving(false); return; }
    if (invalidItem) { setError(`“${invalidItem.name || "Item"}” needs a quantity, one to three material choices, and exactly one recommended choice.`); setSaving(false); return; }
    try {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error("Please log in again.");
      let record = sheet;
      if (record) {
        const { data, error: updateError } = await supabase.from("option_sheets").update({ client_name: clientName.trim(), project_name: projectName.trim() }).eq("id", record.id).select("*").single();
        if (updateError) throw updateError;
        record = data;
        const { error: deleteError } = await supabase.from("sheet_rooms").delete().eq("sheet_id", record.id);
        if (deleteError) throw deleteError;
      } else {
        const { data, error: insertError } = await supabase.from("option_sheets").insert({ architect_id: auth.user.id, client_name: clientName.trim(), project_name: projectName.trim() }).select("*").single();
        if (insertError) throw insertError;
        record = data;
      }
      for (const [roomIndex, room] of rooms.entries()) {
        const { data: savedRoom, error: roomError } = await supabase.from("sheet_rooms").insert({ sheet_id: record.id, name: room.name.trim(), position: roomIndex }).select("*").single();
        if (roomError) throw roomError;
        for (const [itemIndex, item] of room.items.entries()) {
          const { data: savedItem, error: itemError } = await supabase.from("sheet_items").insert({ room_id: savedRoom.id, item_name: item.name.trim(), quantity: Number(item.quantity), unit: item.unit, position: itemIndex }).select("*").single();
          if (itemError) throw itemError;
          const { error: optionsError } = await supabase.from("sheet_options").insert(item.options.map((option) => ({
            item_id: savedItem.id,
            material_id: option.materialId,
            is_recommended: option.recommended,
          })));
          if (optionsError) throw optionsError;
        }
      }
      router.push("/sheets");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn’t save this sheet. Please try again.");
    } finally { setSaving(false); }
  }

  const profilePhoto = getPublicImageUrl(profile?.photo_path ?? null);
  return (
    <DashboardShell title="Option sheets" profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">A CLEARER WAY TO COMPARE</p><h1>{sheet ? "Edit option sheet" : "New option sheet"}</h1><p>Pair each material choice with a cost range clients can understand.</p></div><Link className="button button-quiet no-print" href="/sheets">Back to sheets</Link></div>
      {error && <p className="form-error no-print" role="alert">{error}</p>}
      {loading ? <div className="loading-screen">Loading option sheet…</div> : !profile ? <div className="empty-state">Complete your profile before creating a sheet. <Link href="/onboarding">Get started →</Link></div> : (
        <form className="form-card" onSubmit={save}>
          <div className="print-header">
            {profilePhoto && <Image src={profilePhoto} width={50} height={50} unoptimized alt="" style={{ objectFit: "cover", float: "right", borderRadius: "50%" }} />}
            <h1>{profile.full_name}</h1>
            <div>{profile.firm_name ?? ""} · {profile.city} · {profile.contact_email}{profile.phone ? ` · ${profile.phone}` : ""}</div>
            <p>Material options · {new Date().toLocaleDateString("en-PK")}</p>
          </div>
          <section className="form-section no-print"><h2>For your client</h2><p>A little context makes every choice easier to understand.</p>
            <div className="field-grid">
              <label className="field"><span>Client name *</span><input value={clientName} onChange={(event) => setClientName(event.target.value)} required /></label>
              <label className="field"><span>Project name *</span><input value={projectName} onChange={(event) => setProjectName(event.target.value)} required /></label>
            </div>
          </section>
          <div className="print-header"><strong>Prepared for: {clientName}</strong><div>Project: {projectName}</div></div>
          <section>
            <div className="form-section no-print"><h2>Rooms & materials</h2><p>Choose up to three options for each item and recommend one. Costs update as quantities and choices change.</p></div>
            {rooms.map((room) => <section className="sheet-room" key={room.key}>
              <div className="sheet-room-head"><input aria-label="Room name" value={room.name} onChange={(event) => updateRoom(room.key, (current) => ({ ...current, name: event.target.value }))} /><button className="small-link danger-link no-print" type="button" onClick={() => setRooms((current) => current.filter((item) => item.key !== room.key))}>Remove room</button></div>
              {room.items.map((item) => {
                const units = [...new Set(materials.filter((material) => material.category === item.category).map((material) => material.unit))];
                const options = materials.filter((material) => material.category === item.category && material.unit === item.unit);
                return <article className="sheet-item" key={item.key}>
                  <div className="sheet-item-head"><input aria-label="Item name" value={item.name} onChange={(event) => updateItem(room.key, item.key, (current) => ({ ...current, name: event.target.value }))} /><button className="small-link danger-link no-print" type="button" onClick={() => updateRoom(room.key, (current) => ({ ...current, items: current.items.filter((row) => row.key !== item.key) }))}>Remove item</button></div>
                  <div className="sheet-item-fields no-print">
                    <label className="field"><span>Category</span><select value={item.category} onChange={(event) => updateItem(room.key, item.key, (current) => ({ ...current, category: event.target.value, unit: materials.find((material) => material.category === event.target.value)?.unit ?? "", options: [] }))}>{MATERIAL_CATEGORIES.filter((category) => materials.some((material) => material.category === category)).map((category) => <option key={category}>{category}</option>)}</select></label>
                    <label className="field"><span>Quantity</span><input type="number" min="0" step="0.01" value={item.quantity} onChange={(event) => updateItem(room.key, item.key, (current) => ({ ...current, quantity: Number(event.target.value) }))} /></label>
                    <label className="field"><span>Unit</span><select value={item.unit} onChange={(event) => updateItem(room.key, item.key, (current) => ({ ...current, unit: event.target.value, options: [] }))}>{units.map((unit) => <option key={unit}>{unit}</option>)}</select></label>
                  </div>
                  <p className="print-item-meta">{Number(item.quantity).toLocaleString()} {item.unit}</p>
                  <div className="sheet-option-list">
                    {item.options.map((option) => {
                      const material = materials.find((candidate) => candidate.id === option.materialId);
                      const range = material ? getMaterialRange(material, Number(item.quantity) || 0) : null;
                      return <div className="sheet-option" key={option.key}>
                        <select aria-label="Material option" className="no-print" value={option.materialId} onChange={(event) => updateItem(room.key, item.key, (current) => ({ ...current, options: current.options.map((choice) => choice.key === option.key ? { ...choice, materialId: event.target.value } : choice) }))}>
                          {options.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
                        </select>
                        <span className="no-print" style={{ display: "none" }}>{material?.name}</span>
                        <label className="no-print" style={{ display: "flex", alignItems: "center", gap: 5 }}><input type="radio" name={`recommended-${room.key}-${item.key}`} checked={option.recommended} onChange={() => updateItem(room.key, item.key, (current) => ({ ...current, options: current.options.map((choice) => ({ ...choice, recommended: choice.key === option.key })) }))} />Recommended</label>
                        <span className="sheet-option-total">{range ? formatRange(range.low, range.high) : "Choose a material"}</span>
                        <button className="small-link danger-link no-print" type="button" onClick={() => updateItem(room.key, item.key, (current) => {
                          const remaining = current.options.filter((choice) => choice.key !== option.key);
                          if (option.recommended && remaining.length) remaining[0] = { ...remaining[0], recommended: true };
                          return { ...current, options: remaining };
                        })}>Remove</button>
                        <span className="print-material" style={{ display: "none" }}>{material?.name}{option.recommended ? " · Recommended" : ""} — {range ? formatRange(range.low, range.high) : ""}</span>
                      </div>;
                    })}
                  </div>
                  <div className="no-print" style={{ marginTop: 10 }}><button className="small-link" type="button" disabled={item.options.length >= 3} onClick={() => addOption(room.key, item)}>+ Add another option</button></div>
                </article>;
              })}
              <div className="no-print" style={{ padding: "11px 15px" }}><button className="small-link" type="button" onClick={() => addItem(room.key)}>+ Add item</button></div>
            </section>)}
            <div className="form-actions no-print" style={{ justifyContent: "flex-start" }}><button className="button button-quiet" type="button" onClick={addRoom}>+ Add a room</button></div>
          </section>
          <section className="sheet-total"><span>Recommended options · estimated total</span><strong>{formatRange(total.low, total.high)}</strong></section>
          <p className="print-footer">Rough estimate. Rates are indicative ranges and change with market prices.</p>
          <div className="form-actions no-print">
            <Link href="/sheets" className="button button-quiet">Cancel</Link>
            <button className="button button-quiet" type="button" onClick={() => window.print()}>Download PDF&nbsp; ↓</button>
            <button className="button button-dark" type="submit" disabled={saving}>{saving ? "Saving…" : sheet ? "Save changes" : "Save option sheet"}</button>
          </div>
        </form>
      )}
    </DashboardShell>
  );
}
