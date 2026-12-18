import type { Metadata } from "next";
import { notFound } from "next/navigation";
import WordScreen from "@/components/WordScreen";
import { rankingSize } from "@/lib/lexicon";
import { firstParam } from "@/lib/paging";
import { context } from "@/lib/server";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const word = context().store.getWord((await params).id);
  if (!word) notFound();
  return { title: word.rank > 0 ? `Word ${word.rank}` : word.headword };
}

export default async function WordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string | string[] }> }) {
  const word = context().store.getWord((await params).id);
  if (!word) notFound();
  const q = firstParam((await searchParams).q).trim();
  return <WordScreen key={word.id} initial={word} total={rankingSize()} q={q} />;
}
