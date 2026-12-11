"use client";
/** Touch joystick (bottom-left). Writes a normalised vector to `input`. */
import { useRef, useState } from "react";
import { input } from "@/input/inputState";

const RADIUS = 56;

export function VirtualJoystick() {
  const base = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  const update = (clientX: number, clientY: number) => {
    const el = base.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    const nx = dx / RADIUS;
    const ny = -dy / RADIUS;
    // small dead zone
    const mag = Math.hypot(nx, ny);
    const k = mag < 0.12 ? 0 : (mag - 0.12) / 0.88 / mag;
    input.joyX = nx * k;
    input.joyY = ny * k;
    setKnob({ x: dx, y: dy, active: true });
  };

  const end = () => {
    pointerId.current = null;
    input.joyX = 0;
    input.joyY = 0;
    setKnob({ x: 0, y: 0, active: false });
  };

  return (
    <div
      ref={base}
      className="glass fixed z-20 flex items-center justify-center rounded-full"
      style={{
        width: RADIUS * 2 + 24,
        height: RADIUS * 2 + 24,
        left: "calc(1.25rem + var(--safe-left))",
        bottom: "calc(1.5rem + var(--safe-bottom))",
        touchAction: "none",
        opacity: knob.active ? 0.95 : 0.7,
      }}
      onPointerDown={(e) => {
        if (pointerId.current !== null) return;
        pointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === pointerId.current) update(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => e.pointerId === pointerId.current && end()}
      onPointerCancel={(e) => e.pointerId === pointerId.current && end()}
      aria-label="Movement joystick"
      role="application"
    >
      <div
        className="rounded-full bg-paper shadow-md"
        style={{
          width: 54,
          height: 54,
          transform: `translate(${knob.x}px, ${knob.y}px)`,
          transition: knob.active ? "none" : "transform 0.18s ease-out",
          border: "2px solid rgba(232,132,143,0.6)",
        }}
      />
    </div>
  );
}
