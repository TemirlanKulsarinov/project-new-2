"use client";

import { useContext } from "react";
import { AppContext } from "@/context/AppContext";
import SearchPicker from "@/components/SearchPicker";

export default function UserSearchPicker({value,onChange,disabled,regularOnly=false}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  regularOnly?: boolean;
}) {
  const {currentUser,users} = useContext(AppContext);
  const options = Object.values(users).filter(user => user.id !== currentUser.id && (!regularOnly || user.role === "user"))
    .map(user => ({value:user.id,label:`@${user.username}`,description:`${user.firstName} ${user.lastName}`,image:user.image}));
  return <SearchPicker label="Найти пользователя по @логину" placeholder="@логин" value={value} onChange={onChange}
    disabled={disabled} options={options} searchDescription emptyLabel="Пользователи не найдены." />;
}
