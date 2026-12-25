"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];
const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

export default function MiniCalendarPicker({
  value,
  onChange,
}: {
  value: string; // YYYY-MM-DD
  onChange: (nextDate: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(() => {
    if (!value || !value.includes("-")) return "";
    const [y, m, d] = value.split("-");
    return y && m && d ? `${d}/${m}/${y}` : "";
  });
  const [viewYear, setViewYear] = useState(() => Number(value.split("-")[0]) || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (Number(value.split("-")[1]) || 1) - 1);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const [y, m] = value.split("-").map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
    const [yy, mm, dd] = value ? value.split("-") : ["", "", ""];
    setTyped(yy && mm && dd ? `${dd}/${mm}/${yy}` : "");
  }, [value]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayISO = new Date().toISOString().slice(0, 10);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else setViewMonth(viewMonth - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else setViewMonth(viewMonth + 1);
  }

  function selectDay(day: number) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    onChange(iso);
    setOpen(false);
  }

  const [sy, sm, sd] = value ? value.split("-") : ["", "", ""];
  const display = sy && sm && sd ? `${sd}/${sm}/${sy}` : "Selecione a data";
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: currentYear + 5 - 1920 + 1 }).map((_, i) => 1920 + i);

  return (
    <div ref={ref} className="relative inline-block">
      <div className="flex items-center gap-2 bg-zinc-950 border border-[#D4AF37]/40 rounded-lg px-3 py-1.5">
        <input
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/aaaa"
          maxLength={10}
          value={typed}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
            let formatted = digits;
            if (digits.length > 4) formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
            else if (digits.length > 2) formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
            setTyped(formatted);
            if (digits.length === 8) {
              const dd = Number(digits.slice(0, 2));
              const mm = Number(digits.slice(2, 4));
              const yyyy = Number(digits.slice(4, 8));
              if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && yyyy >= 1900 && yyyy <= 2100) {
                onChange(`${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`);
              }
            } else if (digits.length === 0) {
              onChange("");
            }
          }}
          className="w-24 bg-transparent text-xs font-bold text-[#F3D066] placeholder:text-zinc-500 outline-none"
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title="Abrir calendário"
          className="p-0.5 text-[#D4AF37] hover:text-[#F3D066] cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5" />
        </button>
      </div>

      {open && (
        <div className="absolute left-0 mt-2 z-50 w-72 bg-black border border-[#D4AF37]/40 rounded-2xl p-4 shadow-2xl shadow-black/80 space-y-3">
          {/* Mês e Ano */}
          <div className="flex items-center justify-between gap-1.5">
            <button type="button" onClick={prevMonth} className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex gap-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-semibold text-[#F3D066]"
              >
                {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-semibold text-zinc-200"
              >
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button type="button" onClick={nextMonth} className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Dias da semana */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="text-[10px] font-bold text-zinc-500 py-1">{w}</span>
            ))}
            {Array.from({ length: firstDay }).map((_, i) => <span key={`e-${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const isSelected = iso === value;
              const isToday = iso === todayISO;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => selectDay(day)}
                  className={`h-8 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isSelected
                      ? "bg-[#D4AF37] text-zinc-950 font-extrabold"
                      : isToday
                      ? "border border-[#D4AF37]/60 text-[#F3D066] hover:bg-zinc-800"
                      : "text-zinc-200 hover:bg-zinc-800"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="flex justify-between pt-1 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => { onChange(todayISO); setOpen(false); }}
              className="text-xs font-semibold text-[#E5C158] hover:text-[#F3D066] cursor-pointer"
            >
              Ir para hoje
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer">
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
