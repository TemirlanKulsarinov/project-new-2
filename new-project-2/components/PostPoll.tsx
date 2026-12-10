"use client";

import { useContext } from "react";
import { AppContext, type Post } from "@/context/AppContext";

export default function PostPoll({ post }: { post: Post }) {
  const {voteOnPoll} = useContext(AppContext);
  const poll = post.poll;
  if (!poll) return null;
  const total = poll.votes.reduce((sum,count)=>sum+count,0);
  return <section aria-label="Опрос" onClick={(event)=>event.stopPropagation()} className="my-3 space-y-2 rounded-xl border border-gray-200 p-3 dark:border-neutral-800">
    <h3 className="break-words text-sm font-bold">{poll.question}</h3>
    {poll.options.map((option,index)=>{
      const count = poll.votes[index] ?? 0;
      const percent = total ? Math.round(count/total*100) : 0;
      return <button key={index} type="button" aria-pressed={poll.choice===index} onClick={()=>voteOnPoll(post.id,index)}
        className="relative isolate flex w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-gray-200 p-2 text-left text-sm aria-pressed:border-purple-500 dark:border-neutral-700">
        <span aria-hidden="true" className="absolute inset-y-0 left-0 -z-10 bg-purple-200 transition-[width] duration-300 ease-in-out motion-reduce:transition-none dark:bg-purple-900" style={{width:`${percent}%`}} />
        <span className="min-w-0 break-words">{option}</span><span className="shrink-0">{percent}%</span>
      </button>;
    })}
    <p className="text-xs text-gray-500">Голосов в опросе: {total}</p>
  </section>;
}
