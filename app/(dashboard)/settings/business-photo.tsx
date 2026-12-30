"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { setBusinessPhoto, removeBusinessPhoto } from "@/lib/actions/business-photo";

const STAGE = 260;
const OUTPUT = 480;

function WaveIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 74 70">
      <rect x="0" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" />
      <rect x="14" y="15" width="12" height="40" rx="6" fill="#8b5cf6" />
      <rect x="30" y="0" width="14" height="70" rx="7" fill="#4f16c4" />
      <rect x="48" y="15" width="12" height="40" rx="6" fill="#8b5cf6" />
      <rect x="63" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" />
    </svg>
  );
}

export function BusinessAvatar({ url, className = "" }: { url: string | null; className?: string }) {
  return (
    <span className={`biz-avatar ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, not a static import next/image can optimize */}
      {url ? <img src={url} alt="" /> : <WaveIcon />}
    </span>
  );
}

export function BusinessPhotoUpload({
  businessId,
  photoUrl,
}: {
  businessId: string;
  photoUrl: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reset() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setImgEl(null);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setRotation(0);
    setError(null);
  }

  function onPick(f: File | null | undefined) {
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
      setError("Use a PNG, JPG or WebP image.");
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      setError("That photo is too large — please use one under 8 MB.");
      return;
    }
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setRotation(0);
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
    setPreviewUrl(url);
    setFile(f);
  }

  function baseScale(img: HTMLImageElement) {
    return STAGE / Math.min(img.naturalWidth, img.naturalHeight);
  }

  async function handleSave() {
    if (!file || !imgEl) return;
    setSaving(true);
    setError(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT;
      canvas.height = OUTPUT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas context");
      const k = OUTPUT / STAGE;
      const scale = baseScale(imgEl) * zoom;

      ctx.save();
      ctx.beginPath();
      ctx.arc(OUTPUT / 2, OUTPUT / 2, OUTPUT / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#eeeeee";
      ctx.fillRect(0, 0, OUTPUT, OUTPUT);
      ctx.translate(OUTPUT / 2 + offsetX * k, OUTPUT / 2 + offsetY * k);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(scale * k, scale * k);
      ctx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);
      ctx.restore();

      const blob: Blob = await new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", 0.92),
      );

      const path = `${businessId}/photo-${Date.now()}.jpg`;
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from("business-photos")
        .upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (uploadError) {
        setError("Couldn't upload the photo. Please try again.");
        setSaving(false);
        return;
      }

      const result = await setBusinessPhoto(path);
      if (result && "error" in result) {
        setError(result.error);
        setSaving(false);
        return;
      }

      setSaving(false);
      setOpen(false);
      reset();
      router.refresh();
    } catch {
      setError("Something went wrong positioning that photo. Please try again.");
      setSaving(false);
    }
  }

  async function handleRemove() {
    setSaving(true);
    await removeBusinessPhoto();
    setSaving(false);
    setOpen(false);
    reset();
    router.refresh();
  }

  const transform = imgEl
    ? `translate(-50%, -50%) translate(${offsetX}px, ${offsetY}px) rotate(${rotation}deg) scale(${baseScale(imgEl) * zoom})`
    : undefined;

  return (
    <>
      <button type="button" className="btn soft" onClick={() => setOpen(true)}>
        {photoUrl ? "Change photo" : "Upload photo"}
      </button>

      {open && (
        <div className="modal-overlay" onClick={() => !saving && (setOpen(false), reset())}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            {!file ? (
              <>
                <div className="modal-head">
                  <div>
                    <h2>Upload your photo</h2>
                    <p className="sub">Your team sees it next to your name.</p>
                  </div>
                </div>
                <div
                  className="photo-drop"
                  style={{ marginTop: 16 }}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    onPick(e.dataTransfer.files?.[0]);
                  }}
                >
                  <p>Choose a photo</p>
                  <p className="sub" style={{ marginTop: 4 }}>
                    Or drop one here. JPG, PNG or WebP, up to 8 MB.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => onPick(e.target.files?.[0])}
                />
                {error && (
                  <p className="err" role="alert" style={{ marginTop: 10 }}>
                    {error}
                  </p>
                )}
                <div className="modal-actions">
                  <button type="button" className="btn soft" onClick={() => (setOpen(false), reset())}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="modal-head">
                  <div>
                    <h2>Position your photo</h2>
                    <p className="sub">Drag the photo to move it.</p>
                  </div>
                </div>
                <div
                  className="photo-stage"
                  style={{ marginTop: 16 }}
                  onMouseDown={(e) => {
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const startOffX = offsetX;
                    const startOffY = offsetY;
                    function onMove(ev: MouseEvent) {
                      setOffsetX(startOffX + (ev.clientX - startX));
                      setOffsetY(startOffY + (ev.clientY - startY));
                    }
                    function onUp() {
                      window.removeEventListener("mousemove", onMove);
                      window.removeEventListener("mouseup", onUp);
                    }
                    window.addEventListener("mousemove", onMove);
                    window.addEventListener("mouseup", onUp);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a local blob: preview URL, next/image can't load it */}
                  <img src={previewUrl ?? ""} alt="" style={{ transform }} draggable={false} />
                </div>

                <div className="slider-row">
                  <label>Zoom</label>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.01}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <label>Left, right</label>
                  <input
                    type="range"
                    min={-120}
                    max={120}
                    step={1}
                    value={offsetX}
                    onChange={(e) => setOffsetX(Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <label>Up, down</label>
                  <input
                    type="range"
                    min={-120}
                    max={120}
                    step={1}
                    value={offsetY}
                    onChange={(e) => setOffsetY(Number(e.target.value))}
                  />
                </div>

                <div
                  className="photo-drop sm"
                  style={{ marginTop: 14 }}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    onPick(e.dataTransfer.files?.[0]);
                  }}
                >
                  Choose a different photo, or drop one here
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => onPick(e.target.files?.[0])}
                />

                {error && (
                  <p className="err" role="alert" style={{ marginTop: 10 }}>
                    {error}
                  </p>
                )}

                <div className="modal-actions" style={{ justifyContent: "space-between" }}>
                  <button type="button" className="btn soft" onClick={() => setRotation((r) => (r + 90) % 360)}>
                    Rotate
                  </button>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button type="button" className="btn soft" onClick={() => (setOpen(false), reset())}>
                      Cancel
                    </button>
                    <button type="button" className="btn" disabled={saving} onClick={handleSave}>
                      {saving ? "Saving…" : "Save photo"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {photoUrl && !open && (
        <button
          type="button"
          className="link"
          style={{ marginLeft: 10 }}
          onClick={handleRemove}
          disabled={saving}
        >
          Remove photo
        </button>
      )}
    </>
  );
}
