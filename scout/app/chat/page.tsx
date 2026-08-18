import Link from 'next/link';
import Chat from '@/components/Chat';

export default function ChatPage() {
  return (
    <main>
      <header className="mx-auto flex w-full max-w-3xl items-end justify-between border-b-2 border-t-[7px] border-ink px-6 pb-3 pt-2 [border-top-style:double]">
        <h1 className="font-display text-xl font-black tracking-tight">
          Creator Scout <span className="font-normal italic text-ink/60">— the desk</span>
        </h1>
        <Link
          href="/"
          className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink/60 transition-colors hover:text-accent"
        >
          ← Back to the brief
        </Link>
      </header>
      <Chat />
    </main>
  );
}
