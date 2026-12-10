import ChatCalls from "@/components/ChatCalls";

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return <ChatCalls>{children}</ChatCalls>;
}
