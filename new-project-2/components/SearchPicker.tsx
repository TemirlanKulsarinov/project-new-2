"use client";

import { useId, useRef, useState } from "react";
import Avatar from "@/components/Avatar";
import { inputClass } from "@/lib/ui";

export type SearchOption<Value extends string | number> = {
  value: Value;
  label: string;
  description?: string;
  image?: string;
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/^@/, "");

export default function SearchPicker<Value extends string | number>({
  label, placeholder, value, options, onChange, disabled, searchDescription = false, preserveSelection = false, clearLabel = "Сменить", emptyLabel = "Ничего не найдено.",
}: {
  label: string;
  placeholder: string;
  value: Value | null;
  options: SearchOption<Value>[];
  onChange: (value: Value | null) => void;
  disabled?: boolean;
  searchDescription?: boolean;
  preserveSelection?: boolean;
  clearLabel?: string;
  emptyLabel?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query,setQuery] = useState("");
  const selected = options.find(option => option.value === value);
  const needle = normalize(query);
  const results = needle && (!selected || preserveSelection) ? options
    .map(option => ({option,index:normalize(option.label).indexOf(needle)}))
    .filter(({option,index}) => index >= 0 || searchDescription && normalize(option.description ?? "").includes(needle))
    .sort((a,b) => (a.index < 0 ? Infinity : a.index)-(b.index < 0 ? Infinity : b.index) ||
      a.option.label.localeCompare(b.option.label,"ru"))
    .slice(0,8).map(({option}) => option) : [];

  const pick = (option: SearchOption<Value>) => {
    setQuery("");
    onChange(option.value);
  };

  return <div className="min-w-0 space-y-1.5 text-sm">
    <label htmlFor={id} className="block font-medium">{label}</label>
    <input id={id} ref={input} type="search" autoComplete="off" placeholder={placeholder} disabled={disabled}
      className={inputClass} value={preserveSelection ? query : selected?.label ?? query} onChange={event => {
        setQuery(event.target.value);
        if (selected && !preserveSelection) onChange(null);
      }} onKeyDown={event => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (results.length === 1) pick(results[0]);
      }} />
    {selected && <div className="flex items-center gap-2 rounded-xl border border-purple-200 bg-white px-2.5 py-1.5 dark:border-purple-900/70 dark:bg-neutral-900">
      <OptionLabel option={selected} />
      <button type="button" disabled={disabled} className="text-xs font-semibold text-purple-700 dark:text-purple-300" onClick={() => {
        setQuery("");onChange(null);input.current?.focus();
      }}>{clearLabel}</button>
    </div>}
    {needle && (!selected || preserveSelection) && (results.length ? <ul className="surface-enter divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
      {results.map(option => <li key={option.value}>
        <button type="button" disabled={disabled}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-purple-50 focus-visible:bg-purple-50 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800"
          onClick={() => pick(option)}>
          <OptionLabel option={option} />
        </button>
      </li>)}
    </ul> : <p role="status" className="text-xs text-gray-500 dark:text-neutral-400">{emptyLabel}</p>)}
  </div>;
}

function OptionLabel({option}: {option: SearchOption<string | number>}) {
  return <>
    {option.image && <Avatar src={option.image} alt="" sizeClass="size-8" />}
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{option.label}</span>
      {option.description && <span className="block truncate text-xs text-gray-500 dark:text-neutral-400">{option.description}</span>}
    </span>
  </>;
}
