import React from "react";

interface FormattedMessageProps {
  text: string;
}

/**
 * Hitung jumlah tanda bintang tunggal (*) yang tidak menjadi bagian dari ** atau ***.
 * Dipakai untuk membedakan baris bullet (`* Bawa payung`) dari baris miring (`*Catatan*`).
 */
function countStandaloneSingleAsterisks(segment: string): number {
  const withoutTripleOrDouble = segment.replace(/\*{2,}/g, "");
  const matches = withoutTripleOrDouble.match(/\*/g);
  return matches ? matches.length : 0;
}

/**
 * Tahap D: Hapus sisa tanda bintang mentah yang tidak berpasangan.
 */
function stripRemainingAsterisks(text: string): string {
  return text.replace(/\*+/g, "");
}

/**
 * Tahap C: Parse teks miring `*teks*` (termasuk jika ada spasi tepat di dalam tanda bintang).
 */
function parseItalicAndCleanup(
  input: string,
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const italicRegex = /\*([^*]+?)\*/g;
  let lastIndex = 0;
  let partIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = italicRegex.exec(input)) !== null) {
    const start = match.index;
    const rawInner = match[1];
    const trimmedInner = rawInner.trim();

    if (start > lastIndex) {
      nodes.push(stripRemainingAsterisks(input.slice(lastIndex, start)));
    }

    if (trimmedInner.length > 0) {
      nodes.push(
        <em key={`${keyPrefix}-em-${partIdx++}`} className="italic">
          {stripRemainingAsterisks(trimmedInner)}
        </em>
      );
    }

    lastIndex = italicRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push(stripRemainingAsterisks(input.slice(lastIndex)));
  }

  return nodes;
}

/**
 * Tahap B: Parse teks tebal `**teks**` (termasuk jika ada spasi tepat di dalam tanda bintang),
 * lalu teruskan teks di dalam dan di luar ke Tahap C (`*`) & Tahap D (pembersihan akhir).
 */
function parseBoldThenItalic(
  input: string,
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const boldRegex = /\*\*([\s\S]+?)\*\*/g;
  let lastIndex = 0;
  let partIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = boldRegex.exec(input)) !== null) {
    const start = match.index;
    const rawInner = match[1];
    const trimmedInner = rawInner.trim();

    if (start > lastIndex) {
      nodes.push(
        ...parseItalicAndCleanup(
          input.slice(lastIndex, start),
          `${keyPrefix}-preB-${partIdx}`
        )
      );
    }

    if (trimmedInner.length > 0) {
      nodes.push(
        <strong key={`${keyPrefix}-strong-${partIdx}`} className="font-semibold">
          {parseItalicAndCleanup(trimmedInner, `${keyPrefix}-inB-${partIdx}`)}
        </strong>
      );
    }

    partIdx++;
    lastIndex = boldRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push(
      ...parseItalicAndCleanup(
        input.slice(lastIndex),
        `${keyPrefix}-postB-${partIdx}`
      )
    );
  }

  return nodes;
}

/**
 * Tahap A (WAJIB pertama, terpanjang ke terpendek):
 * Parse `***teks***` (termasuk spasi di dalam tanda bintang) menjadi <strong><em>teks</em></strong>,
 * lalu teruskan sisanya ke Tahap B (`**`), Tahap C (`*`), dan Tahap D (pembersihan akhir).
 */
function parseInlineMarkdown(
  input: string,
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const boldItalicRegex = /\*\*\*([\s\S]+?)\*\*\*/g;
  let lastIndex = 0;
  let partIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = boldItalicRegex.exec(input)) !== null) {
    const start = match.index;
    const rawInner = match[1];
    const trimmedInner = rawInner.trim();

    if (start > lastIndex) {
      nodes.push(
        ...parseBoldThenItalic(
          input.slice(lastIndex, start),
          `${keyPrefix}-preBI-${partIdx}`
        )
      );
    }

    if (trimmedInner.length > 0) {
      nodes.push(
        <strong key={`${keyPrefix}-bi-${partIdx}`} className="font-semibold">
          <em className="italic">{stripRemainingAsterisks(trimmedInner)}</em>
        </strong>
      );
    }

    partIdx++;
    lastIndex = boldItalicRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push(
      ...parseBoldThenItalic(
        input.slice(lastIndex),
        `${keyPrefix}-postBI-${partIdx}`
      )
    );
  }

  return nodes;
}

export default function FormattedMessage({ text }: FormattedMessageProps) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  return (
    <div className="space-y-1">
      {lines.map((line, index) => {
        // Baris hanya berisi `***` -> garis pemisah horizontal tipis
        if (/^\s*\*{3}\s*$/.test(line)) {
          return (
            <hr
              key={`hr-${index}`}
              className="my-2 border-0 border-t border-slate-200"
            />
          );
        }

        // Baris kosong dipertahankan sebagai spasi paragraf ringan
        if (line.trim() === "") {
          return <div key={`sp-${index}`} className="h-1.5" aria-hidden="true" />;
        }

        // Baris diawali bullet `* ` tanpa tanda `*` penutup yang berpasangan sebagai miring
        const bulletMatch = line.match(/^([ \t]*)\*[ \t]+([\s\S]*)$/);
        if (bulletMatch) {
          const rest = bulletMatch[2];
          const singleCount = countStandaloneSingleAsterisks(rest);
          if (singleCount % 2 === 0) {
            return (
              <div key={`line-${index}`} className="flex items-start gap-1.5">
                <span aria-hidden="true" className="select-none shrink-0">
                  •
                </span>
                <span className="min-w-0 flex-1">
                  {parseInlineMarkdown(rest, `b-${index}`)}
                </span>
              </div>
            );
          }
        }

        return (
          <div key={`line-${index}`}>
            {parseInlineMarkdown(line, `l-${index}`)}
          </div>
        );
      })}
    </div>
  );
}
